/* Krawall Arena - Kern: Namespace, Ereignis-Bus, Mathe- und Zufalls-Helfer.
 * Laeuft im Browser UND in Node (tools/sim-test.js) - hier kein DOM-Zugriff. */
(function (root) {
  'use strict';
  const KA = root.KA = root.KA || {};
  KA.version = '1.0.0';
  KA.DT = 1 / 60;                       // fester Simulationsschritt
  KA.modules = KA.modules || {};

  /* ---------- Ereignis-Bus (nur fuer App/UI, NICHT fuer die Simulation) ---------- */
  const listeners = new Map();
  KA.on = function (evt, fn) {
    if (!listeners.has(evt)) listeners.set(evt, new Set());
    listeners.get(evt).add(fn);
    return () => KA.off(evt, fn);
  };
  KA.off = function (evt, fn) { const s = listeners.get(evt); if (s) s.delete(fn); };
  KA.emit = function (evt, data) {
    const s = listeners.get(evt);
    if (!s) return;
    Array.from(s).forEach(fn => {
      try { fn(data); } catch (e) { console.error('[KA] Listener-Fehler bei "' + evt + '"', e); }
    });
  };

  /* ---------- Mathe ---------- */
  const TAU = Math.PI * 2;
  const U = KA.util = {
    TAU,
    clamp: (v, a, b) => v < a ? a : v > b ? b : v,
    lerp: (a, b, t) => a + (b - a) * t,
    invLerp: (a, b, v) => a === b ? 0 : (v - a) / (b - a),
    damp: (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt)),
    smooth: t => t * t * (3 - 2 * t),
    dist: (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay),
    dist2: (ax, ay, bx, by) => { const x = bx - ax, y = by - ay; return x * x + y * y; },
    wrapAngle(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; },
    angleDiff(from, to) { return U.wrapAngle(to - from); },
    lerpAngle(a, b, t) { return a + U.wrapAngle(b - a) * t; },
    dampAngle(a, b, lambda, dt) { return a + U.wrapAngle(b - a) * (1 - Math.exp(-lambda * dt)); },
    /* Abstand Punkt -> Strecke */
    segDist(px, py, ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
    },
    fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); },
    fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
    esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  };

  /* ---------- Deterministischer Zufall (mulberry32) ---------- */
  KA.RNG = class {
    constructor(seed) { this.s = (seed == null ? (Math.random() * 4294967296) : seed) >>> 0; }
    next() {
      let t = this.s = (this.s + 0x6D2B79F5) >>> 0;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }   // inklusive a und b
    chance(p) { return this.next() < p; }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
      return arr;
    }
  };

  /* ---------- Kacheltypen ---------- */
  KA.T = {
    FLOOR: 0,
    WALL: 1,      // Mauer: blockt Bewegung + Projektile, durch bestimmte Supers zerstoerbar
    SOLID: 2,     // unzerstoerbar (Rand)
    BUSH: 3,      // Gebuesch: versteckt Einheiten, zerstoerbar
    WATER: 4,     // blockt Bewegung, NICHT Projektile
    CRATE: 5,     // Kiste/Fass: wie WALL, andere Optik
    GOAL0: 6,     // Tor von Team 0 (Gegner trifft hier rein)
    GOAL1: 7      // Tor von Team 1
  };
  KA.tileBlocksMove = t => t === 1 || t === 2 || t === 4 || t === 5;
  KA.tileBlocksShot = t => t === 1 || t === 2 || t === 5;
  KA.tileBreakable = t => t === 1 || t === 5 || t === 3;

  KA.TEAM_COLORS = ['#2f9bff', '#ff4b4b'];   // 0 = eigenes Team (blau), 1 = Gegner (rot)
})(typeof globalThis !== 'undefined' ? globalThis : window);
