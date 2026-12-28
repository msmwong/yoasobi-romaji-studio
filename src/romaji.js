/**
 * In-browser Kuromoji Kanji -> Modified Hepburn Romaji engine.
 *
 * Includes:
 * - Auto-decompressed .dat.gz support (via patched public/vendor/kuromoji.js)
 * - Cross-token small tsu (っ / ッ) gemination (including tch before ch)
 * - Special readings: 二人 -> futari (single or split tokens), 一人 -> hitori
 * - Particle pronunciation overrides: は -> wa, へ -> e, を -> o
 * - Structured word-level output for Quiz Mask mode
 */

const KATAKANA_TO_HIRAGANA_OFFSET = 0x60;

export function katakanaToHiragana(str) {
  if (!str) return '';
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - KATAKANA_TO_HIRAGANA_OFFSET);
    } else {
      out += str[i];
    }
  }
  return out;
}

const DIGRAPH_MAP = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho', しぇ: 'she',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', ちぇ: 'che',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja',  じゅ: 'ju',  じょ: 'jo',  じぇ: 'je',
  ぢゃ: 'ja',  ぢゅ: 'ju',  ぢょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  ふぁ: 'fa',  ふぃ: 'fi',  ふぇ: 'fe',  ふぉ: 'fo',  ふゅ: 'fyu',
  てぃ: 'ti',  てゅ: 'tyu', とぅ: 'tu',
  でぃ: 'di',  でゅ: 'dyu', どぅ: 'du',
  うぃ: 'wi',  うぇ: 'we',  うぉ: 'wo',
  ゔぁ: 'va',  ゔぃ: 'vi',  ゔぇ: 've',  ゔぉ: 'vo',  ゔゅ: 'vyu',
  つぁ: 'tsa', つぃ: 'tsi', つぇ: 'tse', つぉ: 'tso',
  くぁ: 'kwa', くぃ: 'kwi', くぇ: 'kwe', くぉ: 'kwo',
  ぐぁ: 'gwa',
  いぇ: 'ye',
};

const MONOGRAPH_MAP = {
  あ: 'a',   い: 'i',   う: 'u',   え: 'e',   お: 'o',
  か: 'ka',  き: 'ki',  く: 'ku',  け: 'ke',  こ: 'ko',
  さ: 'sa',  し: 'shi', す: 'su',  せ: 'se',  そ: 'so',
  た: 'ta',  ち: 'chi', つ: 'tsu', て: 'te',  と: 'to',
  な: 'na',  に: 'ni',  ぬ: 'nu',  ね: 'ne',  の: 'no',
  は: 'ha',  ひ: 'hi',  ふ: 'fu',  へ: 'he',  ほ: 'ho',
  ま: 'ma',  み: 'mi',  む: 'mu',  め: 'me',  も: 'mo',
  や: 'ya',  ゆ: 'yu',  よ: 'yo',
  ら: 'ra',  り: 'ri',  る: 'ru',  れ: 're',  ろ: 'ro',
  わ: 'wa',  ゐ: 'wi',  ゑ: 'we',  を: 'o',   ん: 'n',
  が: 'ga',  ぎ: 'gi',  ぐ: 'gu',  げ: 'ge',  ご: 'go',
  ざ: 'za',  じ: 'ji',  ず: 'zu',  ぜ: 'ze',  ぞ: 'zo',
  だ: 'da',  ぢ: 'ji',  づ: 'zu',  で: 'de',  ど: 'do',
  ば: 'ba',  び: 'bi',  ぶ: 'bu',  べ: 'be',  ぼ: 'bo',
  ぱ: 'pa',  ぴ: 'pi',  ぷ: 'pu',  ぺ: 'pe',  ぽ: 'po',
  ゔ: 'vu',
  ぁ: 'a',   ぃ: 'i',   ぅ: 'u',   ぇ: 'e',   ぉ: 'o',
  ゃ: 'ya',  ゅ: 'yu',  ょ: 'yo',  ゎ: 'wa',
  ー: 'ー',
};

const PUNCTUATION_MAP = {
  '。': '.',
  '、': ',',
  '！': '!',
  '？': '?',
  '「': '"',
  '」': '"',
  '『': '"',
  '』': '"',
  '（': '(',
  '）': ')',
  '・': ' ',
  '　': ' ',
  '〜': '~',
  '～': '~',
  '…': '...',
};

const GEMINABLE_CONSONANTS = new Set([
  'b', 'c', 'd', 'f', 'g', 'h', 'j', 'k', 'm', 'p', 'r', 's', 't', 'v', 'w', 'y', 'z',
]);

