import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import kuromoji from 'kuromoji';
import { tokensToRomaji, convertLineWithTokenizer } from '../src/romaji.js';
import { parseLrc, serializeLrc } from '../src/lrc.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function buildTokenizer() {
  return new Promise((resolve, reject) => {
    kuromoji
      .builder({ dicPath: path.join(rootDir, 'node_modules', 'kuromoji', 'dict') })
      .build((err, tokenizer) => {
        if (err) reject(err);
        else resolve(tokenizer);
      });
  });
}

test('Kuromoji Kanji -> Hepburn Romaji linguistic rules', async (t) => {
  const tokenizer = await buildTokenizer();
  const convert = (text) => tokensToRomaji(tokenizer.tokenize(text)).romaji;

  await t.test('二人 -> futari', () => {
    assert.match(convert('二人で'), /\bfutari\b/i);
    assert.equal(convert('二人'), 'futari');
  });

  await t.test('particles は -> wa, へ -> e, を -> o', () => {
    const line = convert('僕は君へ手を伸ばす');
    assert.match(line, /\bwa\b/);
    assert.match(line, /\be\b/);
    assert.match(line, /\bo\b/);
  });

  await t.test('cross-token っ gemination (including tch before ch)', () => {
    assert.equal(convert('言った'), 'itta');
    assert.equal(convert('走って'), 'hashitte');
    assert.equal(convert('そっと'), 'sotto');
    assert.equal(convert('待っちゃった'), 'matchatta');
  });

  await t.test('demonstratives 其れ/其処/此れ do not leak raw kanji', () => {
    assert.equal(convert('其れでも'), 'sore demo');
    assert.match(convert('其処にいる'), /^soko /);
    assert.equal(convert('此れは夢'), 'kore wa yume');
    assert.equal(convert('其の儘'), 'sono mama');
  });

  await t.test('YOASOBI sample lyrics & English passthrough', () => {
    const heartBeat = convert('HEART BEAT 響く');
    assert.ok(heartBeat.startsWith('HEART BEAT'));
    const yoru = convert('沈むように溶けてゆくように');
    assert.match(yoru, /shizumu/i);
    assert.match(yoru, /toketeyuku|tokete/i);
  });
});

test('Patched public/vendor/kuromoji.js checks gzip magic bytes 0x1f 0x8b', () => {
  const patched = fs.readFileSync(
    path.join(rootDir, 'public', 'vendor', 'kuromoji.js'),
    'utf8'
  );
  assert.ok(
    patched.includes('bytes[0] === 0x1f && bytes[1] === 0x8b'),
    'Expected gzip magic byte check in patched kuromoji.js'
  );
});

test('LRC parser and serializer round-trip', () => {
  const sample = '[00:12.50] 沈むように溶けてゆくように\n[00:16.05] 二人だけの空が広がる夜に';
  const lines = parseLrc(sample);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].time, 12.5);
  assert.equal(lines[1].time, 16.05);
  const out = serializeLrc(lines);
  assert.match(out, /\[00:12\.50\] 沈むように溶けてゆくように/);
});

test('YOASOBI + Lilas catalog integrity', async () => {
  const { SONGS } = await import('../src/songs.js');
  assert.equal(SONGS.length, 59);
  assert.equal(SONGS.filter((s) => s.artist === 'YOASOBI').length, 38);
  assert.equal(SONGS.filter((s) => s.artist.includes('幾田りら')).length, 21);
  const ids = new Set();
  for (const song of SONGS) {
    assert.ok(!ids.has(song.id), `Duplicate song id: ${song.id}`);
    ids.add(song.id);
    assert.ok(song.youtubeSources.length >= 1, `Missing YouTube source for ${song.id}`);
    for (const src of song.youtubeSources) {
      assert.match(src.id, /^[A-Za-z0-9_-]{11}$/, `Invalid YouTube ID ${src.id} on ${song.id}`);
    }
  }
});

test('no-tokenizer fallback never leaks kanji as romaji', () => {
  const out = convertLineWithTokenizer(null, '過ぎる日々にあくびが出る');
  assert.equal(out.pending, true);
  assert.equal(out.romaji, '');
  assert.doesNotMatch(out.romaji, /[\u4e00-\u9faf]/);
});

test('煌びやか does not leak raw 煌 into romaji', async () => {
  const tokenizer = await buildTokenizer();
  const out = convertLineWithTokenizer(tokenizer, '煌びやかな舞台');
  assert.doesNotMatch(out.romaji, /[\u4e00-\u9faf]/);
  assert.match(out.romaji, /kira biyaka/);
});
