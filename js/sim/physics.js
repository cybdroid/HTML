/* Krawall Arena - Physik (Besitzer: H1 Engine). DOM-frei, laeuft in Node.
 * Kachelkarte, Kreis-gegen-Kachel-Kollision mit Entlanggleiten, Eckenhilfe,
 * Sweep fuer schnelle Projektile und Suche nach der naechsten freien Kachel. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const P = KA.Physics = {};
  const SOLID = KA.T.SOLID;

  /* Karte: tiles = Uint8Array, ausserhalb = SOLID */
  P.makeMap = function (id, w, h, theme, tiles) {
    const m = {
      id, w, h, theme, tiles,
      spawns: { 0: [], 1: [], P: [] },
      markers: { K: [], G: [], O: [], S: [], T: [] },
      get(tx, ty) {
        if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return SOLID;
        return m.tiles[ty * m.w + tx];
      },
      set(tx, ty, t) {
        if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return;
        m.tiles[ty * m.w + tx] = t;
      }
    };
    return m;
  };

  /* Blockiert Bewegung? Wasser und Mauern blocken Einheiten, Gebuesch nicht. */
  P.solidAt = function (map, tx, ty) { return KA.tileBlocksMove(map.get(tx, ty)); };

  /* Kreis (x,y,r) ueberlappt eine blockierende Kachel? */
  P.circleHitsWall = function (map, x, y, r) {
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), y0 = Math.floor(y - r), y1 = Math.floor(y + r);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!P.solidAt(map, tx, ty)) continue;
      // Naechster Punkt der Kachel zum Kreismittelpunkt
      const nx = KA.util.clamp(x, tx, tx + 1), ny = KA.util.clamp(y, ty, ty + 1);
      const dx = x - nx, dy = y - ny;
      if (dx * dx + dy * dy < r * r - 1e-9) return true;
    }
    return false;
  };

  /* Bewegt einen Kreis um (dx,dy) mit Kollision.
   * Achsenweise aufgeteilt (Entlanggleiten an Waenden). Kleine Eckenhilfe:
   * blockiert eine Achse knapp an einer Kachelkante, wird seitlich etwas korrigiert,
   * damit man nicht an Kanten haengen bleibt. Schreibt das Ergebnis nach ent.x/ent.y.
   * Rueckgabe: { hitX, hitY } (true wenn die Achse blockiert war). */
  const _res = { x: 0, y: 0, hitX: false, hitY: false };
  P.moveCircle = function (map, x, y, r, dx, dy, out) {
    out = out || _res;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (r * 0.5)));
    let cx = x, cy = y, hitX = false, hitY = false;
    const sx = dx / steps, sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      // X-Achse
      if (sx !== 0) {
        const nx = cx + sx;
        if (!P.circleHitsWall(map, nx, cy, r)) cx = nx;
        else {
          hitX = true;
          // Eckenhilfe: seitlich um bis zu 0,25 Kacheln schieben, wenn der Weg dadurch frei wird
          let fixed = false;
          for (let off = 0.06; off <= 0.25 && !fixed; off += 0.06) {
            if (!P.circleHitsWall(map, nx, cy - off, r)) { cy -= off; cx = nx; fixed = true; }
            else if (!P.circleHitsWall(map, nx, cy + off, r)) { cy += off; cx = nx; fixed = true; }
          }
        }
      }
      // Y-Achse
      if (sy !== 0) {
        const ny = cy + sy;
        if (!P.circleHitsWall(map, cx, ny, r)) cy = ny;
        else {
          hitY = true;
          let fixed = false;
          for (let off = 0.06; off <= 0.25 && !fixed; off += 0.06) {
            if (!P.circleHitsWall(map, cx - off, ny, r)) { cx -= off; cy = ny; fixed = true; }
            else if (!P.circleHitsWall(map, cx + off, ny, r)) { cx += off; cy = ny; fixed = true; }
          }
        }
      }
    }
    out.x = cx; out.y = cy; out.hitX = hitX; out.hitY = hitY;
    return out;
  };

  /* Naechster freier Punkt fuer einen Kreis (Landung nach Sprung/Rueckstoss/Haken).
   * Sucht in wachsenden Ringen um (x,y) bis zu maxR Kacheln. */
  P.freeSpot = function (map, x, y, r, maxR) {
    // Nur Plaetze innerhalb der Karte und ohne Wandueberlappung (S1-02: frueher kam der Ausgangspunkt zurueck)
    const okp = (px, py) => px >= r && py >= r && px <= map.w - r && py <= map.h - r && !P.circleHitsWall(map, px, py, r);
    if (okp(x, y)) return { x, y };
    maxR = Math.max(maxR || 6, 12);
    for (let rad = 0.25; rad <= maxR; rad += 0.25) {
      const n = Math.max(8, Math.round(rad * 14));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * KA.util.TAU;
        const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
        if (okp(px, py)) return { x: px, y: py };
      }
    }
    return { x: KA.util.clamp(x, r, map.w - r), y: KA.util.clamp(y, r, map.h - r) };
  };

  /* Landeplatz nach Sprung/Wurf: freie Kachel nahe (x,y), innerhalb der Karte. Findet sich keine,
   * auf der Linie zurueck zum Start (sx,sy) gehen, bis der Platz frei ist. Nie ausserhalb der Karte. */
  P.landSpot = function (map, x, y, r, sx, sy) {
    const ok = (px, py) => px >= r && py >= r && px <= map.w - r && py <= map.h - r && !P.circleHitsWall(map, px, py, r);
    if (ok(x, y)) return { x, y };
    for (let rad = 0.25; rad <= 5; rad += 0.25) {
      const n = Math.max(8, Math.round(rad * 14));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * KA.util.TAU;
        const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
        if (ok(px, py)) return { x: px, y: py };
      }
    }
    for (let k = 0.95; k >= 0; k -= 0.05) {
      const px = sx + (x - sx) * k, py = sy + (y - sy) * k;
      if (ok(px, py)) return { x: px, y: py };
    }
    return { x: sx, y: sy };
  };

  /* Sweep fuer Projektile (Punkt oder Kreis mit Radius r): prueft, ob die Strecke
   * von (x0,y0) nach (x1,y1) eine blockierende Kachel schneidet. Gibt den Trefferparameter t (0..1)
   * oder -1 zurueck. Verhindert Tunneln bei hoher Geschwindigkeit. */
  P.sweepWall = function (map, x0, y0, x1, y1, r, blockFn) {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(len / 0.2));
    const blk = blockFn || (t => KA.tileBlocksShot(t));
    r = r || 0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const px = x0 + dx * t, py = y0 + dy * t;
      const rx0 = Math.floor(px - r), rx1 = Math.floor(px + r), ry0 = Math.floor(py - r), ry1 = Math.floor(py + r);
      for (let ty = ry0; ty <= ry1; ty++) for (let tx = rx0; tx <= rx1; tx++) {
        if (!blk(map.get(tx, ty))) continue;
        if (r > 0) {
          const nx = KA.util.clamp(px, tx, tx + 1), ny = KA.util.clamp(py, ty, ty + 1);
          if ((px - nx) * (px - nx) + (py - ny) * (py - ny) > r * r) continue;
        }
        // Genauer Trefferpunkt: ein Schritt zurueck, dann binaer verfeinern (4 Schritte reichen)
        let lo = (i - 1) / n, hi = t;
        for (let k = 0; k < 4; k++) {
          const mid = (lo + hi) / 2, mx = x0 + dx * mid, my = y0 + dy * mid;
          const hit = blk(map.get(Math.floor(mx), Math.floor(my)));
          if (hit) hi = mid; else lo = mid;
        }
        return hi;
      }
    }
    return -1;
  };

  /* Sichtlinie: true, wenn zwischen den Punkten keine sichttrennende Kachel liegt */
  P.lineClear = function (map, x0, y0, x1, y1) {
    return P.sweepWall(map, x0, y0, x1, y1, 0, t => KA.tileBlocksShot(t)) < 0;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