function geminatePrefix(nextRomaji) {
  if (!nextRomaji) return '';
  const lower = nextRomaji.toLowerCase();
  if (lower.startsWith('ch')) {
    return 't';
  }
  const first = lower[0];
  if (GEMINABLE_CONSONANTS.has(first)) {
    return first;
  }
  return '';
}

/**
 * Convert a hiragana/mixed string into Modified Hepburn Romaji.
 * Leaves trailing 'っ' intact when `keepTrailingSokuon` is true so
 * cross-token gemination can resolve it against the following token.
 */
export function kanaToHepburn(input, { keepTrailingSokuon = false } = {}) {
  const hira = katakanaToHiragana(input);
  let out = '';
  let i = 0;

  while (i < hira.length) {
    const ch = hira[i];

    // Sokuon (small tsu)
    if (ch === 'っ') {
      if (i === hira.length - 1) {
        out += keepTrailingSokuon ? 'っ' : "'";
        i += 1;
        continue;
      }
      const nextPair = hira.slice(i + 1, i + 3);
      const nextRomaji = DIGRAPH_MAP[nextPair] || MONOGRAPH_MAP[hira[i + 1]] || '';
      const gem = geminatePrefix(nextRomaji);
      out += gem;
      i += 1;
      continue;
    }

    // Long vowel mark (chōonpu)
    if (ch === 'ー') {
      const lastVowelMatch = out.match(/[aeiou]$/i);
      if (lastVowelMatch) {
        out += lastVowelMatch[0];
      }
      i += 1;
      continue;
    }

    // Digraphs (e.g., きゃ, しゃ, ちゅ)
    const pair = hira.slice(i, i + 2);
    if (pair.length === 2 && DIGRAPH_MAP[pair]) {
      out += DIGRAPH_MAP[pair];
      i += 2;
      continue;
    }

    // Syllabic n before vowel or y -> n'
    if (ch === 'ん') {
      const nextChar = hira[i + 1];
      const nextRom = nextChar
        ? (DIGRAPH_MAP[hira.slice(i + 1, i + 3)] || MONOGRAPH_MAP[nextChar] || '')
        : '';
      if (nextRom && /^[aiueoy]/i.test(nextRom)) {
        out += "n'";
      } else {
        out += 'n';
      }
      i += 1;
      continue;
    }

    // Monograph
    if (MONOGRAPH_MAP[ch]) {
      out += MONOGRAPH_MAP[ch];
      i += 1;
      continue;
    }

    // Japanese punctuation
    if (PUNCTUATION_MAP[ch] !== undefined) {
      out += PUNCTUATION_MAP[ch];
      i += 1;
      continue;
    }

    // Passthrough ASCII / symbols
    out += ch;
    i += 1;
  }

  return out;
}

function hasJapanese(str) {
  return /[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9faf\u3400-\u4dbf々〆ヵヶ]/.test(str);
}

function isOnlyPunctuationOrSpace(str) {
  return /^[\s.,!?'"()~…・。、「」『』（）！？ー\-–—]+$/.test(str);
}

/**
 * Normalize Kuromoji tokens before romaji conversion:
 * - Merge split 二 + 人 -> 二人 (フタリ / futari)
 * - Force 二人 -> フタリ
 * - Merge split 一 + 人 -> 一人 (ヒトリ / hitori) unless followed by 前/目/称
 */
// Demonstratives Kuromoji splits with no reading for the kanji half
// (其 + れ -> 其/undefined), which would leak the raw kanji into romaji.
const SPLIT_DEMONSTRATIVES = {
  '其れ': 'ソレ',
  '其処': 'ソコ',
  '其方': 'ソチラ',
  '此れ': 'コレ',
};

function preprocessTokens(rawTokens) {
  const tokens = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const cur = rawTokens[i];
    const next = rawTokens[i + 1];
    const afterNext = rawTokens[i + 2];

    const mergedSurface = next ? cur.surface_form + next.surface_form : '';
    if (SPLIT_DEMONSTRATIVES[mergedSurface]) {
      tokens.push({
        ...cur,
        surface_form: mergedSurface,
        reading: SPLIT_DEMONSTRATIVES[mergedSurface],
        pronunciation: SPLIT_DEMONSTRATIVES[mergedSurface],
        pos: '名詞',
      });
      i += 1;
      continue;
    }

    // 煌びやか (kirabiyaka): Kuromoji splits 煌 with no reading, leaking it.
    if (cur.surface_form === '煌' && (!cur.reading || cur.reading === '*')) {
      tokens.push({ ...cur, reading: 'キラ', pronunciation: 'キラ' });
      continue;
    }

    if (cur.surface_form === '儘') {
      tokens.push({ ...cur, reading: 'ママ', pronunciation: 'ママ' });
      continue;
    }

    if (cur.surface_form === '二' && next && next.surface_form === '人') {
      tokens.push({
        ...cur,
        surface_form: '二人',
        reading: 'フタリ',
        pronunciation: 'フタリ',
        pos: '名詞',
      });
      i += 1;
      continue;
    }

    if (cur.surface_form === '二人') {
      tokens.push({
        ...cur,
        reading: 'フタリ',
        pronunciation: 'フタリ',
      });
      continue;
    }

    if (
      cur.surface_form === '一' &&
      next &&
      next.surface_form === '人' &&
      (!afterNext || !['前', '目', '称', '分', '役'].includes(afterNext.surface_form))
    ) {
      tokens.push({
        ...cur,
        surface_form: '一人',
        reading: 'ヒトリ',
        pronunciation: 'ヒトリ',
        pos: '名詞',
      });
      i += 1;
      continue;
    }

    if (cur.surface_form === '一人') {
      tokens.push({
        ...cur,
        reading: 'ヒトリ',
        pronunciation: 'ヒトリ',
      });
      continue;
    }

    tokens.push(cur);
  }
  return tokens;
}

