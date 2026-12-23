# YOASOBI Romaji Studio

A Vite + Vanilla JS Karaoke Practice Studio for YOASOBI songs, deployed to GitHub Pages.

## Features

- **Complete YOASOBI Official MV Catalog (37 Songs, 2019–2026)**:
  - Pinned starters: **群青 (Gunjou)** (`Y4nEEZwckuU`), **夜に駆ける (Yoru ni Kakeru)** (`vEyPvak2K9o` / `hKSMakt2D6Q` / `x8VYWazR5mE`), and **HEART BEAT** (`ZSr3P-Rn6x0` / `v_nK4peM1ak` / `OgLdEKnHD2Y`)
  - Searchable, year-filterable catalog (`All 37 Official MVs` / press `/`) covering every Japanese Official MV from **夜に駆ける** (2019) through **KILLA** (2026), with English Version Official MVs attached as 1-click alternate sources where available.
- **Dual Media Engine**: YouTube IFrame API embed with instant alternate-video switching + Local MP3 / M4A / WAV / OGG file playback (stays 100% in-browser).
- **Live Synced Lyrics**: Fetches time-synced LRC directly from [LRCLIB](https://lrclib.net), with built-in LRCLIB search and raw LRC editor.
- **In-Browser Kuromoji Kanji → Modified Hepburn Romaji**:
  - Patched `BrowserDictionaryLoader` detecting gzip magic bytes (`0x1f 0x8b`) so auto-decompressed `.dat.gz` responses on GitHub Pages / CDNs load without errors.
  - Cross-token `っ` / `ッ` gemination (including `tch` before `ch`, e.g. `言った` → `itta`, `待っちゃった` → `matchatta`).
  - Special readings (`二人` → `futari`, `一人` → `hitori`) and particle overrides (`は` → `wa`, `へ` → `e`, `を` → `o`).
- **Phone layout**: video panel locks to the top (compact once stuck) with the lyric offset tuner locked underneath it while lyrics scroll; toggle both with the 🔒 Video locked button, choice remembered
- **Practice Tools**:
  - **Playback Speed**: `0.5x` – `1.0x` presets & fine slider
  - **A-B Loop**: Set A / Set B / Toggle / Clear with visual range marker on the scrub bar
  - **Offset Tuner**: `−10.0s` to `+10.0s` fine alignment saved per song
  - **Tap-to-Sync**: Interactive line stamping (`Space` / `Enter`), Undo, Save, and `.lrc` export
  - **Quiz Mask Mode**: Hide Romaji, Mask 50% Words, or Hide Kanji with click-to-reveal tokens

## Local Development

```bash
npm install
npm run dev
```

Run tests:

```bash
npm test
```

## Deployment

Pushes to `main` automatically build (`base: './'`) and deploy `./dist` to GitHub Pages via `.github/workflows/deploy.yml`.
