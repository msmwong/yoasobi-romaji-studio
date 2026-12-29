import './style.css';
import { SONGS, getSongById } from './songs.js';
import { initKuromoji, convertLineWithTokenizer } from './romaji.js';
import {
  parseLrc,
  serializeLrc,
  formatLrcTime,
  formatDisplayTime,
  fetchLrclibForSong,
  searchLrclib,
} from './lrc.js';
import { StudioPlayer } from './player.js';
import {
  getSongSettings,
  saveSongSettings,
  getStudioPrefs,
  saveStudioPrefs,
} from './storage.js';

// ---------------------------------------------------------------------------
// Application State
// ---------------------------------------------------------------------------

const prefs = getStudioPrefs();

const state = {
  songId: SONGS[0].id,
  videoIndex: 0,
  tokenizer: null,
  tokenizerError: false,
  rawLrc: '',
  lyricsSource: '',
  lines: [], // [{ time, text, romaji, hiragana, words }]
  activeIndex: -1,

  offset: 0, // seconds added to player time when matching lyrics
  speed: prefs.speed ?? 1.0,

  ab: {
    a: null,
    b: null,
    active: false,
  },

  tapSync: {
    active: false,
    cursor: 0,
    history: [], // stack of { index, prevTime }
  },

  showKana: prefs.showKana ?? true,
  autoScroll: prefs.autoScroll ?? true,
  videoLock: prefs.videoLock ?? true, // phone: pin video panel while lyrics scroll
  quizMode: prefs.quizMode ?? 'off', // 'off' | 'romaji' | 'partial' | 'kanji'
  revealedTokens: new Set(), // `${lineIdx}:${wordIdx}`

  isScrubbing: false,
};

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

const dom = {
  songTabs: $('song-tabs'),
  kuromojiStatus: $('kuromoji-status'),
  songMetaBadge: $('song-meta-badge'),

  playerPanel: $('player-panel'),
  playerStickySentinel: $('player-sticky-sentinel'),
  btnToggleVideoLock: $('btn-toggle-video-lock'),
  btnFullscreen: $('btn-fullscreen'),
  offsetGroup: $('offset-group'),
  offsetStickySentinel: $('offset-sticky-sentinel'),

  modeYoutubeBtn: $('mode-youtube-btn'),
  modeLocalBtn: $('mode-local-btn'),
  youtubePane: $('youtube-pane'),
  localPane: $('local-pane'),
  ytSourceRow: $('yt-source-row'),
  ytCustomForm: $('yt-custom-form'),
  ytCustomInput: $('yt-custom-input'),
  ytErrorBanner: $('yt-error-banner'),

  localDropzone: $('local-dropzone'),
  localFileInput: $('local-file-input'),
  localFileLabel: $('local-file-label'),
  localAudio: $('local-audio'),

  scrubSlider: $('scrub-slider'),
  scrubProgress: $('scrub-progress'),
  scrubAbRange: $('scrub-ab-range'),
  timeCurrent: $('time-current'),
  timeDuration: $('time-duration'),
  btnSeekBack: $('btn-seek-back'),
  btnPlayPause: $('btn-play-pause'),
  btnSeekFwd: $('btn-seek-fwd'),

  speedSlider: $('speed-slider'),
  speedValue: $('speed-value'),
  speedPresets: $('speed-presets'),

  abReadout: $('ab-readout'),
  btnSetA: $('btn-set-a'),
  btnSetB: $('btn-set-b'),
  btnToggleAb: $('btn-toggle-ab'),
  btnClearAb: $('btn-clear-ab'),

  offsetSlider: $('offset-slider'),
  offsetValue: $('offset-value'),
  btnOffsetReset: $('btn-offset-reset'),

  lyricsSourceBadge: $('lyrics-source-badge'),
  btnRefetchLrc: $('btn-refetch-lrc'),
  btnEditLrc: $('btn-edit-lrc'),
  quizModeSelect: $('quiz-mode-select'),
  btnToggleKana: $('btn-toggle-kana'),
  btnToggleAutoscroll: $('btn-toggle-autoscroll'),
  btnTapSync: $('btn-tap-sync'),

  tapSyncBar: $('tap-sync-bar'),
  tapSyncProgress: $('tap-sync-progress'),
  btnStampLine: $('btn-stamp-line'),
  btnStampUndo: $('btn-stamp-undo'),
  btnStampSave: $('btn-stamp-save'),
  btnStampExport: $('btn-stamp-export'),
  btnStampExit: $('btn-stamp-exit'),

  lyricsStage: $('lyrics-stage'),

  lrcModal: $('lrc-modal'),
  btnCloseModal: $('btn-close-modal'),
  btnCancelModal: $('btn-cancel-modal'),
  lrclibSearchInput: $('lrclib-search-input'),
  btnLrclibSearch: $('btn-lrclib-search'),
  lrclibSearchResults: $('lrclib-search-results'),
  lrcEditorTextarea: $('lrc-editor-textarea'),
  btnResetCustomLrc: $('btn-reset-custom-lrc'),
  btnApplyLrc: $('btn-apply-lrc'),

  btnOpenCatalog: $('btn-open-catalog'),
  catalogModal: $('catalog-modal'),
  btnCloseCatalog: $('btn-close-catalog'),
  catalogCountLabel: $('catalog-count-label'),
  catalogSearchInput: $('catalog-search-input'),
  catalogArtistFilters: $('catalog-artist-filters'),
  catalogYearFilters: $('catalog-year-filters'),
  catalogGrid: $('catalog-grid'),
};

// ---------------------------------------------------------------------------
// Unified Media Player
// ---------------------------------------------------------------------------

