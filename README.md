# YOASOBI Romaji Studio

A Vite + Vanilla JS Karaoke Practice Studio for YOASOBI songs and ikura's solo songs as 幾田りら / Lilas, deployed to GitHub Pages.

## Features

- **Song Catalog (59 Songs: 38 YOASOBI + 21 幾田りら / Lilas solo)**:
  - Pinned starters: **群青 (Gunjou)** (`Y4nEEZwckuU`), **夜に駆ける (Yoru ni Kakeru)** (`vEyPvak2K9o` / `hKSMakt2D6Q` / `x8VYWazR5mE`), and **HEART BEAT** (`ZSr3P-Rn6x0` / `v_nK4peM1ak` / `OgLdEKnHD2Y`)
  - Searchable catalog (`All 59 Songs` / press `/`) with artist filter chips (**All / YOASOBI / 幾田りら・ikura solo**) and year filters, covering every Japanese YOASOBI Official MV from **夜に駆ける** (2019) through **KILLA** (2026), with English Version Official MVs attached as 1-click alternate sources where available. **Concert/live versions** from the official channel's Live playlist (Budokan, Tokyo Dome 『超現実』, Asia Tour Seoul/Singapore, ZEPP TOUR, ARENA TOUR 2023, ROCK IN JAPAN, Clockenflap Hong Kong, Wembley, ZOZO Marine Stadium) plus CDTV live performances are attached as `Live · …` alternate sources on 28 of the 37 YOASOBI MV songs (44 live videos; plus 会心の一撃, a RADWIMPS-cover live from Yokohama Arena added as its own song, starting at 6:19 to skip the MC so lyrics sync from the verse; catalog cards show a `+ Live` badge and catalog search matches `live`/`concert`/venue). Use the ±50s offset tuner to align lyrics when a concert intro shifts the timing.
  - ikura solo catalog sourced from her official channel [@Lilas_0925](https://www.youtube.com/@Lilas_0925): **スパークル** (pinned tab), ロマンスの約束, Answer, レンズ, JUMP, 蒲公英, サークル, Midnight Talk, 吉祥寺, P.S., With, 青春謳歌 (feat. ano), ハミング, Sign, 百花繚乱, DREAMER (Live), 恋風, Actor, Voyage, パズル and 時が止まった日 (1:19 Special Movie clip — no full MV on the channel), with Unplugged / Live / THE FIRST TAKE alternates where available.
- **Dual Media Engine**: YouTube IFrame API embed with instant alternate-video switching + Local MP3 / M4A / WAV / OGG file playback (stays 100% in-browser).
- **Live Synced Lyrics**: Fetches time-synced LRC directly from [LRCLIB](https://lrclib.net), with built-in LRCLIB search and raw LRC editor.
- **In-Browser Kuromoji Kanji → Modified Hepburn Romaji**:
  - Patched `BrowserDictionaryLoader` detecting gzip magic bytes (`0x1f 0x8b`) so auto-decompressed `.dat.gz` responses on GitHub Pages / CDNs load without errors.
  - Cross-token `っ` / `ッ` gemination (including `tch` before `ch`, e.g. `言った` → `itta`, `待っちゃった` → `matchatta`).
  - Special readings (`二人` → `futari`, `一人` → `hitori`) and particle overrides (`は` → `wa`, `へ` → `e`, `を` → `o`).
- **Romaji loading**: while the Kuromoji dictionary downloads, lyrics show a “Romaji loading…” banner instead of a kanji-mixed fallback line; loading auto-retries, the status chip is tap-to-retry on error, and a service worker caches the dictionary so repeat phone visits get romaji immediately. The kana (hiragana) line is on by default.
- **Phone layout**: video panel locks to the top (compact once stuck) with the lyric offset tuner locked underneath it while lyrics scroll; toggle both with the 🔒 Video locked button, choice remembered
- **Practice Tools**:
  - **Playback Speed**: `0.5x` – `1.0x` presets & fine slider
  - **A-B Loop**: Set A / Set B / Toggle / Clear with visual range marker on the scrub bar
  - **Offset Tuner**: `−50.0s` to `+50.0s` fine alignment saved per song
  - **Fullscreen Karaoke** (⛶ button in the header, or Chrome F11): video fills the screen with large lyrics overlaid near the bottom; transport and offset tuner float at the top on hover, Esc exits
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
