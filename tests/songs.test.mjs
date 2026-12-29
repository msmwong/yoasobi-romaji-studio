import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS } from '../src/songs.js';

test('catalog has 38 YOASOBI + 21 Lilas solo songs with unique ids', () => {
  assert.equal(SONGS.filter((s) => s.artist === 'YOASOBI').length, 38);
  assert.equal(SONGS.filter((s) => s.artist.includes('幾田りら')).length, 21);
  assert.equal(new Set(SONGS.map((s) => s.id)).size, SONGS.length);
});

test('every song has valid YouTube source ids and LRCLIB lookup', () => {
  for (const song of SONGS) {
    assert.ok(song.youtubeSources.length >= 1, song.id);
    for (const src of song.youtubeSources) {
      assert.match(src.id, /^[A-Za-z0-9_-]{11}$/, `${song.id}: ${src.id}`);
      assert.ok(src.label, song.id);
    }
    assert.ok(song.lrclib.artist && song.lrclib.track && song.lrclib.fallbackQuery, song.id);
  }
});

test('Lilas pinned starter is スパークル with FIRST TAKE alternate', () => {
  const sparkle = SONGS.find((s) => s.id === 'lilas-sparkle');
  assert.equal(sparkle.featured, true);
  assert.deepEqual(
    sparkle.youtubeSources.map((s) => s.id),
    ['q4CbHfW3Ji8', 'iMYj4IqPGq4', 'eBA3AzSVxBg'],
  );
});

test('YOASOBI concert/live alternate sources from official channel', () => {
  const yoasobi = SONGS.filter((s) => s.artist === 'YOASOBI');
  const live = yoasobi.flatMap((s) =>
    s.youtubeSources.filter((v) => v.label.startsWith('Live')).map((v) => ({ song: s.id, ...v })),
  );
  // 45 live sources across 29 songs (Live playlist + CDTV + 会心の一撃 cover, checked 2026-12-29)
  assert.equal(live.length, 45);
  assert.equal(new Set(live.map((v) => v.song)).size, 29);
  // No duplicate video ids anywhere in the catalog
  const allIds = SONGS.flatMap((s) => s.youtubeSources.map((v) => v.id));
  assert.equal(new Set(allIds).size, allIds.length);
  // Spot checks: Hong Kong Clockenflap + Tokyo Dome versions exist
  const idol = SONGS.find((s) => s.id === 'idol');
  assert.ok(idol.youtubeSources.some((v) => v.id === 'c9kyYxSfS-A' && v.label.includes('Clockenflap')));
  const gunjou = SONGS.find((s) => s.id === 'gunjou');
  assert.equal(gunjou.youtubeSources.filter((v) => v.label.startsWith('Live')).length, 3);
  // Single-line-source songs got their own live versions (not a neighbour's)
  for (const [id, vid] of [
    ['adventure', 'Av_ap5UDOAE'],
    ['monotone', 'bWmBf__1wv8'],
    ['gekijou', 'Id73ldMVW34'],
    ['sakihokore', 'SyZQVKoWznM'],
    ['killa', '1n-iLgXo9aY'],
  ]) {
    const song = SONGS.find((s) => s.id === id);
    assert.ok(song.youtubeSources.some((v) => v.id === vid), `${id} missing ${vid}`);
  }
  // Official MV stays the default (first) source for featured songs
  assert.equal(gunjou.youtubeSources[0].label, 'Official MV');
});