const player = new StudioPlayer({
  ytContainerId: 'yt-player-host',
  audioEl: dom.localAudio,
  onStateChange: ({ isPlaying }) => {
    dom.btnPlayPause.textContent = isPlaying ? 'Pause' : 'Play';
  },
  onReady: () => {
    player.setPlaybackRate(state.speed);
    updateTimelineUI();
  },
  onError: ({ code, videoId }) => {
    const song = getSongById(state.songId);
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.lrclib.artist} ${song.title} official audio`)}`;
    const reason =
      code === 150 || code === 101
        ? `YouTube blocked embedding (${videoId}, error ${code} — often viewer-discretion/age gate or region restriction).`
        : `YouTube video (${videoId}) returned error ${code}.`;
    dom.ytErrorBanner.innerHTML = `${reason} Try another source button above, <a href="${searchUrl}" target="_blank" rel="noopener noreferrer">search YouTube for embeddable audio ↗</a> and paste the link above, or switch to Local MP3/M4A.`;
    dom.ytErrorBanner.classList.remove('hidden');
  },
});

// ---------------------------------------------------------------------------
// Song & Theme Management
// ---------------------------------------------------------------------------

function applySongAccent(song) {
  document.documentElement.style.setProperty('--accent', song.accent);
  document.documentElement.style.setProperty('--accent-soft', song.accentSoft);
}

let catalogYearFilter = 'all';
let catalogArtistFilter = 'all'; // 'all' | 'yoasobi' | 'lilas'

function songArtistGroup(song) {
  return song.artist === 'YOASOBI' ? 'yoasobi' : 'lilas';
}

function renderSongTabs() {
  dom.songTabs.innerHTML = '';
  const pinned = SONGS.filter((s) => s.featured);
  const current = getSongById(state.songId);
  const tabs = pinned.some((s) => s.id === current.id) ? pinned : [...pinned, current];

  for (const song of tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `song-tab${song.id === state.songId ? ' active' : ''}`;
    btn.dataset.songId = song.id;
    btn.innerHTML = `
      <span class="song-tab-jp">${song.title}</span>
      <span class="song-tab-en">${song.romajiTitle}</span>
    `;
    btn.addEventListener('click', () => selectSong(song.id));
    dom.songTabs.appendChild(btn);
  }
  dom.btnOpenCatalog.textContent = `All ${SONGS.length} Songs ▾`;
}

function renderCatalogArtistFilters() {
  const groups = [
    { id: 'all', label: `All (${SONGS.length})` },
    { id: 'yoasobi', label: `YOASOBI (${SONGS.filter((s) => songArtistGroup(s) === 'yoasobi').length})` },
    { id: 'lilas', label: `幾田りら / ikura solo (${SONGS.filter((s) => songArtistGroup(s) === 'lilas').length})` },
  ];
  dom.catalogArtistFilters.innerHTML = '';
  for (const group of groups) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `chip${catalogArtistFilter === group.id ? ' active' : ''}`;
    chip.textContent = group.label;
    chip.addEventListener('click', () => {
      catalogArtistFilter = group.id;
      renderCatalogArtistFilters();
      renderCatalogGrid();
    });
    dom.catalogArtistFilters.appendChild(chip);
  }
}

function renderCatalogYearFilters() {
  const years = ['all', ...Array.from(new Set(SONGS.map((s) => s.year))).sort((a, b) => b - a)];
  dom.catalogYearFilters.innerHTML = '';
  for (const yr of years) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `chip${catalogYearFilter === yr ? ' active' : ''}`;
    chip.textContent = yr === 'all' ? `All (${SONGS.length})` : String(yr);
    chip.addEventListener('click', () => {
      catalogYearFilter = yr;
      renderCatalogYearFilters();
      renderCatalogGrid();
    });
    dom.catalogYearFilters.appendChild(chip);
  }
}

function renderCatalogGrid() {
  const query = dom.catalogSearchInput.value.trim().toLowerCase();
  const filtered = SONGS.filter((song) => {
    if (catalogArtistFilter !== 'all' && songArtistGroup(song) !== catalogArtistFilter) return false;
    if (catalogYearFilter !== 'all' && song.year !== catalogYearFilter) return false;
    if (!query) return true;
    const artistAliases =
      songArtistGroup(song) === 'lilas' ? '幾田りら lilas ikuta ikura solo' : 'yoasobi';
    return (
      song.title.toLowerCase().includes(query) ||
      song.romajiTitle.toLowerCase().includes(query) ||
      song.artist.toLowerCase().includes(query) ||
      artistAliases.includes(query) ||
      String(song.year).includes(query) ||
      song.youtubeSources.some(
        (s) =>
          s.label.toLowerCase().includes(query) ||
          (s.label.includes('Live') && 'concert live'.includes(query)),
      )
    );
  });

  dom.catalogCountLabel.textContent = `Showing ${filtered.length} of ${SONGS.length} songs — YOASOBI + 幾田りら (ikura solo)`;
  dom.catalogGrid.innerHTML = '';

  if (filtered.length === 0) {
    dom.catalogGrid.innerHTML = '<div class="search-result-meta">No matching songs found.</div>';
    return;
  }

  for (const song of filtered) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `catalog-card${song.id === state.songId ? ' active' : ''}`;
    const hasLive = song.youtubeSources.some((s) => s.label.includes('Live'));
    const engBadge = song.youtubeSources.some((s) => s.label.includes('English'))
      ? hasLive
        ? 'JP + EN + Live'
        : 'JP + EN'
      : song.youtubeSources[0].label.includes('Live')
        ? 'Live'
        : song.youtubeSources[0].label.includes('clip')
          ? 'Clip'
          : hasLive
            ? 'JP MV + Live'
            : 'JP MV';
    const artistBadge = songArtistGroup(song) === 'lilas' ? '幾田りら' : 'YOASOBI';
    card.innerHTML = `
      <div class="catalog-card-main">
        <div class="catalog-card-jp">${song.title}</div>
        <div class="catalog-card-en">${song.romajiTitle}</div>
      </div>
      <div class="catalog-card-meta">
        <span class="catalog-year">${artistBadge} · ${song.year}</span>
        <span class="catalog-sources">${engBadge}</span>
      </div>
    `;
    card.addEventListener('click', () => {
      dom.catalogModal.close();
      selectSong(song.id);
    });
    dom.catalogGrid.appendChild(card);
  }
}

