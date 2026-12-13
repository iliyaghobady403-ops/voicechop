// dsp.js — tiny, dependency-free audio DSP for voice notes & podcast clips.
// Mono Float32Array in, Float32Array out. Runs in browsers (Web Audio) and Node.js.

export const dbToGain = (db) => Math.pow(10, db / 20);
export const gainToDb = (g) => (g <= 0 ? -Infinity : 20 * Math.log10(g));

export function mixToMono(channels) {
  if (channels.length === 1) return Float32Array.from(channels[0]);
  const n = channels[0].length, out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i] / channels.length;
  return out;
}

export function stats(s) {
  let peak = 0, sum = 0;
  for (let i = 0; i < s.length; i++) { const a = Math.abs(s[i]); if (a > peak) peak = a; sum += s[i] * s[i]; }
  const rms = s.length ? Math.sqrt(sum / s.length) : 0;
  return { peak, peakDb: gainToDb(peak), rms, rmsDb: gainToDb(rms) };
}

/** Min/max peaks per bucket for waveform drawing. */
export function peaks(s, buckets) {
  const min = new Float32Array(buckets), max = new Float32Array(buckets), step = s.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let lo = 0, hi = 0;
    const a = Math.floor(b * step), e = Math.max(a + 1, Math.floor((b + 1) * step));
    for (let i = a; i < e && i < s.length; i++) { if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; }
    min[b] = lo; max[b] = hi;
  }
  return { min, max };
}

/** RMS envelope in dBFS, one value per window. */
export function envelopeDb(s, sr, windowMs = 10) {
  const w = Math.max(1, Math.round((sr * windowMs) / 1000)), n = Math.ceil(s.length / w), out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let sum = 0; const a = k * w, e = Math.min(s.length, a + w);
    for (let i = a; i < e; i++) sum += s[i] * s[i];
    out[k] = gainToDb(Math.sqrt(sum / Math.max(1, e - a)));
  }
  return { env: out, w };
}

/** Estimate the noise floor (10th percentile of the RMS envelope) and pick a speech threshold above it. */
export function autoThresholdDb(s, sr) {
  const { env } = envelopeDb(s, sr, 20);
  const vals = Array.from(env).filter(Number.isFinite).sort((a, b) => a - b);
  if (!vals.length) return -50;
  const floor = vals[Math.floor(vals.length * 0.1)];
  const loud = vals[Math.floor(vals.length * 0.95)];
  return Math.max(floor + 10, Math.min(loud - 20, -24), -60);
}

/** Find where speech starts/ends. Returns sample indices {start, end}. */
export function findActiveRange(s, sr, { thresholdDb = autoThresholdDb(s, sr), windowMs = 10, padMs = 80 } = {}) {
  const { env, w } = envelopeDb(s, sr, windowMs);
  let a = 0, b = env.length - 1;
  while (a < env.length && env[a] < thresholdDb) a++;
  while (b > a && env[b] < thresholdDb) b--;
  if (a >= env.length) return { start: 0, end: 0 };
  const pad = Math.round((sr * padMs) / 1000);
  return { start: Math.max(0, a * w - pad), end: Math.min(s.length, (b + 1) * w + pad) };
}

export function trimSilence(s, sr, opts) {
  const { start, end } = findActiveRange(s, sr, opts);
  return s.slice(start, end);
}

