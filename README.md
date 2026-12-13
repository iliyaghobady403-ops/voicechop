<div align="center">

<img src="icon.svg" width="88" alt="VoiceChop icon">

# VoiceChop

**Turn rambling voice memos into podcast-clean clips in one tap — trim silence, cut pauses, kill hiss. Offline, in your phone browser.**

[![Try it live on your phone](https://img.shields.io/badge/▶_Try_live_on_your_phone-fb923c?style=for-the-badge&labelColor=000)](https://iliyaghobady403-ops.github.io/voicechop/)

[![CI](https://github.com/iliyaghobady403-ops/voicechop/actions/workflows/ci.yml/badge.svg)](https://github.com/iliyaghobady403-ops/voicechop/actions/workflows/ci.yml)
![PWA](https://img.shields.io/badge/PWA-installable-fb923c?labelColor=18181b)
![Offline](https://img.shields.io/badge/offline-100%25-34d399?labelColor=18181b)
![Dependencies](https://img.shields.io/badge/dependencies-0-a1a1aa?labelColor=18181b)
[![License: MIT](https://img.shields.io/badge/license-MIT-fafafa?labelColor=18181b)](LICENSE)
[![Made by @qyyur](https://img.shields.io/badge/made_by-@qyyur-229ED9?logo=telegram&labelColor=18181b)](https://t.me/qyyur)

<img src="docs/screenshots/mobile-hero.png" width="260" alt="VoiceChop — Long pauses detected on the waveform"> <img src="docs/screenshots/mobile-after.png" width="260" alt="VoiceChop — After one tap: 12.9 s → 7.8 s"> <img src="docs/screenshots/mobile-export.png" width="260" alt="VoiceChop — Export WAV / share">

<sub>Real screenshots, iPhone-size viewport (390×844 @2x), captured by the headless smoke test.</sub>

</div>

---

## What is VoiceChop?

VoiceChop is a **free, open-source, mobile-first Progressive Web App** — free offline voice memo & podcast clip editor PWA: auto-trim silence, cut long pauses, de-hiss, normalize, fade, export WAV. Open the link on your phone, it runs instantly, and you can add it to your Home Screen to use it like a native app, **even with no internet**. No App Store, no account, no ads, no tracking.

👉 **Live app:** https://iliyaghobady403-ops.github.io/voicechop/

## Features

- **✨ One-tap “podcast-ready”** — trim leading/trailing silence → jump-cut long pauses → noise-gate hiss → normalize to −1 dBFS → soft fades.
- **See the cuts before you make them** — long pauses are highlighted on the waveform with how many seconds you'll save.
- **Thumb-friendly trimming** — big draggable handles, drag anywhere to select, crop to selection or delete a mistake.
- **Record or open** — record from the mic (MediaRecorder) or open WAV/MP3/M4A/OGG/WebM/FLAC (anything your browser decodes).
- **Volume, fades & speed** — gain boost with clipping guard, equal-power fade in/out, tape-style speed 0.5×–2×.
- **Export WAV** — 16-bit PCM or 32-bit float; export the whole clip or just the selection; share straight to Telegram/WhatsApp.
- **Auto noise-floor detection** — thresholds adapt to each recording; 15-step undo; 100% offline.

## 📲 Add to Home Screen (2 steps)

| iPhone / iPad (Safari) | Android (Chrome) |
|---|---|
| 1. Open **https://iliyaghobady403-ops.github.io/voicechop/** · 2. Tap **Share ↑ → Add to Home Screen** | 1. Open **https://iliyaghobady403-ops.github.io/voicechop/** · 2. Tap **⋮ → Install app** |

After the first visit everything is cached by the service worker, so it opens in airplane mode.

## VoiceChop vs typical App Store apps

| | **VoiceChop** | Typical paid / ad-supported apps |
|---|---|---|
| Price | **Free, MIT** | $4.99–$12.99/mo for pro features |
| Uploads your audio | **Never — Web Audio on-device** | Many "AI" cleaners upload |
| Ads / watermark | **None** | Common on free tiers |
| Silence + pause removal | **✅ one tap** | Paid tier |
| Works offline | **✅ PWA** | Varies |
| Install | **Browser → Home Screen** | App Store account |
| Open source | **✅** | ❌ |

## How it works

`src/dsp.js` is a dependency-free DSP toolkit: RMS envelope, adaptive threshold, silence detection, pause shortening with crossfades, downward-expander noise gate, peak normalize, equal-power fades, linear-interpolation resampling, peak extraction for the waveform, and a RIFF WAV encoder/decoder (8/16/24/32-bit PCM + float).

Everything is plain ES modules — no framework, no build step, no runtime dependencies. `index.html` + `app.js` + `src/*.js` + `sw.js` (offline cache) + `manifest.json`.

## Run locally

```bash
git clone https://github.com/iliyaghobady403-ops/voicechop.git
cd voicechop
npm test                       # unit tests (node --test, zero deps)
python3 -m http.server 8080    # open http://localhost:8080
# optional: headless mobile smoke test + screenshots
npm i -D playwright-core && npx playwright install chromium
BASE=http://localhost:8080/ npm run smoke
```

**Tests:** 12 `node --test` unit tests (WAV 16/24/8-bit & float round trips, silence trimming, pause shortening maths, auto-threshold, normalize, fades, noise gate, speed) + a headless Chromium 390×844 smoke test that drags the thumb handle, plays audio and decodes the exported WAV.

## FAQ

<details><summary><b>Does VoiceChop upload my recordings?</b></summary>

No. Audio is decoded by your browser's Web Audio API and processed by VoiceChop's own DSP code (`src/dsp.js`) in the page. Nothing is sent anywhere.

</details>
<details><summary><b>How does pause cutting work?</b></summary>

It computes a 10 ms RMS envelope, estimates the noise floor (10th percentile) and marks gaps quieter than the speech threshold. Gaps longer than your limit (default 450 ms) are shortened to a natural 220 ms with tiny crossfades so there are no clicks.

</details>
<details><summary><b>Can I export MP3?</b></summary>

v1 exports WAV (lossless, universally playable, and accepted by Telegram/WhatsApp as a file). Opus/MP3 export is on the roadmap.

</details>
<details><summary><b>Why is speed “tape-style”?</b></summary>

It resamples, so pitch changes with speed — perfect for quick previews or fun effects. Pitch-preserving time-stretch is on the roadmap.

</details>
<details><summary><b>Does it work on iPhone?</b></summary>

Yes, Safari 15+ supports everything used (Web Audio, MediaRecorder, Web Share with files).

</details>

## Privacy

VoiceChop has **no backend**. It makes no network requests after the first load, uses no analytics and stores data only in your browser on your device.

## Contributing

Issues and PRs are welcome. Please keep it dependency-free, offline-first and mobile-first, and run `npm test` before opening a PR.

## License & credits

MIT © 2026 — **Created by [@qyyur](https://t.me/qyyur)** (Telegram). If VoiceChop helped you, a ⭐ on GitHub helps others find it.