function openCatalogModal() {
  dom.catalogSearchInput.value = '';
  catalogYearFilter = 'all';
  catalogArtistFilter = 'all';
  renderCatalogArtistFilters();
  renderCatalogYearFilters();
  renderCatalogGrid();
  dom.catalogModal.showModal();
  dom.catalogSearchInput.focus();
}

function parseYouTubeVideoId(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const vParam = url.searchParams.get('v');
    if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) return vParam;
    const parts = url.pathname.split('/').filter(Boolean);
    if (url.hostname.includes('youtu.be') && parts[0] && /^[A-Za-z0-9_-]{11}$/.test(parts[0])) {
      return parts[0];
    }
    const markerIdx = parts.findIndex((p) => ['embed', 'shorts', 'live', 'v'].includes(p));
    if (markerIdx >= 0 && parts[markerIdx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
      return parts[markerIdx + 1];
    }
  } catch {
    // Fallback regex
  }
  const match = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return match ? match[1] : null;
}

// Some live videos have a long MC before the song (e.g. 会心の一撃):
// source.startAt skips it, and lyric timing runs relative to that point.
function currentSourceStartAt() {
  if (state.customVideoId) return 0;
  const song = getSongById(state.songId);
  return song?.youtubeSources[state.videoIndex]?.startAt || 0;
}

function renderYouTubeSources(song) {
  dom.ytSourceRow.innerHTML = '';
  song.youtubeSources.forEach((src, idx) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `chip${!state.customVideoId && idx === state.videoIndex ? ' active' : ''}`;
    chip.textContent = `${src.label} (${src.id})`;
    chip.addEventListener('click', () => {
      state.videoIndex = idx;
      state.customVideoId = null;
      saveSongSettings(song.id, { videoIndex: idx, customVideoId: null });
      dom.ytCustomInput.value = '';
      dom.ytErrorBanner.classList.add('hidden');
      renderYouTubeSources(song);
      player.loadYouTubeVideo(src.id, src.startAt || 0);
    });
    dom.ytSourceRow.appendChild(chip);
  });

  if (state.customVideoId) {
    const customChip = document.createElement('button');
    customChip.type = 'button';
    customChip.className = 'chip active';
    customChip.textContent = `Custom (${state.customVideoId}) ✕`;
    customChip.title = 'Click to clear custom YouTube link and revert to default';
    customChip.addEventListener('click', () => {
      state.customVideoId = null;
      saveSongSettings(song.id, { customVideoId: null });
      dom.ytCustomInput.value = '';
      dom.ytErrorBanner.classList.add('hidden');
      renderYouTubeSources(song);
      player.loadYouTubeVideo(
        song.youtubeSources[state.videoIndex].id,
        song.youtubeSources[state.videoIndex].startAt || 0,
      );
    });
    dom.ytSourceRow.appendChild(customChip);
  }
}

async function selectSong(songId, { forceRefetch = false } = {}) {
  const song = getSongById(songId);
  state.songId = song.id;
  state.activeIndex = -1;
  state.revealedTokens.clear();
  exitTapSync();
  clearAbLoop();

  const saved = getSongSettings(song.id);
  state.offset = typeof saved.offset === 'number' ? saved.offset : 0;
  state.videoIndex =
    saved.videoIndex >= 0 && saved.videoIndex < song.youtubeSources.length
      ? saved.videoIndex
      : 0;
  state.customVideoId = saved.customVideoId || null;
  dom.ytCustomInput.value = state.customVideoId || '';

  applySongAccent(song);
  renderSongTabs();
  renderYouTubeSources(song);
  updateOffsetUI();

  dom.songMetaBadge.textContent = `${song.artist} · ${song.year}`;
  dom.ytErrorBanner.classList.add('hidden');

  const videoId = state.customVideoId || song.youtubeSources[state.videoIndex].id;
  player.loadYouTubeVideo(
    videoId,
    state.customVideoId ? 0 : song.youtubeSources[state.videoIndex].startAt || 0,
  );

  // Load lyrics: use saved custom/synced LRC unless forceRefetch is requested
  if (!forceRefetch && saved.customLrc) {
    setLyricsFromLrc(saved.customLrc, saved.customSource || 'Saved Custom LRC');
    return;
  }

  dom.lyricsSourceBadge.textContent = 'Fetching LRCLIB…';
  dom.lyricsStage.innerHTML = `<div class="lyrics-empty">Fetching synced lyrics for <strong>${song.title}</strong> from LRCLIB…</div>`;

  try {
    const result = await fetchLrclibForSong(song);
    // Guard against stale async fetch if user switched songs mid-flight
    if (state.songId !== song.id) return;
    setLyricsFromLrc(result.rawLrc, result.source);
  } catch (err) {
    if (state.songId !== song.id) return;
    state.lines = [];
    state.rawLrc = '';
    dom.lyricsSourceBadge.textContent = 'LRCLIB Unavailable';
    dom.lyricsStage.innerHTML = `
      <div class="lyrics-empty">
        <p>${err.message}</p>
        <p>Click <strong>Search / Edit LRC</strong> above to search LRCLIB or paste your own lyrics.</p>
      </div>
    `;
  }
}

// ---------------------------------------------------------------------------
// Lyrics + Kuromoji Conversion + Rendering
// ---------------------------------------------------------------------------

function setLyricsFromLrc(rawLrc, sourceLabel) {
  state.rawLrc = rawLrc;
  state.lyricsSource = sourceLabel;
  state.activeIndex = -1;
  state.revealedTokens.clear();

  const parsed = parseLrc(rawLrc);
  state.lines = parsed.map((line) => {
    const converted = convertLineWithTokenizer(state.tokenizer, line.text);
    return {
      time: line.time,
      text: line.text,
      romaji: converted.romaji,
      hiragana: converted.hiragana,
      words: converted.words,
    };
  });

  dom.lyricsSourceBadge.textContent = `${sourceLabel} · ${state.lines.length} lines`;
  renderLyricsStage();
}