/** Shorten every pause longer than minPauseMs down to keepMs (crossfaded) — the "jump-cut" podcast trick. */
export function shortenPauses(s, sr, { thresholdDb = autoThresholdDb(s, sr), minPauseMs = 450, keepMs = 220, windowMs = 10, fadeMs = 8 } = {}) {
  const { env, w } = envelopeDb(s, sr, windowMs);
  const minWin = Math.ceil(minPauseMs / windowMs), keep = Math.round((sr * keepMs) / 1000), fade = Math.round((sr * fadeMs) / 1000);
  // every pause longer than minPauseMs keeps keepMs/2 of silence on each side; the middle is removed
  const pieces = []; let pos = 0, removed = 0;
  for (let k = 0; k < env.length;) {
    if (env[k] < thresholdDb) {
      let e = k; while (e < env.length && env[e] < thresholdDb) e++;
      if (e - k >= minWin && k > 0 && e < env.length) {
        const ra = k * w + (keep >> 1), rb = Math.min(s.length, e * w) - (keep - (keep >> 1));
        if (rb > ra) { pieces.push([pos, ra]); removed += rb - ra; pos = rb; }
      }
      k = e;
    } else k++;
  }
  pieces.push([pos, s.length]);
  const out = new Float32Array(s.length - removed);
  let o = 0;
  pieces.forEach(([a, b], idx) => {
    const seg = s.subarray(a, b);
    out.set(seg, o);
    if (idx > 0) for (let i = 0; i < Math.min(fade, seg.length); i++) out[o + i] *= i / fade; // fade-in after a cut
    if (idx < pieces.length - 1) for (let i = 0; i < Math.min(fade, seg.length); i++) out[o + seg.length - 1 - i] *= i / fade; // fade-out before a cut
    o += seg.length;
  });
  return { samples: out, cuts: pieces.length - 1, removedSeconds: removed / sr };
}

export function applyGain(s, db) { const g = dbToGain(db), out = new Float32Array(s.length); for (let i = 0; i < s.length; i++) out[i] = Math.max(-1, Math.min(1, s[i] * g)); return out; }

export function normalize(s, targetDb = -1) {
  const { peak } = stats(s);
  if (peak === 0) return Float32Array.from(s);
  const g = dbToGain(targetDb) / peak, out = new Float32Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s[i] * g;
  return out;
}

/** Equal-power fade in/out (milliseconds). */
export function fade(s, sr, inMs = 0, outMs = 0) {
  const out = Float32Array.from(s), fi = Math.min(s.length, Math.round((sr * inMs) / 1000)), fo = Math.min(s.length, Math.round((sr * outMs) / 1000));
  for (let i = 0; i < fi; i++) out[i] *= Math.sin(((i / fi) * Math.PI) / 2);
  for (let i = 0; i < fo; i++) out[s.length - 1 - i] *= Math.sin(((i / fo) * Math.PI) / 2);
  return out;
}

/** Simple downward expander / noise gate that ducks hiss between words. */
export function noiseGate(s, sr, { thresholdDb = autoThresholdDb(s, sr) - 4, reductionDb = -24, attackMs = 5, releaseMs = 120 } = {}) {
  const out = new Float32Array(s.length), floor = dbToGain(reductionDb), thr = dbToGain(thresholdDb);
  const atk = Math.exp(-1 / ((sr * attackMs) / 1000)), rel = Math.exp(-1 / ((sr * releaseMs) / 1000));
  let env = 0, gain = floor;
  for (let i = 0; i < s.length; i++) {
    const a = Math.abs(s[i]);
    env = a > env ? a : env * 0.9995;
    const target = env > thr ? 1 : floor;
    gain = target > gain ? target + (gain - target) * atk : target + (gain - target) * rel;
    out[i] = s[i] * gain;
  }
  return out;
}

/** Tape-style speed change (linear interpolation resampling). rate 1.25 = 25% faster/shorter. */
export function changeSpeed(s, rate) {
  if (rate === 1) return Float32Array.from(s);
  const n = Math.floor(s.length / rate), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i * rate, a = Math.floor(x), f = x - a; out[i] = (s[a] ?? 0) * (1 - f) + (s[a + 1] ?? s[a] ?? 0) * f; }
  return out;
}

export const slice = (s, sr, startSec, endSec) => s.slice(Math.max(0, Math.round(startSec * sr)), Math.min(s.length, Math.round(endSec * sr)));

