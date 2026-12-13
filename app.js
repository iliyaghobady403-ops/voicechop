import * as D from "./src/dsp.js";

const $ = (s) => document.querySelector(s);
const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); return m + ":" + (s % 60).toFixed(1).padStart(4, "0"); };
const st = { s: null, sr: 24000, orig: null, hist: [], a: 0, b: 0, name: "", playing: null, rec: null, fmt: 16, stats0: null };
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2000); }
const dur = () => (st.s ? st.s.length / st.sr : 0);

function load(samples, sr, name) {
  stop();
  st.s = samples; st.sr = sr; st.orig = samples; st.hist = []; st.name = name; st.a = 0; st.b = dur(); st.stats0 = { len: dur(), rms: D.stats(samples).rmsDb };
  render();
}
function commit(next, msg) {
  stop();
  st.hist.push(st.s); if (st.hist.length > 15) st.hist.shift();
  st.s = next; st.a = Math.min(st.a, dur()); st.b = dur(); if (st.a >= st.b) st.a = 0;
  render(); if (msg) toast(msg);
}

// ---------- waveform ----------
const cv = $("#wcv"), g = cv.getContext("2d"), wave = $("#wave");
function pauseRegions() {
  if (!st.s) return [];
  const th = D.autoThresholdDb(st.s, st.sr), { env, w } = D.envelopeDb(st.s, st.sr, 10), min = Math.ceil(+$("#minPause").value / 10), keep = +$("#keep").value / 1000;
  const out = [];
  for (let k = 0; k < env.length;) {
    if (env[k] < th) { let e = k; while (e < env.length && env[e] < th) e++; if (e - k >= min && k > 0 && e < env.length) out.push([(k * w) / st.sr + keep / 2, (e * w) / st.sr - keep / 2]); k = e; } else k++;
  }
  return out;
}
function draw() {
  const dpr = devicePixelRatio || 1, W = Math.round(wave.clientWidth * dpr), H = Math.round(wave.clientHeight * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  g.clearRect(0, 0, W, H);
  if (!st.s) return;
  const D_ = dur(), xa = (st.a / D_) * W, xb = (st.b / D_) * W;
  g.fillStyle = "rgba(251,146,60,.12)"; g.fillRect(xa, 0, xb - xa, H);
  g.save();
  for (const [a, b] of pauseRegions()) {
    const x0 = (a / D_) * W, x1 = (b / D_) * W;
    g.fillStyle = "rgba(244,63,94,.10)"; g.fillRect(x0, 0, x1 - x0, H);
    g.fillStyle = "rgba(244,63,94,.55)"; g.fillRect(x0, H - 3 * dpr, x1 - x0, 3 * dpr);
  }
  g.restore();
  const p = D.peaks(st.s, Math.max(1, Math.floor(W / (2 * dpr)))), mid = H / 2, bw = W / p.max.length;
  for (let i = 0; i < p.max.length; i++) {
    const x = i * bw, inSel = x >= xa && x <= xb;
    const hi = Math.max(1, p.max[i] * mid * 0.95), lo = Math.max(1, -p.min[i] * mid * 0.95);
    g.fillStyle = inSel ? "#fb923c" : "#52525b";
    g.fillRect(x, mid - hi, Math.max(1, bw - dpr * 0.6), hi + lo);
  }
  $("#hA").style.left = (st.a / D_) * 100 + "%"; $("#hB").style.left = (st.b / D_) * 100 + "%";
}
function render() {
  draw();
  $("#clipName").textContent = st.name; $("#dur").textContent = fmtT(dur());
  $("#tA").textContent = fmtT(st.a); $("#tB").textContent = fmtT(st.b); $("#tSel").textContent = "selection " + fmtT(st.b - st.a);
  const pr = pauseRegions(); $("#pauseInfo").textContent = pr.length ? pr.length + " long pauses · −" + pr.reduce((n, [a, b]) => n + b - a, 0).toFixed(1) + " s" : "no long pauses";
  const s = D.stats(st.s);
  $("#stats").innerHTML = "<div><b>" + fmtT(dur()) + "</b><span>length</span></div><div><b>" + (st.stats0.len - dur() > 0.05 ? "−" + (st.stats0.len - dur()).toFixed(1) + "s" : "0s") + "</b><span>cut</span></div><div><b>" + (Number.isFinite(s.peakDb) ? s.peakDb.toFixed(1) : "−∞") + " dB</b><span>peak</span></div>";
  $("#undo").disabled = !st.hist.length;
  updateExport();
}
addEventListener("resize", draw);

// handles & selection (touch)
let drag = null;
wave.addEventListener("pointerdown", (e) => {
  if (!st.s) return;
  wave.setPointerCapture(e.pointerId);
  const r = wave.getBoundingClientRect(), x = e.clientX - r.left, t = (x / r.width) * dur();
  const xa = (st.a / dur()) * r.width, xb = (st.b / dur()) * r.width;
  if (Math.abs(x - xa) < 26 && Math.abs(x - xa) <= Math.abs(x - xb)) drag = "a";
  else if (Math.abs(x - xb) < 26) drag = "b";
  else { drag = "new"; drag0 = t; }
});
let drag0 = 0;
wave.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const r = wave.getBoundingClientRect(), t = Math.max(0, Math.min(dur(), ((e.clientX - r.left) / r.width) * dur()));
  if (drag === "a") st.a = Math.min(t, st.b - 0.05);
  else if (drag === "b") st.b = Math.max(t, st.a + 0.05);
  else { st.a = Math.min(drag0, t); st.b = Math.max(drag0, t); if (st.b - st.a < 0.05) st.b = Math.min(dur(), st.a + 0.05); }
  render();
});
wave.addEventListener("pointerup", () => { if (drag === "new" && st.b - st.a <= 0.06) { st.a = 0; st.b = dur(); render(); } drag = null; });