function reconvertAllLyrics() {
  if (state.lines.length === 0) return;
  state.lines = state.lines.map((line) => {
    const converted = convertLineWithTokenizer(state.tokenizer, line.text);
    return {
      ...line,
      romaji: converted.romaji,
      hiragana: converted.hiragana,
      words: converted.words,
    };
  });
  renderLyricsStage();
}

function shouldMaskWord(lineIdx, wordIdx, word) {
  if (word.isPunctuation) return false;
  if (state.quizMode === 'romaji') return true;
  if (state.quizMode === 'partial') {
    // Deterministic ~50% mask pattern per line/word so re-renders stay stable
    return (lineIdx * 7 + wordIdx * 3) % 2 === 0;
  }
  return false;
}

function renderRomajiTokens(line, lineIdx) {
  const frag = document.createDocumentFragment();
  if (!line.words || line.words.length === 0) {
    frag.appendChild(document.createTextNode(line.romaji || ''));
    return frag;
  }

  line.words.forEach((word, wIdx) => {
    if (wIdx > 0) frag.appendChild(document.createTextNode(' '));

    const key = `${lineIdx}:${wIdx}`;
    const masked = shouldMaskWord(lineIdx, wIdx, word);
    const revealed = state.revealedTokens.has(key);

    if (masked) {
      const span = document.createElement('span');
      span.className = `quiz-token ${revealed ? 'revealed' : 'masked'}`;
      span.textContent = word.romaji;
      span.title = revealed ? 'Click to hide again' : 'Click to reveal Romaji';
      span.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.revealedTokens.has(key)) {
          state.revealedTokens.delete(key);
          span.className = 'quiz-token masked';
        } else {
          state.revealedTokens.add(key);
          span.className = 'quiz-token revealed';
        }
      });
      frag.appendChild(span);
    } else {
      frag.appendChild(document.createTextNode(word.romaji));
    }
  });

  return frag;
}

function renderKanjiContent(line, lineIdx) {
  if (state.quizMode !== 'kanji') {
    return document.createTextNode(line.text);
  }
  const key = `kanji:${lineIdx}`;
  const revealed = state.revealedTokens.has(key);
  const span = document.createElement('span');
  span.className = `quiz-token ${revealed ? 'revealed' : 'masked'}`;
  span.textContent = line.text;
  span.title = revealed ? 'Click to hide again' : 'Click to reveal Japanese text';
  span.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.revealedTokens.has(key)) {
      state.revealedTokens.delete(key);
      span.className = 'quiz-token masked';
    } else {
      state.revealedTokens.add(key);
      span.className = 'quiz-token revealed';
    }
  });
  return span;
}

function renderLyricsStage() {
  if (state.lines.length === 0) {
    dom.lyricsStage.innerHTML =
      '<div class="lyrics-empty">No lyrics loaded. Use <strong>Search / Edit LRC</strong> to load or paste lyrics.</div>';
    return;
  }

  const frag = document.createDocumentFragment();
  if (!state.tokenizer) {
    const banner = document.createElement('div');
    banner.className = 'romaji-loading-banner';
    banner.textContent = state.tokenizerError
      ? 'Romaji dictionary failed to load — tap “Kuromoji Error” at the top to retry. Japanese lyrics are shown below.'
      : 'Romaji loading… (first visit downloads the dictionary; after that it is cached)';
    frag.appendChild(banner);
  }
  state.lines.forEach((line, idx) => {
    const row = document.createElement('div');
    row.className = 'lyric-line';
    row.dataset.index = String(idx);
    if (state.tapSync.active && idx === state.tapSync.cursor) {
      row.classList.add('sync-target');
    } else if (idx === state.activeIndex) {
      row.classList.add('active');
    } else if (state.activeIndex >= 0 && idx < state.activeIndex) {
      row.classList.add('past');
    }

    const timeEl = document.createElement('span');
    timeEl.className = 'lyric-time';
    timeEl.textContent = formatLrcTime(line.time);

    const contentEl = document.createElement('div');
    contentEl.className = 'lyric-content';

    const jpEl = document.createElement('div');
    jpEl.className = 'lyric-jp';
    jpEl.appendChild(renderKanjiContent(line, idx));

    if (state.tokenizer) {
      const romajiEl = document.createElement('div');
      romajiEl.className = 'lyric-romaji';
      romajiEl.appendChild(renderRomajiTokens(line, idx));
      contentEl.appendChild(romajiEl);
    }
    contentEl.appendChild(jpEl);

    if (state.showKana && line.hiragana) {
      const kanaEl = document.createElement('div');
      kanaEl.className = 'lyric-kana';
      kanaEl.textContent = line.hiragana;
      contentEl.appendChild(kanaEl);
    }

    row.appendChild(timeEl);
    row.appendChild(contentEl);

    row.addEventListener('click', () => {
      if (state.tapSync.active) {
        state.tapSync.cursor = idx;
        updateTapSyncUI();
        return;
      }
      if (line.time !== null && Number.isFinite(line.time)) {
        // Seek to line timestamp compensated by offset
        player.seekTo(Math.max(0, line.time - state.offset + currentSourceStartAt()));
        player.play();
      }
    });

    frag.appendChild(row);
  });

  dom.lyricsStage.innerHTML = '';
  dom.lyricsStage.appendChild(frag);
}

// Scroll a lyric line into view without hiding it behind the locked
// video + offset stack on phone layout.
function scrollLyricLineIntoView(row) {
  if (!row) return;
  const stackedLayout = window.matchMedia('(max-width: 980px)').matches;
  if (!stackedLayout || !state.videoLock) {
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const stackHeight =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--sticky-stack-height'),
    ) || 0;
  const desiredTop = stackHeight + 16; // clear the locked panels, small gap
  const delta = row.getBoundingClientRect().top - desiredTop;
  if (Math.abs(delta) > 4) {
    window.scrollBy({ top: delta, behavior: 'smooth' });
  }
}

