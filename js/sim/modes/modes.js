/* Krawall Arena - Modi: Reihenfolge, Registrierung und gemeinsame Helfer (Besitzer: H2).
 * Jeder Modus ist ein Objekt in KA.Modes, siehe docs/ARCHITECTURE.md Abschnitt 7.
 * DOM-frei, laeuft in Node (tools/sim-test.js). */
(function (root) {
  'use strict';
  const KA = root.KA;
  KA.MODE_ORDER = ['gemgrab', 'showdown', 'ball', 'heist', 'knockout'];
  KA.Modes = KA.Modes || {};

  const M = KA.ModeUtil = {
    /* Marker-Koordinaten in Weltmitte umrechnen (ganze Zahlen = linke obere Kachelecke) */
    center(p) {
      return { x: Number.isInteger(p.x) ? p.x + 0.5 : p.x, y: Number.isInteger(p.y) ? p.y + 0.5 : p.y };
    },
    markers(sim, ch) {
      const list = (sim.map.markers && sim.map.markers[ch]) || [];
      return list.map(M.center);
    },
    /* Anzahl lebender Einheiten (team undefined = alle) */
    alive(sim, team) {
      let n = 0;
      for (const u of sim.units) if (u.alive && (team === undefined || u.team === team)) n++;
      return n;
    },
    /* Ansage fuer HUD und Ton: key, text, team (null = neutral), big (grosser Banner) */
    announce(sim, key, text, team, big) {
      sim.emit('announce', { key, text, team: team === undefined ? null : team, big: !!big });
    },
    /* Begehbare Stelle nahe (x,y) - sonst fallback. Verhindert Drops in Mauern. */
    freeNear(sim, x, y, fallback) {
      const t = sim.map.get(Math.floor(x), Math.floor(y));
      return KA.tileBlocksMove(t) ? (fallback || { x, y }) : { x, y };
    },
    /* Respawn-Punkt: Startplatz mit dem groessten Abstand zu lebenden Gegnern (Zufall als Tie-Break) */
    spawnFor(sim, unit, list) {
      const pts = list && list.length ? list : [{ x: unit.x, y: unit.y }];
      let best = null, bestS = -1;
      for (const raw of pts) {
        const p = M.center(raw);
        let dmin = 99;
        for (const e of sim.units) {
          if (!e.alive || e.team === unit.team) continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < dmin) dmin = d;
        }
        const s = Math.min(dmin, 12) + sim.rng.next() * 0.5;
        if (s > bestS) { bestS = s; best = p; }
      }
      return best;
    },

    /* ---------- Gas (Showdown, K.O.-Runde): Sicherheitsrechteck schrumpft, Aussenstehende nehmen Schaden ---------- */
    gasReset(g) { g.t = 0; g.on = false; g.lastEmit = -1; g.x0 = -1; g.y0 = -1; g.x1 = 99; g.y1 = 99; g.acc = {}; g.accT = 0; },
    /* Gas-Mitte: die begehbarste 5x5-Stelle nahe der Kartenmitte (Eisschlucht & Co. haben Wasser im Zentrum) */
    gasCenter(sim) {
      const w = sim.map.w, h = sim.map.h, mx = w / 2, my = h / 2;
      let best = null, bestN = -1, bestD = 1e9;
      for (let ty = 2; ty < h - 2; ty++) for (let tx = 2; tx < w - 2; tx++) {
        let n = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!KA.tileBlocksMove(sim.map.get(tx + dx, ty + dy))) n++;
        const d = Math.hypot(tx + 0.5 - mx, ty + 0.5 - my);
        if (n > bestN || (n === bestN && d < bestD)) { bestN = n; bestD = d; best = { cx: tx + 0.5, cy: ty + 0.5 }; }
      }
      return best || { cx: mx, cy: my };
    },
    gasInside(g, x, y) { return x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1; },
    /* cfg: start (s), shrink (s bis zur Endgroesse), fullW/fullH, endW/endH (Halbkanten), cx/cy, dps0/dps1 (Anteil maxHp/s), text */
    /* Gasschaden wird je Einheit gesammelt und alle 0,5 s angewendet (Schild/Panzerung wirken, keine Schadensflut) */
    gasTick(sim, g, dt, cfg) {
      g.t += dt;
      if (g.t < cfg.start) return;
      if (!g.on) { g.on = true; M.announce(sim, 'gas', cfg.text, null, true); }
      const p = KA.util.clamp((g.t - cfg.start) / cfg.shrink, 0, 1);
      const e = KA.util.smooth(p);
      const hw = KA.util.lerp(cfg.fullW, cfg.endW, e), hh = KA.util.lerp(cfg.fullH, cfg.endH, e);
      g.x0 = cfg.cx - hw; g.x1 = cfg.cx + hw; g.y0 = cfg.cy - hh; g.y1 = cfg.cy + hh;
      if (g.t - g.lastEmit >= 0.25) { g.lastEmit = g.t; sim.emit('gas', { x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1 }); }
      const rate = KA.util.lerp(cfg.dps0, cfg.dps1, p);
      g.acc = g.acc || {}; g.accT = (g.accT || 0) + dt;
      for (const u of sim.units) {
        if (!u.alive || M.gasInside(g, u.x, u.y)) continue;
        g.acc[u.id] = (g.acc[u.id] || 0) + u.maxHp * rate * dt;
      }
      if (g.accT >= 0.5) {
        g.accT = 0;
        for (const id in g.acc) {
          const u = sim.units.find(v => String(v.id) === id);
          if (u && u.alive) sim.damage(u, g.acc[id], null, { type: 'gas' });
        }
        g.acc = {};
      }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