function getTokenKana(token) {
  const surface = token.surface_form || '';

  // Special particle pronunciation overrides (は -> wa, へ -> e, を -> o)
  if (token.pos === '助詞') {
    if (surface === 'は') return 'わ';
    if (surface === 'へ') return 'え';
    if (surface === 'を') return 'お';
    if (surface === 'では') return 'でわ';
    if (surface === 'には') return 'にわ';
    if (surface === 'とは') return 'とわ';
    if (surface === 'へは') return 'えわ';
  }

  // Common greetings with は read as wa
  if (surface === 'こんにちは') return 'こんにちわ';
  if (surface === 'こんばんは') return 'こんばんわ';

  // Preserve pure ASCII / English tokens (e.g. "HEART", "BEAT", "Ah")
  if (!hasJapanese(surface)) {
    return surface;
  }

  // Prefer Kuromoji reading; fall back to surface_form if unknown ('*')
  const reading = token.reading && token.reading !== '*' ? token.reading : surface;
  return katakanaToHiragana(reading);
}

/**
 * Determine whether token `cur` should attach directly (no space) to the previous token
 * so inflected verbs/adjectives read naturally (e.g. 言った -> itta, 走って -> hashitte).
 */
function shouldAttachToPrevious(prev, cur) {
  if (!prev) return false;
  if (prev.surface.trim() === '' || cur.surface.trim() === '') return false;
  if (prev.endsWithSokuon) return true;
  if (cur.isPunctuation || prev.isPunctuation) return true;

  // Auxiliary verbs attach to verb/adjective/auxiliary stems (not nouns like 二人 + で)
  if (cur.pos === '助動詞' && ['動詞', '形容詞', '助動詞'].includes(prev.pos)) return true;
  if (cur.pos_detail_1 === '接尾' || cur.pos_detail_1 === '非自立') return true;

  // Conjunctive particles like て / で / ば attach only to verb/adjective/auxiliary stems
  if (
    cur.pos === '助詞' &&
    cur.pos_detail_1 === '接続助詞' &&
    ['動詞', '形容詞', '助動詞'].includes(prev.pos) &&
    ['て', 'で', 'ば', 'ちゃ', 'じゃ', 'たり', 'だり', 'つつ', 'ながら'].includes(cur.surface)
  ) {
    return true;
  }

  // Keep consecutive English letters separate unless punctuation
  if (!hasJapanese(prev.surface) && !hasJapanese(cur.surface)) {
    return false;
  }

  return false;
}

/**
 * Convert an array of Kuromoji tokens into:
 * - `romaji`: full Modified Hepburn string
 * - `hiragana`: full Hiragana reading string
 * - `words`: array of grouped `{ romaji, surface, reading, isPunctuation }` for Quiz Mask
 */
