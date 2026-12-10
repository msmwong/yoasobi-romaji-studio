/**
 * LRC parser, serializer, and live LRCLIB API client.
 */

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Parse LRC formatted text into sorted lyric lines:
 *   [{ time: number | null, text: string }]
 */
export function parseLrc(lrcText) {
  if (!lrcText || !lrcText.trim()) return [];
  const rawLines = lrcText.replace(/\r\n/g, '\n').split('\n');
  const parsed = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Ignore LRC metadata tags like [ar:...], [ti:...], [al:...], [by:...], [offset:...]
    if (/^\[(ar|ti|al|by|au|length|offset|re|ve):/i.test(trimmed)) {
      continue;
    }

    const matches = [...trimmed.matchAll(TIMESTAMP_REGEX)];
    const lyricText = trimmed.replace(TIMESTAMP_REGEX, '').trim();

    if (matches.length > 0) {
      for (const m of matches) {
        const mins = parseInt(m[1], 10);
        const secs = parseInt(m[2], 10);
        const fracRaw = m[3] || '0';
        const frac =
          fracRaw.length === 3
            ? parseInt(fracRaw, 10) / 1000
            : fracRaw.length === 2
              ? parseInt(fracRaw, 10) / 100
              : parseInt(fracRaw, 10) / 10;
        const time = mins * 60 + secs + frac;
        if (lyricText) {
          parsed.push({ time, text: lyricText });
        }
      }
    } else if (lyricText) {
      // Plain unsynced lyric line
      parsed.push({ time: null, text: lyricText });
    }
  }

  // Sort timed lines chronologically while preserving order of unsynced lines
  const hasAnyTime = parsed.some((l) => l.time !== null);
  if (hasAnyTime) {
    parsed.sort((a, b) => {
      if (a.time === null && b.time === null) return 0;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time - b.time;
    });
  }

  return parsed;
}

/**
 * Format seconds as LRC timestamp [mm:ss.xx]
 */
export function formatLrcTime(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) {
    return '--:--.--';
  }
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * Format seconds for player clock display (m:ss or m:ss.d)
 */
export function formatDisplayTime(seconds, showTenths = false) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return showTenths ? '0:00.0' : '0:00';
  }
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  if (showTenths) {
    const tenths = Math.floor((safe - Math.floor(safe)) * 10);
    return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Serialize lyric lines back into standard .lrc format
 */
export function serializeLrc(lines, meta = {}) {
  const header = [];
  if (meta.title) header.push(`[ti:${meta.title}]`);
  if (meta.artist) header.push(`[ar:${meta.artist}]`);
  const body = lines.map((line) => {
    if (line.time !== null && Number.isFinite(line.time)) {
      return `[${formatLrcTime(line.time)}] ${line.text}`;
    }
    return line.text;
  });
  return [...header, ...body].join('\n');
}

/**
 * Fetch live synced lyrics from LRCLIB (CORS-enabled public API).
 */
export async function fetchLrclibForSong(song) {
  const { artist, track, fallbackQuery } = song.lrclib;

  // 1. Try exact match first
  try {
    const exactUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(track)}`;
    const res = await fetch(exactUrl, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data && (data.syncedLyrics || data.plainLyrics)) {
        return {
          synced: Boolean(data.syncedLyrics),
          rawLrc: data.syncedLyrics || data.plainLyrics,
          source: data.syncedLyrics ? 'LRCLIB (Synced)' : 'LRCLIB (Plain)',
          trackName: data.trackName || track,
          artistName: data.artistName || artist,
          duration: data.duration || null,
        };
      }
    }
  } catch {
    // Fall through to search endpoint
  }

  // 2. Fallback to LRCLIB search endpoint
  const query = fallbackQuery || `${artist} ${track}`;
  const results = await searchLrclib(query);
  if (results.length > 0) {
    const best = results.find((r) => r.syncedLyrics) || results[0];
    return {
      synced: Boolean(best.syncedLyrics),
      rawLrc: best.syncedLyrics || best.plainLyrics || '',
      source: best.syncedLyrics ? 'LRCLIB Search (Synced)' : 'LRCLIB Search (Plain)',
      trackName: best.trackName || track,
      artistName: best.artistName || artist,
      duration: best.duration || null,
    };
  }

  throw new Error(`No lyrics found on LRCLIB for "${query}". You can paste or edit LRC manually.`);
}

export async function searchLrclib(query) {
  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`LRCLIB request failed (HTTP ${res.status})`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data.filter((item) => item.syncedLyrics || item.plainLyrics);
}