// ---------- playback ----------
let ctx = null;
const actx = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());
function stop() { if (st.playing) { try { st.playing.src.stop(); } catch {} cancelAnimationFrame(st.playing.raf); st.playing = null; } $("#play").textContent = "▶"; $("#ph").style.display = "none"; }
async function play() {
  if (st.playing) return stop();
  const c = actx(); if (c.state === "suspended") await c.resume();
  const seg = D.slice(st.s, st.sr, st.a, st.b), buf = c.createBuffer(1, Math.max(1, seg.length), st.sr);
  buf.copyToChannel(seg, 0);
  const src = c.createBufferSource(); src.buffer = buf; src.playbackRate.value = +$("#speed").value; src.connect(c.destination);
  const t0 = c.currentTime, rate = src.playbackRate.value;
  src.onended = () => { if (st.playing?.src === src) stop(); };
  src.start();
  st.playing = { src, raf: 0 };
  $("#play").textContent = "❚❚"; $("#ph").style.display = "block";
  const tick = () => { if (!st.playing) return; const t = st.a + (c.currentTime - t0) * rate; $("#ph").style.left = (t / dur()) * 100 + "%"; st.playing.raf = requestAnimationFrame(tick); };
  tick();
}
$("#play").onclick = play;
$("#undo").onclick = () => { const p = st.hist.pop(); if (p) { stop(); st.s = p; st.a = 0; st.b = dur(); render(); toast("Undone"); } };

// ---------- recording ----------
$("#rec").onclick = async () => {
  if (st.rec) { st.rec.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false } });
    const mr = new MediaRecorder(stream), chunks = [];
    mr.ondataavailable = (e) => chunks.push(e.data);
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); st.rec = null; $("#rec").classList.remove("on");
      await decodeAndLoad(await new Blob(chunks, { type: mr.mimeType }).arrayBuffer(), "Recording " + new Date().toLocaleTimeString());
    };
    mr.start(); st.rec = mr; $("#rec").classList.add("on"); toast("Recording… tap ● again to stop");
  } catch { toast("Microphone not available or permission denied"); }
};
async function decodeAndLoad(ab, name) {
  try {
    if (/\.wav$/i.test(name) || new TextDecoder().decode(new Uint8Array(ab, 0, 4)) === "RIFF") {
      const w = D.decodeWav(new Uint8Array(ab)); load(D.mixToMono(w.channels), w.sampleRate, name); return;
    }
  } catch {}
  try {
    const buf = await actx().decodeAudioData(ab.slice(0));
    load(D.mixToMono(Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i))), buf.sampleRate, name);
  } catch { toast("Your browser can't decode this file"); }
}
$("#file").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) { await decodeAndLoad(await f.arrayBuffer(), f.name); toast("Loaded on-device"); } };

