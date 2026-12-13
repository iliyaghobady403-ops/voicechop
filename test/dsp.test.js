import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../src/dsp.js";

const SR = 16000;
const tone = (sec, amp = 0.5, f = 220) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));
const silence = (sec, amp = 0.002) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => amp * Math.sin(i * 12.9898) );
const cat = (...a) => { const o = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };

test("WAV 16-bit encode → decode round trip", () => {
  const s = tone(0.25);
  const wav = D.encodeWav(s, SR);
  assert.equal(wav.length, 44 + s.length * 2);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), "RIFF");
  const back = D.decodeWav(wav);
  assert.equal(back.sampleRate, SR);
  assert.equal(back.channels[0].length, s.length);
  for (let i = 0; i < s.length; i += 97) assert.ok(Math.abs(back.channels[0][i] - s[i]) < 1 / 16000);
});

test("WAV float32 stereo round trip is exact", () => {
  const L = tone(0.1, 0.3), R = tone(0.1, 0.7, 440);
  const back = D.decodeWav(D.encodeWav([L, R], 48000, { float: true }));
  assert.equal(back.channels.length, 2);
  assert.deepEqual(back.channels[1], R);
});

test("decodes 24-bit and 8-bit PCM", () => {
  const mk = (bits, bytes) => { const n = bytes.length / (bits / 8); const b = new Uint8Array(44 + bytes.length); const v = new DataView(b.buffer); b.set([82, 73, 70, 70]); v.setUint32(4, 36 + bytes.length, true); b.set([87, 65, 86, 69, 102, 109, 116, 32], 8); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint16(34, bits, true); b.set([100, 97, 116, 97], 36); v.setUint32(40, bytes.length, true); b.set(bytes, 44); return b; };
  assert.ok(Math.abs(D.decodeWav(mk(24, [0, 0, 0x40])).channels[0][0] - 0.5) < 1e-6);
  assert.ok(Math.abs(D.decodeWav(mk(24, [0, 0, 0xc0])).channels[0][0] + 0.5) < 1e-6);
  assert.equal(D.decodeWav(mk(8, [192])).channels[0][0], 0.5);
  assert.throws(() => D.decodeWav(new Uint8Array(12)), /Not a WAV/);
});

test("trimSilence removes leading/trailing silence with padding", () => {
  const s = cat(silence(1), tone(2), silence(1.5));
  const t = D.trimSilence(s, SR, { thresholdDb: -30, padMs: 50 });
  const sec = t.length / SR;
  assert.ok(sec > 2.05 && sec < 2.2, "got " + sec);
});

test("auto threshold sits between noise floor and speech", () => {
  const th = D.autoThresholdDb(cat(silence(1), tone(1, 0.3), silence(1)), SR);
  assert.ok(th > -60 && th < -12, "threshold " + th);
});

test("shortenPauses keeps short gaps, compresses long ones", () => {
  const s = cat(tone(1), silence(0.2), tone(1), silence(2), tone(1));
  const r = D.shortenPauses(s, SR, { thresholdDb: -30, minPauseMs: 450, keepMs: 200 });
  assert.equal(r.cuts, 1);
  assert.ok(Math.abs(r.removedSeconds - 1.8) < 0.03, "removed " + r.removedSeconds);
  assert.equal(r.samples.length, s.length - Math.round(r.removedSeconds * SR));
});

test("normalize hits the target peak; gain clamps", () => {
  const n = D.normalize(tone(0.2, 0.1), -1);
  assert.ok(Math.abs(D.stats(n).peakDb + 1) < 0.01);
  assert.ok(D.stats(D.applyGain(tone(0.1, 0.5), 12)).peak <= 1);
  assert.equal(D.normalize(new Float32Array(10))[0], 0);
});

test("fades start and end at zero", () => {
  const f = D.fade(new Float32Array(SR).fill(0.5), SR, 100, 100);
  assert.equal(f[0], 0);
  assert.ok(Math.abs(f[SR / 2] - 0.5) < 1e-6);
  assert.ok(Math.abs(f[SR - 1]) < 1e-6);
});

test("noise gate ducks hiss but keeps speech", () => {
  const s = cat(silence(0.5, 0.01), tone(0.5, 0.5), silence(0.5, 0.01));
  const g = D.noiseGate(s, SR, { thresholdDb: -30, reductionDb: -30 });
  const hissIn = D.stats(s.subarray(0, SR / 4)).rms, hissOut = D.stats(g.subarray(0, SR / 4)).rms;
  assert.ok(hissOut < hissIn * 0.1);
  assert.ok(D.stats(g.subarray(SR * 0.6, SR * 0.9)).rms > 0.3);
});

test("speed change and slicing", () => {
  assert.equal(D.changeSpeed(new Float32Array(1000), 1.25).length, 800);
  assert.equal(D.slice(new Float32Array(SR * 3), SR, 1, 2.5).length, SR * 1.5);
  const m = D.mixToMono([new Float32Array([1, 0]), new Float32Array([0, 1])]);
  assert.deepEqual(Array.from(m), [0.5, 0.5]);
});

test("peaks summarise the waveform", () => {
  const p = D.peaks(tone(1, 0.8), 100);
  assert.equal(p.max.length, 100);
  assert.ok(p.max.every((v) => v > 0.7));
  assert.ok(p.min.every((v) => v < -0.7));
});

test("demo voice has speech, pauses and a quiet floor", () => {
  const s = D.makeDemoVoice(SR);
  const { start, end } = D.findActiveRange(s, SR);
  assert.ok(start / SR > 1.0 && start / SR < 1.3, "start " + start / SR);
  assert.ok((s.length - end) / SR > 0.4);
  assert.ok(D.shortenPauses(s, SR).cuts >= 3);
});