function updateActiveLyricHighlight(newIndex) {
  if (newIndex === state.activeIndex) return;
  state.activeIndex = newIndex;

  const rows = dom.lyricsStage.querySelectorAll('.lyric-line');
  rows.forEach((row, idx) => {
    row.classList.toggle('active', idx === newIndex);
    row.classList.toggle('past', newIndex >= 0 && idx < newIndex);
  });

  if (state.autoScroll && newIndex >= 0 && rows[newIndex]) {
    scrollLyricLineIntoView(rows[newIndex]);
  }
}

function findActiveLineIndex(effectiveTime) {
  let active = -1;
  for (let i = 0; i < state.lines.length; i++) {
    const t = state.lines[i].time;
    if (t !== null && t <= effectiveTime) {
      active = i;
    } else if (t !== null && t > effectiveTime) {
      break;
    }
  }
  return active;
}

// ---------------------------------------------------------------------------
// Playback Speed, A-B Loop, Offset Tuner
// ---------------------------------------------------------------------------

function setSpeed(rate) {
  const applied = player.setPlaybackRate(rate);
  state.speed = applied;
  saveStudioPrefs({ speed: applied });

  dom.speedSlider.value = String(applied);
  dom.speedValue.textContent = `${applied.toFixed(2)}×`;

  dom.speedPresets.querySelectorAll('.chip').forEach((chip) => {
    const v = parseFloat(chip.dataset.speed);
    chip.classList.toggle('active', Math.abs(v - applied) < 0.01);
  });
}

function updateAbUI() {
  const { a, b, active } = state.ab;
  const aStr = a !== null ? formatDisplayTime(a, true) : '--';
  const bStr = b !== null ? formatDisplayTime(b, true) : '--';
  dom.abReadout.textContent = `A: ${aStr} · B: ${bStr}`;
  dom.btnToggleAb.textContent = active ? 'Loop: ON' : 'Loop: Off';
  dom.btnToggleAb.classList.toggle('active', active);

  const duration = player.getDuration();
  if (a !== null && b !== null && duration > 0 && b > a) {
    const leftPct = Math.min(100, (a / duration) * 100);
    const widthPct = Math.min(100 - leftPct, ((b - a) / duration) * 100);
    dom.scrubAbRange.style.left = `${leftPct}%`;
    dom.scrubAbRange.style.width = `${widthPct}%`;
    dom.scrubAbRange.classList.remove('hidden');
  } else {
    dom.scrubAbRange.classList.add('hidden');
  }
}

function setLoopA() {
  state.ab.a = player.getCurrentTime();
  if (state.ab.b !== null && state.ab.b <= state.ab.a) {
    state.ab.b = null;
    state.ab.active = false;
  }
  updateAbUI();
}

function setLoopB() {
  const now = player.getCurrentTime();
  if (state.ab.a === null) {
    state.ab.a = Math.max(0, now - 5);
  }
  if (now > state.ab.a + 0.25) {
    state.ab.b = now;
    state.ab.active = true;
  }
  updateAbUI();
}

function toggleAbLoop() {
  if (state.ab.a === null || state.ab.b === null) return;
  state.ab.active = !state.ab.active;
  if (state.ab.active) {
    const now = player.getCurrentTime();
    if (now < state.ab.a || now >= state.ab.b) {
      player.seekTo(state.ab.a);
    }
  }
  updateAbUI();
}

function clearAbLoop() {
  state.ab.a = null;
  state.ab.b = null;
  state.ab.active = false;
  updateAbUI();
}

function setOffset(seconds) {
  const clamped = Math.round(Math.min(50, Math.max(-50, seconds)) * 100) / 100;
  state.offset = clamped;
  saveSongSettings(state.songId, { offset: clamped });
  updateOffsetUI();
}

function updateOffsetUI() {
  const sign = state.offset > 0 ? '+' : '';
  dom.offsetValue.textContent = `${sign}${state.offset.toFixed(2)}s`;
  dom.offsetSlider.value = String(state.offset);
}

// ---------------------------------------------------------------------------
// Tap-to-Sync Mode
// ---------------------------------------------------------------------------

function enterTapSync() {
  if (state.lines.length === 0) return;
  state.tapSync.active = true;
  state.tapSync.cursor = Math.max(0, state.activeIndex >= 0 ? state.activeIndex : 0);
  state.tapSync.history = [];
  dom.btnTapSync.classList.add('active');
  dom.tapSyncBar.classList.remove('hidden');
  updateTapSyncUI();
}

function exitTapSync() {
  state.tapSync.active = false;
  dom.btnTapSync.classList.remove('active');
  dom.tapSyncBar.classList.add('hidden');
  renderLyricsStage();
}

function updateTapSyncUI() {
  const total = state.lines.length;
  const cur = Math.min(state.tapSync.cursor + 1, total);
  dom.tapSyncProgress.textContent = `Line ${cur} / ${total}`;

  const rows = dom.lyricsStage.querySelectorAll('.lyric-line');
  rows.forEach((row, idx) => {
    row.classList.toggle('sync-target', state.tapSync.active && idx === state.tapSync.cursor);
    row.classList.remove('active', 'past');
    const timeEl = row.querySelector('.lyric-time');
    if (timeEl && state.lines[idx]) {
      timeEl.textContent = formatLrcTime(state.lines[idx].time);
    }
  });

  if (rows[state.tapSync.cursor]) {
    scrollLyricLineIntoView(rows[state.tapSync.cursor]);
  }
}

function stampCurrentLine() {
  if (!state.tapSync.active || state.tapSync.cursor >= state.lines.length) return;
  const idx = state.tapSync.cursor;
  const now = Math.round((player.getCurrentTime() - currentSourceStartAt()) * 100) / 100;
  state.tapSync.history.push({ index: idx, prevTime: state.lines[idx].time });
  state.lines[idx].time = now;

  if (state.tapSync.cursor < state.lines.length - 1) {
    state.tapSync.cursor += 1;
  }
  updateTapSyncUI();
}

function undoLastStamp() {
  if (!state.tapSync.active || state.tapSync.history.length === 0) return;
  const last = state.tapSync.history.pop();
  state.lines[last.index].time = last.prevTime;
  state.tapSync.cursor = last.index;
  updateTapSyncUI();
}

