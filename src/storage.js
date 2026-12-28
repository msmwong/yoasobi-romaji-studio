/**
 * LocalStorage persistence for per-song offset, custom/synced LRC,
 * preferred YouTube video source, and studio display preferences.
 */

const PREFIX = 'yoasobi-romaji-studio:v1:';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export function getSongSettings(songId) {
  return readJson(`song:${songId}`, {
    offset: 0,
    videoIndex: 0,
    customLrc: null,
    customSource: null,
  });
}

export function saveSongSettings(songId, partial) {
  const current = getSongSettings(songId);
  const next = { ...current, ...partial };
  writeJson(`song:${songId}`, next);
  return next;
}

export function getStudioPrefs() {
  const prefs = readJson('prefs', {
    showRomaji: true,
    showKana: true,
    autoScroll: true,
    quizMode: 'off', // 'off' | 'romaji' | 'partial' | 'kanji'
    speed: 1.0,
  });
  // One-time migration (2026-12-28): kana line on by default so kanji-heavy
  // lyrics are readable while learning; respect the toggle after this.
  if (!prefs.kanaDefaultV2) {
    prefs.showKana = true;
    prefs.kanaDefaultV2 = true;
    writeJson('prefs', prefs);
  }
  return prefs;
}

export function saveStudioPrefs(partial) {
  const current = getStudioPrefs();
  const next = { ...current, ...partial };
  writeJson('prefs', next);
  return next;
}