// ---------- clean tools ----------
const pauseOpts = () => ({ minPauseMs: +$("#minPause").value, keepMs: +$("#keep").value });
$("#tTrim").onclick = () => { const before = dur(), out = D.trimSilence(st.s, st.sr); commit(out, "Trimmed " + (before - out.length / st.sr).toFixed(1) + " s of silence"); };
$("#tPauses").onclick = () => { const r = D.shortenPauses(st.s, st.sr, pauseOpts()); commit(r.samples, r.cuts ? "Cut " + r.cuts + " pauses (−" + r.removedSeconds.toFixed(1) + " s)" : "No long pauses found"); };
$("#tGate").onclick = () => commit(D.noiseGate(st.s, st.sr), "Hiss reduced between words");
$("#tNorm").onclick = () => commit(D.normalize(st.s, -1), "Normalized to −1 dB peak");
$("#magic").onclick = () => {
  const before = dur();
  let s = D.trimSilence(st.s, st.sr);
  const r = D.shortenPauses(s, st.sr, pauseOpts());
  s = D.noiseGate(r.samples, st.sr); s = D.normalize(s, -1); s = D.fade(s, st.sr, 30, 120);
  commit(s, "✨ Podcast-ready: " + fmtT(before) + " → " + fmtT(s.length / st.sr));
};
for (const id of ["minPause", "keep"]) $("#" + id).addEventListener("input", () => { labels(); render(); });

// ---------- edit tools ----------
$("#eCrop").onclick = () => commit(D.slice(st.s, st.sr, st.a, st.b), "Kept selection");
$("#eDel").onclick = () => { const a = Math.round(st.a * st.sr), b = Math.round(st.b * st.sr); if (b - a >= st.s.length - 10) return toast("Select a part first"); const o = new Float32Array(st.s.length - (b - a)); o.set(st.s.subarray(0, a)); o.set(st.s.subarray(b), a); commit(o, "Deleted " + (st.b - st.a).toFixed(1) + " s"); };
$("#eAll").onclick = () => { st.a = 0; st.b = dur(); render(); };
$("#eReset").onclick = () => commit(st.orig, "Back to original");
$("#applyGain").onclick = () => commit(D.applyGain(st.s, +$("#gain").value), "Volume " + $("#gain").value + " dB");
$("#applyFade").onclick = () => commit(D.fade(st.s, st.sr, +$("#fadeIn").value, +$("#fadeOut").value), "Fades applied");
$("#applySpeed").onclick = () => { const r = +$("#speed").value; commit(D.changeSpeed(st.s, r), "Speed ×" + r); $("#speed").value = 1; labels(); };
function labels() {
  $("#minPLbl").textContent = $("#minPause").value + " ms"; $("#keepLbl").textContent = $("#keep").value + " ms";
  $("#gainLbl").textContent = (+$("#gain").value > 0 ? "+" : "") + $("#gain").value + " dB"; $("#fiLbl").textContent = $("#fadeIn").value + " ms"; $("#foLbl").textContent = $("#fadeOut").value + " ms"; $("#spdLbl").textContent = "×" + (+$("#speed").value).toFixed(2);
}
document.querySelectorAll("input[type=range]").forEach((r) => r.addEventListener("input", labels));

// ---------- export ----------
$("#fmtSeg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; st.fmt = +b.dataset.f; [...$("#fmtSeg").children].forEach((x) => x.classList.toggle("on", x === b)); updateExport(); };
$("#selOnly").onchange = updateExport;
const exportSamples = () => ($("#selOnly").checked ? D.slice(st.s, st.sr, st.a, st.b) : st.s);
function updateExport() {
  if (!st.s) return;
  const n = exportSamples().length, bytes = 44 + n * (st.fmt === 32 ? 4 : 2);
  $("#exLen").textContent = fmtT(n / st.sr); $("#exSize").textContent = (bytes / 1048576).toFixed(2) + " MB";
  $("#exFmt").textContent = "WAV · mono · " + st.sr + " Hz · " + (st.fmt === 32 ? "32-bit float" : "16-bit PCM");
}
const file = () => new File([D.encodeWav(exportSamples(), st.sr, { float: st.fmt === 32 })], st.name.replace(/\.[^.]+$/, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") + "-voicechop.wav", { type: "audio/wav" });
function save() { const f = file(), a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast("Saved " + f.name); }
$("#save").onclick = save;
$("#share").onclick = async () => { const f = file(); try { if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else save(); } catch {} };

function go(tab) {
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("on", p.id === "p-" + tab));
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
}
$("#tabs").onclick = (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.tab); };
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});

labels();
load(D.makeDemoVoice(24000), 24000, "Demo voice memo.m4a");
window.__voicechop = { st, go, dur };