function saveTapSync() {
  const song = getSongById(state.songId);
  const lrc = serializeLrc(state.lines, { title: song.title, artist: song.artist });
  state.rawLrc = lrc;
  saveSongSettings(song.id, {
    customLrc: lrc,
    customSource: 'Tap-to-Sync (Saved)',
  });
  dom.lyricsSourceBadge.textContent = `Tap-to-Sync (Saved) · ${state.lines.length} lines`;
  exitTapSync();
}

function exportLrcFile() {
  const song = getSongById(state.songId);
  const lrc = serializeLrc(state.lines, { title: song.title, artist: song.artist });
  const blob = new Blob([lrc], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${song.id}-synced.lrc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// 60fps Sync & Timeline Loop
// ---------------------------------------------------------------------------

function updateTimelineUI() {
  const current = player.getCurrentTime();
  const duration = player.getDuration();

  dom.timeCurrent.textContent = formatDisplayTime(current, true);
  dom.timeDuration.textContent = formatDisplayTime(duration, false);

  if (!state.isScrubbing && duration > 0) {
    const pct = Math.min(100, Math.max(0, (current / duration) * 100));
    dom.scrubSlider.max = String(duration);
    dom.scrubSlider.value = String(current);
    dom.scrubProgress.style.width = `${pct}%`;
  }

  updateAbUI();
}

function tick() {
  const current = player.getCurrentTime();
  const duration = player.getDuration();

  // Enforce A-B Loop
  if (
    state.ab.active &&
    state.ab.a !== null &&
    state.ab.b !== null &&
    player.isPlaying &&
    current >= state.ab.b
  ) {
    player.seekTo(state.ab.a);
  }

  // Update timeline UI
  dom.timeCurrent.textContent = formatDisplayTime(current, true);
  if (duration > 0) {
    dom.timeDuration.textContent = formatDisplayTime(duration, false);
    if (!state.isScrubbing) {
      dom.scrubSlider.max = String(duration);
      dom.scrubSlider.value = String(current);
      dom.scrubProgress.style.width = `${Math.min(100, (current / duration) * 100)}%`;
    }
  }

  // Update active lyric line (unless Tap-to-Sync is active)
  if (!state.tapSync.active && state.lines.length > 0) {
    const effectiveTime = current - currentSourceStartAt() + state.offset;
    const activeIdx = findActiveLineIndex(effectiveTime);
    updateActiveLyricHighlight(activeIdx);
  }

  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// Modal: LRCLIB Search & Raw LRC Editor
// ---------------------------------------------------------------------------

function openLrcModal() {
  const song = getSongById(state.songId);
  dom.lrclibSearchInput.value = song.lrclib.fallbackQuery;
  dom.lrclibSearchResults.innerHTML = '';
  dom.lrcEditorTextarea.value = state.rawLrc || serializeLrc(state.lines);
  dom.lrcModal.showModal();
}

async function runModalLrclibSearch() {
  const q = dom.lrclibSearchInput.value.trim();
  if (!q) return;
  dom.lrclibSearchResults.innerHTML = '<div class="search-result-meta">Searching LRCLIB…</div>';
  try {
    const results = await searchLrclib(q);
    if (results.length === 0) {
      dom.lrclibSearchResults.innerHTML = '<div class="search-result-meta">No results found.</div>';
      return;
    }
    dom.lrclibSearchResults.innerHTML = '';
    results.slice(0, 8).forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-item';
      const syncedTag = item.syncedLyrics ? 'Synced' : 'Plain';
      const dur = item.duration ? formatDisplayTime(item.duration) : '--:--';
      btn.innerHTML = `
        <div>
          <div><strong>${item.trackName}</strong> — ${item.artistName}</div>
          <div class="search-result-meta">${item.albumName || 'Single'} · ${dur}</div>
        </div>
        <span class="meta-badge">${syncedTag}</span>
      `;
      btn.addEventListener('click', () => {
        dom.lrcEditorTextarea.value = item.syncedLyrics || item.plainLyrics || '';
      });
      dom.lrclibSearchResults.appendChild(btn);
    });
  } catch (err) {
    dom.lrclibSearchResults.innerHTML = `<div class="search-result-meta">${err.message}</div>`;
  }
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------

function bindEvents() {
  // Media mode switch
  dom.modeYoutubeBtn.addEventListener('click', () => {
    player.setMode('youtube');
    dom.modeYoutubeBtn.classList.add('active');
    dom.modeYoutubeBtn.setAttribute('aria-selected', 'true');
    dom.modeLocalBtn.classList.remove('active');
    dom.modeLocalBtn.setAttribute('aria-selected', 'false');
    dom.youtubePane.classList.remove('hidden');
    dom.localPane.classList.add('hidden');
  });

  dom.modeLocalBtn.addEventListener('click', () => {
    player.setMode('local');
    dom.modeLocalBtn.classList.add('active');
    dom.modeLocalBtn.setAttribute('aria-selected', 'true');
    dom.modeYoutubeBtn.classList.remove('active');
    dom.modeYoutubeBtn.setAttribute('aria-selected', 'false');
    dom.localPane.classList.remove('hidden');
    dom.youtubePane.classList.add('hidden');
  });

  // Custom YouTube URL / Video ID form
  dom.ytCustomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = parseYouTubeVideoId(dom.ytCustomInput.value);
    if (!id) {
      dom.ytErrorBanner.textContent =
        'Could not find a valid 11-character YouTube video ID. Paste a full youtube.com / youtu.be link or an 11-character ID.';
      dom.ytErrorBanner.classList.remove('hidden');
      return;
    }
    const song = getSongById(state.songId);
    state.customVideoId = id;
    saveSongSettings(song.id, { customVideoId: id });
    dom.ytCustomInput.value = id;
    dom.ytErrorBanner.classList.add('hidden');
    renderYouTubeSources(song);
    player.setMode('youtube');
    player.loadYouTubeVideo(id);
  });

  // Local MP3 / M4A file upload & drag-and-drop
  const handleFile = (file) => {
    if (!file) return;
    dom.localFileLabel.textContent = file.name;
    player.loadLocalFile(file);
    dom.modeLocalBtn.click();
  };

  dom.localFileInput.addEventListener('change', (e) => {
    handleFile(e.target.files?.[0]);
  });

  dom.localDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dom.localDropzone.classList.add('dragover');
  });
  dom.localDropzone.addEventListener('dragleave', () => {
    dom.localDropzone.classList.remove('dragover');
  });
  dom.localDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.localDropzone.classList.remove('dragover');
    handleFile(e.dataTransfer?.files?.[0]);
  });

  // Transport controls
  dom.btnPlayPause.addEventListener('click', () => player.togglePlay());
  dom.btnSeekBack.addEventListener('click', () => player.seekBy(-5));
  dom.btnSeekFwd.addEventListener('click', () => player.seekBy(5));

  dom.scrubSlider.addEventListener('input', () => {
    state.isScrubbing = true;
    const val = parseFloat(dom.scrubSlider.value);
    const max = parseFloat(dom.scrubSlider.max) || 1;
    dom.scrubProgress.style.width = `${(val / max) * 100}%`;
    dom.timeCurrent.textContent = formatDisplayTime(val, true);
  });

  dom.scrubSlider.addEventListener('change', () => {
    player.seekTo(parseFloat(dom.scrubSlider.value));
    state.isScrubbing = false;
  });

  // Speed controls
  dom.speedSlider.addEventListener('input', () => setSpeed(parseFloat(dom.speedSlider.value)));
  dom.speedPresets.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-speed]');
    if (chip) setSpeed(parseFloat(chip.dataset.speed));
  });

  // A-B Loop controls
  dom.btnSetA.addEventListener('click', setLoopA);
  dom.btnSetB.addEventListener('click', setLoopB);
  dom.btnToggleAb.addEventListener('click', toggleAbLoop);
  dom.btnClearAb.addEventListener('click', clearAbLoop);

  // Offset Tuner
  dom.offsetSlider.addEventListener('input', () => setOffset(parseFloat(dom.offsetSlider.value)));
  dom.btnOffsetReset.addEventListener('click', () => setOffset(0));
  document.querySelectorAll('[data-offset-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setOffset(state.offset + parseFloat(btn.dataset.offsetDelta));
    });
  });

  // Lyrics toolbar controls
  dom.btnRefetchLrc.addEventListener('click', () => selectSong(state.songId, { forceRefetch: true }));
  dom.btnEditLrc.addEventListener('click', openLrcModal);

  dom.quizModeSelect.value = state.quizMode;
  dom.quizModeSelect.addEventListener('change', () => {
    state.quizMode = dom.quizModeSelect.value;
    state.revealedTokens.clear();
    saveStudioPrefs({ quizMode: state.quizMode });
    renderLyricsStage();
  });

  dom.btnToggleKana.textContent = state.showKana ? 'Kana: ON' : 'Kana: Off';
  dom.btnToggleKana.classList.toggle('active', state.showKana);
  dom.btnToggleKana.addEventListener('click', () => {
    state.showKana = !state.showKana;
    dom.btnToggleKana.textContent = state.showKana ? 'Kana: ON' : 'Kana: Off';
    dom.btnToggleKana.classList.toggle('active', state.showKana);
    saveStudioPrefs({ showKana: state.showKana });
    renderLyricsStage();
  });

  dom.btnToggleAutoscroll.classList.toggle('active', state.autoScroll);
  dom.btnToggleAutoscroll.addEventListener('click', () => {
    state.autoScroll = !state.autoScroll;
    dom.btnToggleAutoscroll.classList.toggle('active', state.autoScroll);
    saveStudioPrefs({ autoScroll: state.autoScroll });
  });

  // Fullscreen karaoke (desktop): video fills the screen, lyrics overlay
  // near the bottom. Works from the Fullscreen button (element fullscreen)
  // and from Chrome's own F11 (display-mode: fullscreen).
  const fsDisplayMode = window.matchMedia('(display-mode: fullscreen)');
  // ?fs=1 forces the fullscreen layout for preview/testing without
  // entering real fullscreen.
  const fsPreview = new URLSearchParams(window.location.search).has('fs');
  const syncFullscreenClass = () => {
    const on = fsPreview || Boolean(document.fullscreenElement) || fsDisplayMode.matches;
    document.body.classList.toggle('fs-karaoke', on);
    if (on) {
      const row = dom.lyricsStage.querySelector('.lyric-line.active');
      if (row) setTimeout(() => row.scrollIntoView({ block: 'center' }), 60);
    }
  };
  dom.btnFullscreen?.addEventListener('click', () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  });
  document.addEventListener('fullscreenchange', syncFullscreenClass);
  fsDisplayMode.addEventListener?.('change', syncFullscreenClass);
  syncFullscreenClass();

  // Video lock (phone layout): sticky player panel + compact once stuck
  const applyVideoLock = () => {
    document.body.classList.toggle('video-unlocked', !state.videoLock);
    dom.btnToggleVideoLock.classList.toggle('active', state.videoLock);
    dom.btnToggleVideoLock.setAttribute('aria-pressed', String(state.videoLock));
    dom.btnToggleVideoLock.textContent = state.videoLock ? '🔒 Video locked' : '🔓 Lock video';
    if (!state.videoLock) {
      dom.playerPanel.classList.remove('is-stuck');
      dom.offsetGroup.classList.remove('is-stuck');
    }
  };
  applyVideoLock();
  dom.btnToggleVideoLock.addEventListener('click', () => {
    state.videoLock = !state.videoLock;
    saveStudioPrefs({ videoLock: state.videoLock });
    applyVideoLock();
    updateStickyStackHeight();
  });
  if ('IntersectionObserver' in window && dom.playerStickySentinel) {
    new IntersectionObserver(
      ([entry]) => {
        dom.playerPanel.classList.toggle(
          'is-stuck',
          state.videoLock && !entry.isIntersecting && entry.boundingClientRect.top < 0,
        );
      },
      { rootMargin: '-9px 0px 0px 0px' },
    ).observe(dom.playerStickySentinel);
    // Offset tuner sticks under the player; compact it once stuck.
    if (dom.offsetStickySentinel) {
      new IntersectionObserver(
        ([entry]) => {
          dom.offsetGroup.classList.toggle(
            'is-stuck',
            state.videoLock && !entry.isIntersecting && entry.boundingClientRect.top < 0,
          );
        },
        { rootMargin: '-9px 0px 0px 0px' },
      ).observe(dom.offsetStickySentinel);
    }
  }
  // Keep the offset tuner's sticky offset matched to the player's height,
  // and publish the total locked-stack height so lyric auto-scroll can
  // park the active line below it instead of behind it.
  const updateStickyStackHeight = () => {
    const playerHeight = dom.playerPanel.getBoundingClientRect().height;
    document.documentElement.style.setProperty(
      '--player-panel-height',
      `${Math.round(playerHeight)}px`,
    );
    const stackHeight = state.videoLock
      ? playerHeight + dom.offsetGroup.getBoundingClientRect().height + 24
      : 0;
    document.documentElement.style.setProperty(
      '--sticky-stack-height',
      `${Math.round(stackHeight)}px`,
    );
  };
  updateStickyStackHeight();
  if ('ResizeObserver' in window) {
    const stackObserver = new ResizeObserver(updateStickyStackHeight);
    stackObserver.observe(dom.playerPanel);
    stackObserver.observe(dom.offsetGroup);
  }

  // Tap-to-Sync
  dom.btnTapSync.addEventListener('click', () => {
    if (state.tapSync.active) exitTapSync();
    else enterTapSync();
  });
  dom.btnStampLine.addEventListener('click', stampCurrentLine);
  dom.btnStampUndo.addEventListener('click', undoLastStamp);
  dom.btnStampSave.addEventListener('click', saveTapSync);
  dom.btnStampExport.addEventListener('click', exportLrcFile);
  dom.btnStampExit.addEventListener('click', exitTapSync);

  // Modal events
  dom.btnCloseModal.addEventListener('click', () => dom.lrcModal.close());
  dom.btnCancelModal.addEventListener('click', () => dom.lrcModal.close());
  dom.btnLrclibSearch.addEventListener('click', runModalLrclibSearch);
  dom.lrclibSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runModalLrclibSearch();
    }
  });
  dom.btnResetCustomLrc.addEventListener('click', () => {
    saveSongSettings(state.songId, { customLrc: null, customSource: null });
    dom.lrcModal.close();
    selectSong(state.songId, { forceRefetch: true });
  });
  dom.btnApplyLrc.addEventListener('click', () => {
    const raw = dom.lrcEditorTextarea.value.trim();
    if (!raw) return;
    saveSongSettings(state.songId, {
      customLrc: raw,
      customSource: 'Custom LRC',
    });
    setLyricsFromLrc(raw, 'Custom LRC');
    dom.lrcModal.close();
  });

  // Song Catalog modal events
  dom.btnOpenCatalog.addEventListener('click', openCatalogModal);
  dom.btnCloseCatalog.addEventListener('click', () => dom.catalogModal.close());
  dom.catalogModal.addEventListener('click', (e) => {
    if (e.target === dom.catalogModal) dom.catalogModal.close();
  });
  dom.catalogSearchInput.addEventListener('input', renderCatalogGrid);

  // Global keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      dom.lrcModal.open ||
      dom.catalogModal.open
    ) {
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      openCatalogModal();
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (state.tapSync.active) {
        stampCurrentLine();
      } else {
        player.togglePlay();
      }
    } else if (e.key === 'Enter' && state.tapSync.active) {
      e.preventDefault();
      stampCurrentLine();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      player.seekBy(-5);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      player.seekBy(5);
    } else if (e.key === '[') {
      setLoopA();
    } else if (e.key === ']') {
      setLoopB();
    } else if (e.key.toLowerCase() === 'l') {
      toggleAbLoop();
    } else if (e.key.toLowerCase() === 'm') {
      const modes = ['off', 'romaji', 'partial', 'kanji'];
      const next = modes[(modes.indexOf(state.quizMode) + 1) % modes.length];
      dom.quizModeSelect.value = next;
      dom.quizModeSelect.dispatchEvent(new Event('change'));
    }
  });
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

