/* Laedt alle DOM-freien Module (Kern, Daten, Simulation, Modi, KI) in Node - Reihenfolge aus index.html. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
module.exports = function load(opts) {
  opts = opts || {};
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const want = /^js\/(core\/ka|data\/|sim\/|ai\/)/;
  const missing = [];
  for (const m of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
    if (!want.test(m[1])) continue;
    const f = path.join(ROOT, m[1]);
    if (!fs.existsSync(f)) { missing.push(m[1]); continue; }
    vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
  }
  if (missing.length && !opts.quiet) console.warn('Fehlende Dateien:', missing.join(', '));
  return globalThis.KA;
};