/** Encode mono/stereo Float32 PCM to a RIFF WAV (16-bit PCM or 32-bit float). */
export function encodeWav(channels, sampleRate, { float = false } = {}) {
  if (channels instanceof Float32Array) channels = [channels];
  const nch = channels.length, n = channels[0].length, bps = float ? 4 : 2, dataLen = n * nch * bps;
  const buf = new ArrayBuffer(44 + dataLen), v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + dataLen, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, float ? 3 : 1, true); v.setUint16(22, nch, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * nch * bps, true); v.setUint16(32, nch * bps, true); v.setUint16(34, bps * 8, true);
  str(36, "data"); v.setUint32(40, dataLen, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nch; c++) {
    const x = Math.max(-1, Math.min(1, channels[c][i]));
    if (float) { v.setFloat32(o, x, true); o += 4; } else { v.setInt16(o, x < 0 ? Math.round(x * 0x8000) : Math.round(x * 0x7fff), true); o += 2; }
  }
  return new Uint8Array(buf);
}

/** Decode a PCM/float WAV file (8/16/24/32-bit). */
export function decodeWav(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file");
  let fmt = null, o = 12;
  while (o + 8 <= u8.length) {
    const id = tag(o), len = v.getUint32(o + 4, true);
    if (id === "fmt ") fmt = { format: v.getUint16(o + 8, true), channels: v.getUint16(o + 10, true), sampleRate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    if (id === "data" && fmt) {
      const bps = fmt.bits / 8, n = Math.floor(Math.min(len, u8.length - o - 8) / (bps * fmt.channels));
      const ch = Array.from({ length: fmt.channels }, () => new Float32Array(n));
      let p = o + 8;
      for (let i = 0; i < n; i++) for (let c = 0; c < fmt.channels; c++) {
        let x;
        if (fmt.format === 3) x = bps === 4 ? v.getFloat32(p, true) : v.getFloat64(p, true);
        else if (bps === 1) x = (u8[p] - 128) / 128;
        else if (bps === 2) x = v.getInt16(p, true) / 0x8000;
        else if (bps === 3) { let y = u8[p] | (u8[p + 1] << 8) | (u8[p + 2] << 16); if (y & 0x800000) y |= ~0xffffff; x = y / 0x800000; }
        else x = v.getInt32(p, true) / 0x80000000;
        ch[c][i] = x; p += bps;
      }
      return { sampleRate: fmt.sampleRate, channels: ch };
    }
    o += 8 + len + (len & 1);
  }
  throw new Error("WAV has no data chunk");
}

/** Deterministic speech-like demo: syllables with formants, natural pauses and a hiss floor. */
export function makeDemoVoice(sr = 24000) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const words = [[0.6, 3], [0.25, 2], [0.9, 4], [0.18, 1], [1.4, 3], [0.3, 2], [0.22, 3], [1.1, 2], [0.28, 4], [0.2, 2]];
  const lead = 1.2, tail = 1.3;
  let dur = lead + tail;
  for (const [gap, syl] of words) dur += gap + syl * 0.19;
  const out = new Float32Array(Math.round(dur * sr));
  for (let i = 0; i < out.length; i++) out[i] = (rnd() * 2 - 1) * 0.004;
  let t = lead;
  for (const [gap, syl] of words) {
    for (let k = 0; k < syl; k++) {
      const len = 0.17 + rnd() * 0.05, f0 = 120 + rnd() * 70, a0 = Math.round(t * sr), n = Math.round(len * sr);
      const f1 = 500 + rnd() * 400, f2 = 1300 + rnd() * 900;
      for (let i = 0; i < n && a0 + i < out.length; i++) {
        const x = i / sr, env = Math.sin((Math.PI * i) / n) ** 1.5, ph = 2 * Math.PI * f0 * x * (1 + 0.05 * Math.sin(6 * x));
        let v = 0;
        for (let h = 1; h <= 12; h++) { const fh = f0 * h, w = Math.exp(-(((fh - f1) / 180) ** 2)) + 0.6 * Math.exp(-(((fh - f2) / 260) ** 2)) + 0.15 / h; v += Math.sin(ph * h) * w; }
        out[a0 + i] += v * env * 0.22;
      }
      t += len + 0.02;
    }
    t += gap;
  }
  return out;
}