async function loadTokenizer(attempt = 0) {
  dom.kuromojiStatus.className = 'status-chip status-loading';
  dom.kuromojiStatus.querySelector('.status-label').textContent =
    attempt > 0 ? 'Retrying romaji…' : 'Loading Kuromoji…';
  try {
    const tokenizer = await initKuromoji();
    state.tokenizer = tokenizer;
    state.tokenizerError = false;
    dom.kuromojiStatus.className = 'status-chip status-ready';
    dom.kuromojiStatus.querySelector('.status-label').textContent = 'Kuromoji Ready';
    reconvertAllLyrics();
  } catch (err) {
    console.error('[Kuromoji] Initialization failed:', err);
    if (attempt < 2) {
      // Dictionary is ~17MB; a slow/flaky phone connection can drop it.
      setTimeout(() => loadTokenizer(attempt + 1), 1500 * (attempt + 1));
      return;
    }
    state.tokenizerError = true;
    dom.kuromojiStatus.className = 'status-chip status-error';
    dom.kuromojiStatus.querySelector('.status-label').textContent =
      'Kuromoji Error — tap to retry';
    dom.kuromojiStatus.title = 'Romaji dictionary failed to load. Tap to retry.';
    renderLyricsStage();
  }
}

async function bootstrap() {
  bindEvents();
  setSpeed(state.speed);
  selectSong(state.songId);
  requestAnimationFrame(tick);

  // Cache the Kuromoji dictionary + vendor script so repeat visits on
  // phone get romaji immediately instead of re-downloading ~17MB.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  dom.kuromojiStatus.addEventListener('click', () => {
    if (!state.tokenizer) loadTokenizer();
  });
  loadTokenizer();
}

bootstrap();