export function tokensToRomaji(rawTokens) {
  const tokens = preprocessTokens(rawTokens);

  // Step 1: Extract kana and initial romaji (keeping trailing っ for cross-token gemination)
  const items = tokens.map((token) => {
    const surface = token.surface_form || '';
    const isAscii = !hasJapanese(surface) && !Object.prototype.hasOwnProperty.call(PUNCTUATION_MAP, surface);
    const isPunct = isOnlyPunctuationOrSpace(surface);
    const kana = getTokenKana(token);
    const romaji = isAscii
      ? surface
      : kanaToHepburn(kana, { keepTrailingSokuon: true });

    return {
      surface,
      pos: token.pos,
      pos_detail_1: token.pos_detail_1,
      kana,
      romaji,
      isAscii,
      isPunctuation: isPunct,
      endsWithSokuon: romaji.endsWith('っ'),
    };
  });

  // Step 2: Resolve cross-token っ gemination & cross-token ん before vowel/y
  for (let i = 0; i < items.length; i++) {
    const cur = items[i];
    const next = items[i + 1];

    if (cur.endsWithSokuon) {
      cur.romaji = cur.romaji.slice(0, -1);
      if (next && !next.isPunctuation && next.romaji) {
        const gem = geminatePrefix(next.romaji);
        if (gem) {
          cur.romaji += gem;
        }
      } else {
        cur.romaji += "'";
      }
    }

    // If token ends with syllabic 'ん' and attaches to next token starting with vowel/y
    if (
      !cur.isAscii &&
      cur.kana.endsWith('ん') &&
      next &&
      !next.isPunctuation &&
      shouldAttachToPrevious(cur, next) &&
      /^[aiueoy]/i.test(next.romaji)
    ) {
      cur.romaji += "'";
    }
  }

  // Step 3: Group tokens into natural karaoke words
  const words = [];
  for (let i = 0; i < items.length; i++) {
    const cur = items[i];
    if (cur.surface.trim() === '') {
      continue;
    }
    const prev = items[i - 1];
    const attach = words.length > 0 && shouldAttachToPrevious(prev, cur);

    if (attach && !cur.isPunctuation && !words[words.length - 1].isPunctuation) {
      const last = words[words.length - 1];
      last.surface += cur.surface;
      last.reading += cur.kana;
      last.romaji += cur.romaji;
    } else if (cur.isPunctuation && words.length > 0) {
      const mappedPunct = cur.romaji.trim();
      if (mappedPunct) {
        words[words.length - 1].surface += cur.surface;
        words[words.length - 1].reading += cur.kana;
        words[words.length - 1].romaji += mappedPunct;
      }
    } else {
      words.push({
        surface: cur.surface,
        reading: cur.kana,
        romaji: cur.romaji,
        isPunctuation: cur.isPunctuation,
      });
    }
  }

  const romaji = words
    .map((w) => w.romaji)
    .join(' ')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const hiragana = items
    .map((it) => it.kana)
    .join('')
    .trim();

  return { romaji, hiragana, words };
}

// ---------------------------------------------------------------------------
// Browser Kuromoji loader (singleton)
// ---------------------------------------------------------------------------

let tokenizerPromise = null;

function loadKuromojiScript() {
  if (typeof window !== 'undefined' && window.kuromoji) {
    return Promise.resolve(window.kuromoji);
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './vendor/kuromoji.js';
    script.async = true;
    script.onload = () => {
      if (window.kuromoji) {
        resolve(window.kuromoji);
      } else {
        reject(new Error('Kuromoji global was not initialized after loading ./vendor/kuromoji.js'));
      }
    };
    script.onerror = () => reject(new Error('Failed to load ./vendor/kuromoji.js'));
    document.head.appendChild(script);
  });
}

export function initKuromoji() {
  if (tokenizerPromise) return tokenizerPromise;

  tokenizerPromise = loadKuromojiScript()
    .then(
      (kuromoji) =>
        new Promise((resolve, reject) => {
          kuromoji.builder({ dicPath: './dict/' }).build((err, tokenizer) => {
            if (err) {
              reject(err);
            } else {
              resolve(tokenizer);
            }
          });
        })
    )
    .catch((err) => {
      // Allow a later retry to start fresh instead of re-awaiting a
      // permanently rejected promise.
      tokenizerPromise = null;
      throw err;
    });

  return tokenizerPromise;
}

export function convertLineWithTokenizer(tokenizer, text) {
  if (!text || !text.trim()) {
    return { romaji: '', hiragana: '', words: [] };
  }
  if (!tokenizer) {
    // Dictionary still loading (or failed): report pending instead of a
    // kana-only fallback, which left kanji raw in the romaji line
    // (e.g. 過ぎる日々 -> 過giruhibi) and read as "not romaji".
    return { romaji: '', hiragana: '', words: [], pending: true };
  }
  const tokens = tokenizer.tokenize(text);
  return tokensToRomaji(tokens);
}
