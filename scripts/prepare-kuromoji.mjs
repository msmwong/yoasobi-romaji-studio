import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const srcDictDir = path.join(rootDir, 'node_modules', 'kuromoji', 'dict');
const dstDictDir = path.join(rootDir, 'public', 'dict');

const srcBundle = path.join(rootDir, 'node_modules', 'kuromoji', 'build', 'kuromoji.js');
const dstVendorDir = path.join(rootDir, 'public', 'vendor');
const dstBundle = path.join(dstVendorDir, 'kuromoji.js');

if (!fs.existsSync(srcDictDir) || !fs.existsSync(srcBundle)) {
  console.error('[prepare-kuromoji] node_modules/kuromoji not found. Run npm install first.');
  process.exit(1);
}

// 1. Copy Kuromoji IPADIC dictionary files (.dat.gz) into public/dict/
fs.mkdirSync(dstDictDir, { recursive: true });
const dictFiles = fs.readdirSync(srcDictDir).filter((f) => f.endsWith('.dat.gz'));
for (const file of dictFiles) {
  fs.copyFileSync(path.join(srcDictDir, file), path.join(dstDictDir, file));
}

// 2. Copy and patch kuromoji.js for auto-decompressed .dat.gz responses
// Servers/CDNs (including GitHub Pages & some dev servers) may send Content-Encoding: gzip
// causing the browser to transparently decompress .dat.gz before XHR onload receives it.
// Checking the gzip magic bytes (0x1f 0x8b) ensures both raw-gzipped and auto-decompressed
// ArrayBuffers load cleanly.
fs.mkdirSync(dstVendorDir, { recursive: true });
const rawBundle = fs.readFileSync(srcBundle, 'utf8');

const targetSnippet = `        var arraybuffer = this.response;

        var gz = new zlib.Zlib.Gunzip(new Uint8Array(arraybuffer));
        var typed_array = gz.decompress();
        callback(null, typed_array.buffer);`;

const patchedSnippet = `        var arraybuffer = this.response;
        var bytes = new Uint8Array(arraybuffer);
        if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
            var gz = new zlib.Zlib.Gunzip(bytes);
            var typed_array = gz.decompress();
            callback(null, typed_array.buffer);
        } else {
            callback(null, arraybuffer);
        }`;

if (!rawBundle.includes(targetSnippet)) {
  console.error('[prepare-kuromoji] Failed to locate BrowserDictionaryLoader gunzip block in kuromoji.js');
  process.exit(1);
}

const patchedBundle = rawBundle.replace(targetSnippet, patchedSnippet);
fs.writeFileSync(dstBundle, patchedBundle, 'utf8');

console.log(
  `[prepare-kuromoji] Prepared ${dictFiles.length} dictionary files in public/dict/ and patched public/vendor/kuromoji.js`
);
