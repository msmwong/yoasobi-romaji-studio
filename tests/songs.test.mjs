import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS } from '../src/songs.js';

test('catalog has 37 YOASOBI + 21 Lilas solo songs with unique ids', () => {
  assert.equal(SONGS.filter((s) => s.artist === 'YOASOBI').length, 37);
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
