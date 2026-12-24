#!/usr/bin/env node
/* Baut aus index.html EINE Datei: dist/index.html (CSS, JS, Icon und Manifest-Infos eingebettet).
 * Dazu dist/krawall-arena.zip mit index.html und Icon an der Wurzel (zip-Programm oder eigener Schreiber).
 * Aufruf: node tools/build.js   (ohne Abhaengigkeiten, Node 14+). Prueft am Ende, ob noch externe Verweise uebrig sind. */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const exists = f => fs.existsSync(path.join(ROOT, f));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* Inhalte eines <script>/<style>-Blocks: schliessende Tags escapen, damit der Text den Block nicht vorzeitig beendet */
const inline = code => code.replace(/<\/(script|style)/gi, (m, tag) => '<\\/' + tag);
const attrEsc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/* ---------- eigener ZIP-Schreiber (Methode "store", ohne Kompression) ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function writeZipStore(zipPath, files) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const data = fs.readFileSync(f.path), name = Buffer.from(f.name, 'utf8'), crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, name, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(0, 10); ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdSize, 12); eocd.writeUInt32LE(offset, 16);
  fs.writeFileSync(zipPath, Buffer.concat(parts.concat(central, [eocd])));
}

function makeZip(zipPath, files) {
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  const r = spawnSync('zip', ['-j', '-q', '-X', zipPath].concat(files.map(f => f.path)), { stdio: 'ignore' });
  if (r.status === 0 && fs.existsSync(zipPath)) return 'zip';
  writeZipStore(zipPath, files);
  return 'eigener Schreiber';
}

/* ---------- Bau ---------- */
function build() {
  let html = read('index.html');
  const manifest = JSON.parse(read('manifest.webmanifest'));

  /* CSS inline */
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, f) => {
    if (!exists(f)) throw new Error('CSS fehlt: ' + f);
    return '<style>\n' + inline(read(f)) + '\n</style>';
  });

  /* Manifest-Infos inline (ohne Link: die Datei gibt es in dist/ nicht) */
  html = html.replace(/<link rel="manifest"[^>]*>\s*/g, () =>
    '<script type="application/manifest+json" id="ka-manifest">' + inline(JSON.stringify(manifest)) + '</script>\n');

  /* Icon als Datenadresse */
  const icon = exists('assets/icon-192.png') ? 'assets/icon-192.png' : exists('assets/icon-512.png') ? 'assets/icon-512.png' : null;
  html = html.replace(/<link rel="icon" type="image\/png" href="[^"]+">/g, () => {
    if (!icon) return '';
    return '<link rel="icon" type="image/png" href="data:image/png;base64,' + fs.readFileSync(path.join(ROOT, icon)).toString('base64') + '">';
  });

  /* JS inline, in der Reihenfolge aus index.html */
  html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, f) => {
    if (!exists(f)) throw new Error('Skript fehlt: ' + f);
    return '<script>\n' + inline(read(f)) + '\n</script>';
  });

  if (!fs.existsSync(DIST)) fs.mkdirSync(DIST, { recursive: true });
  const outHtml = path.join(DIST, 'index.html');
  fs.writeFileSync(outHtml, html);

  /* ZIP: index.html und Icon an der Wurzel */
  const zipFiles = [{ name: 'index.html', path: outHtml }];
  const rootIcon = exists('assets/icon-512.png') ? 'assets/icon-512.png' : null;
  if (rootIcon) zipFiles.push({ name: 'icon-512.png', path: path.join(ROOT, rootIcon) });
  const zipPath = path.join(DIST, 'krawall-arena.zip');
  const how = makeZip(zipPath, zipFiles);

  return { html, outHtml, zipPath, how, icon };
}

/* ---------- Pruefung: keine externen Verweise ---------- */
function audit(html) {
  const problems = [];
  const attrRe = /<(script|link|img|iframe|source|audio|video)\b[^>]*?\b(src|href)\s*=\s*["']?([^"'\s>]+)/gi;
  let m;
  while ((m = attrRe.exec(html))) {
    if (!/^(data:|#|blob:)/i.test(m[3])) problems.push('Verweis ' + m[1] + ' ' + m[2] + '="' + m[3].slice(0, 80) + '"');
  }
  const cssRe = /url\(\s*["']?(https?:|\/\/)/gi;
  while ((m = cssRe.exec(html))) problems.push('CSS url(' + m[1] + ')');
  if (/@import\s/.test(html)) problems.push('@import gefunden');
  const urls = (html.match(/https?:\/\/[^\s"'`)<>]+/g) || []);
  const known = new Set(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml']);
  const other = [...new Set(urls.filter(u => !known.has(u.replace(/[.,;]+$/, ''))))];
  return { problems, other };
}

if (require.main === module) {
  const r = build();
  const a = audit(r.html);
  const kb = f => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
  console.log('dist/index.html   ' + kb(r.outHtml));
  console.log('dist/krawall-arena.zip ' + kb(r.zipPath) + ' (' + r.how + ')');
  console.log('Icon eingebettet: ' + (r.icon || 'nein (assets/ leer)'));
  if (a.other.length) console.log('Hinweis, Texte mit Adressen (keine Verweise):\n  ' + a.other.join('\n  '));
  if (a.problems.length) {
    console.error('FEHLER, externe Verweise uebrig:\n  ' + a.problems.join('\n  '));
    process.exit(1);
  }
  console.log('Pruefung: keine externen Verweise.');
}

module.exports = { build, audit, writeZipStore, crc32, attrEsc };
