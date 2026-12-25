/* Krawall Arena - Navigation fuer die KI (Besitzer: H2). A* auf dem Kachelgitter, 8 Richtungen ohne Eckenschneiden.
 * Reine Funktionen auf einem Gitter, DOM-frei. Puffer werden wiederverwendet (keine Allokation pro Suche ausser der Rueckgabe). */
(function (root) {
  'use strict';
  const KA = root.KA;
  const SQ2 = Math.SQRT2;
  const N = KA.Nav = {};
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]];
  const DIRS_REV = DIRS.slice().reverse();
  let scratch = null;

  /* Gitter einer Karte: begehbar = nicht Mauer/Fels/Wasser/Kiste (Gebuesch ist begehbar).
   * Wird mit refresh() aktualisiert, weil Waende in der Verlaengerung fallen oder zerbrechen. */
  N.grid = function (map) {
    let g = map.__nav;
    if (!g) {
      g = map.__nav = { w: map.w, h: map.h, walk: new Uint8Array(map.w * map.h) };
    }
    N.refresh(map, g);
    return g;
  };
  N.refresh = function (map, g) {
    g = g || map.__nav;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      g.walk[y * g.w + x] = KA.tileBlocksMove(map.get(x, y)) ? 0 : 1;
    }
    return g;
  };

  N.walkable = function (g, x, y) {
    const tx = Math.floor(x), ty = Math.floor(y);
    return tx >= 0 && ty >= 0 && tx < g.w && ty < g.h && g.walk[ty * g.w + tx] === 1;
  };

  /* Ist die Strecke frei (Punkte in ~0,25-Kachel-Abstand)? Mit Seitenabstand fuer den Einheitenradius. */
  N.clearLine = function (g, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 1e-6) return N.walkable(g, x0, y0);
    const steps = Math.ceil(len / 0.25);
    const px = -dy / len * 0.35, py = dx / len * 0.35;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = x0 + dx * t, y = y0 + dy * t;
      if (!N.walkable(g, x, y) || !N.walkable(g, x + px, y + py) || !N.walkable(g, x - px, y - py)) return false;
    }
    return true;
  };

  /* Heap-basierte Suche. Rueckgabe: Array {x,y} der Kachelmitten (ohne Startkachel) oder null. */
  N.path = function (g, sx, sy, tx, ty, maxNodes) {
    const w = g.w, h = g.h, n = w * h;
    sx = Math.floor(sx); sy = Math.floor(sy); tx = Math.floor(tx); ty = Math.floor(ty);
    if (sx < 0 || sy < 0 || tx < 0 || ty < 0 || sx >= w || sy >= h || tx >= w || ty >= h) return null;
    /* Ziel unbegehbar? Naechste begehbare Kachel im Umkreis 2 nehmen */
    if (!g.walk[ty * w + tx]) {
      let best = null, bd = 1e9;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = tx + dx, y = ty + dy;
        if (x < 0 || y < 0 || x >= w || y >= h || !g.walk[y * w + x]) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = [x, y]; }
      }
      if (!best) return null;
      tx = best[0]; ty = best[1];
    }
    if (!g.walk[sy * w + sx]) return null;
    if (!scratch || scratch.n !== n) {
      scratch = { n, gs: new Float32Array(n), par: new Int32Array(n), seen: new Int32Array(n), closed: new Int32Array(n), gen: 0 };
    }
    const S = scratch;
    S.gen++;
    const gen = S.gen;
    const start = sy * w + sx, goal = ty * w + tx;
    /* Nachbarreihenfolge je Zielrichtung spiegeln: gleich gute Wege werden fuer beide Teams gleich gewaehlt (S1-34) */
    const dirs = ty < sy ? DIRS_REV : DIRS;
    const hk = [], hf = [];           // Heap: Knoten und Prioritaet
    const hpush = (k, f) => {
      let i = hk.length; hk.push(k); hf.push(f);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (hf[p] <= hf[i]) break;
        [hk[p], hk[i]] = [hk[i], hk[p]]; [hf[p], hf[i]] = [hf[i], hf[p]]; i = p;
      }
    };
    const hpop = () => {
      const top = hk[0];
      const lk = hk.pop(), lf = hf.pop();
      if (hk.length) {
        hk[0] = lk; hf[0] = lf;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < hk.length && hf[l] < hf[m]) m = l;
          if (r < hk.length && hf[r] < hf[m]) m = r;
          if (m === i) break;
          [hk[m], hk[i]] = [hk[i], hk[m]]; [hf[m], hf[i]] = [hf[i], hf[m]]; i = m;
        }
      }
      return top;
    };
    const hfun = k => {
      const x = k % w, y = (k - x) / w, dx = Math.abs(x - tx), dy = Math.abs(y - ty);
      return (dx + dy) + (SQ2 - 2) * Math.min(dx, dy);
    };
    S.seen[start] = gen; S.gs[start] = 0; S.par[start] = -1;
    hpush(start, hfun(start));
    let expanded = 0, found = false;
    while (hk.length) {
      const cur = hpop();
      if (S.closed[cur] === gen) continue;
      S.closed[cur] = gen;
      if (cur === goal) { found = true; break; }
      if (++expanded > (maxNodes || 3000)) break;
      const cx = cur % w, cy = (cur - cx) / w;
      for (let d = 0; d < 8; d++) {
        const dd = dirs[d], nx = cx + dd[0], ny = cy + dd[1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nk = ny * w + nx;
        if (!g.walk[nk] || S.closed[nk] === gen) continue;
        if (dd[2] > 1) {   // Diagonale nur, wenn beide Nachbarn frei sind
          if (!g.walk[cy * w + nx] || !g.walk[ny * w + cx]) continue;
        }
        const ng = S.gs[cur] + dd[2];
        if (S.seen[nk] !== gen || ng < S.gs[nk]) {
          S.seen[nk] = gen; S.gs[nk] = ng; S.par[nk] = cur;
          hpush(nk, ng + hfun(nk));
        }
      }
    }
    if (!found) return null;
    const out = [];
    for (let k = goal; k !== start && k >= 0; k = S.par[k]) {
      const x = k % w;
      out.push({ x: x + 0.5, y: (k - x) / w + 0.5 });
    }
    out.reverse();
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
