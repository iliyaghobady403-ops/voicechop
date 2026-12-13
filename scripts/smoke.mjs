// Headless Chromium smoke test in a real mobile viewport (390x844 @2x, touch).
// Usage: npm start (serves on :8080) then  BASE=http://localhost:8080/ npm run smoke
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE || "http://localhost:8080/";
const errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
const check = (cond, msg) => { if (!cond) throw new Error("Smoke check failed: " + msg); console.log("  ✓ " + msg); };
mkdirSync("docs/screenshots", { recursive: true });

await page.goto(BASE, { waitUntil: "networkidle" });
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker?.ready; return !!r?.active; });
check(sw, "service worker active (offline ready)");

await page.waitForFunction(() => window.__voicechop && window.__voicechop.st.s);
const d0 = await page.evaluate(() => window.__voicechop.dur());
check(d0 > 10, "demo voice memo auto-loaded (" + d0.toFixed(1) + " s)");
check(/long pauses/.test(await page.textContent("#pauseInfo")), "long pauses detected: " + (await page.textContent("#pauseInfo")));
await page.waitForTimeout(300);
await page.screenshot({ path: "docs/screenshots/mobile-hero.png" });
await page.tap("#magic");
await page.waitForTimeout(400);
const d1 = await page.evaluate(() => window.__voicechop.dur());
check(d1 < d0 - 2, "one-tap podcast clean-up shortened " + d0.toFixed(1) + "s → " + d1.toFixed(1) + "s");
await page.waitForTimeout(1900);
// drag the left handle with touch-like pointer
const wb = await page.locator("#wave").boundingBox();
const hx = wb.x + 1, hy = wb.y + wb.height / 2;
await page.mouse.move(hx + 2, hy); await page.mouse.down(); await page.mouse.move(wb.x + wb.width * 0.2, hy, { steps: 6 }); await page.mouse.up();
const a = await page.evaluate(() => window.__voicechop.st.a);
check(a > 0.5, "thumb handle drag moved selection start to " + a.toFixed(2) + "s");
await page.tap("#play");
await page.waitForTimeout(500);
check((await page.textContent("#play")).includes("❚❚"), "playback runs via Web Audio");
await page.tap("#play");
await page.screenshot({ path: "docs/screenshots/mobile-after.png" });
await page.tap('[data-tab="export"]');
const size = await page.evaluate(() => { const f = document.getElementById("exSize").textContent; return f; });
check(/MB/.test(size), "export size computed: " + size);
const wavOk = await page.evaluate(async () => { const m = await import("./src/dsp.js"); const w = m.encodeWav(window.__voicechop.st.s, window.__voicechop.st.sr); const ab = await new (window.AudioContext)().decodeAudioData(w.buffer.slice(0)); return ab.duration; });
check(wavOk > 1, "exported WAV decodes in the browser (" + wavOk.toFixed(1) + " s)");
await page.waitForTimeout(300);
await page.screenshot({ path: "docs/screenshots/mobile-export.png" });
await page.tap('[data-tab="clean"]');


// desktop preview
const desk = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
desk.on("pageerror", (e) => errors.push(String(e)));
await desk.goto(BASE, { waitUntil: "networkidle" });
await desk.waitForTimeout(600);
await desk.screenshot({ path: "docs/screenshots/desktop.png" });

// offline reload
await ctx.setOffline(true);
await page.reload({ waitUntil: "load" });
check(await page.locator(".tabs").isVisible(), "app reloads with network OFF");
await browser.close();
check(errors.length === 0, "zero console errors" + (errors.length ? ": " + errors.join(" | ") : ""));
console.log("voicechop smoke test passed");
