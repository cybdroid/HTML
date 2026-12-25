/* Krawall Arena - Soundeffekte, komplett synthetisch (Besitzer: H4).
 * Jeder Effekt ist ein WebAudio-Rezept. KA.SFX.render(name, OfflineCtor, rate) -> AudioBuffer (einmalig beim Start).
 * Zur Laufzeit wird nur der fertige Buffer abgespielt (geringe CPU). Namen: siehe KA.SFX.NAMES.
 * Angriffsstile: 'shot.<style>' (Abschuss) und 'hit.<style>' (Treffer), Stil = Angriffs-style aus brawlers.js. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const SFX = KA.SFX = {};

  /* ---------- Baustein-Bibliothek fuer ein Rezept ---------- */
  function makeNoise(ctx) {
    const len = Math.floor(ctx.sampleRate * 1.5);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x7fffffff) * 2 - 1; }
    return b;
  }

  /* Ton mit Huellkurve; f1 = Zielfrequenz (Glide), o.lp = Tiefpass, o.sus = Haltepegel */
  function tone(L, type, f0, f1, t, d, v, o) {
    o = o || {};
    const ctx = L.ctx;
    const src = ctx.createOscillator();
    src.type = type;
    src.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 && f1 !== f0) src.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (o.glide || d));
    let node = src;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); f.Q.value = o.q || 0.7;
      if (o.lp1) f.frequency.exponentialRampToValueAtTime(o.lp1, t + d);
      node.connect(f); node = f;
    }
    const g = ctx.createGain();
    const a = o.a || 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a);
    if (o.sus) g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v * o.sus), t + d * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    node.connect(g);
    g.connect(L.out);
    src.start(t);
    src.stop(t + d + 0.05);
  }

  /* Rauschen mit Filter; f1 = Filter-Glide */
  function noise(L, t, d, v, o) {
    o = o || {};
    const ctx = L.ctx;
    const src = ctx.createBufferSource();
    src.buffer = L.noise; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f0 || 1200, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + d);
    f.Q.value = o.q || 0.8;
    const g = ctx.createGain();
    const a = o.a || 0.002;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(f); f.connect(g); g.connect(L.out);
    src.start(t, Math.random() * 0.4);
    src.stop(t + d + 0.05);
  }

  /* Tonfolge (Arpeggio): notes = [[freq, dt], ...] */
  function seq(L, type, notes, t, d, v, o) {
    let tt = t;
    for (const n of notes) { tone(L, type, n[0], n[1] || 0, tt, n[2] || d, v, o); tt += n[3] !== undefined ? n[3] : d * 0.6; }
  }

  /* Treffer-Grundform: kurzer Knall plus Ton */
  function impact(L, t, f, type, v, nv) {
    tone(L, type || 'sine', f, f * 0.55, t, 0.12, v, { a: 0.002 });
    if (nv) noise(L, t, 0.07, nv, { type: 'highpass', f0: 3000, q: 0.5 });
  }

  const MIDI = m => 440 * Math.pow(2, (m - 69) / 12);

  /* ---------- Rezepte: { len (s), peak (Ziel-Spitzenpegel), fn(L) } ---------- */
  const R = {};
  const def = (name, len, peak, fn) => { R[name] = { len, peak, fn }; };

  /* Abschuesse je Angriffsstil */
  def('shot.star', 0.34, 0.55, L => { tone(L, 'triangle', 1400, 760, 0.01, 0.16, 0.5); noise(L, 0.01, 0.06, 0.16, { type: 'highpass', f0: 6000 }); tone(L, 'sine', 2100, 1500, 0.05, 0.12, 0.12); });
  def('shot.starBig', 0.5, 0.6, L => { tone(L, 'triangle', 820, 300, 0.01, 0.3, 0.55, { lp: 3000 }); noise(L, 0.01, 0.22, 0.3, { f0: 3500, f1: 800 }); tone(L, 'sine', 1600, 900, 0.03, 0.2, 0.2); });
  def('shot.nail', 0.18, 0.5, L => { tone(L, 'square', 1250, 420, 0.01, 0.09, 0.28, { lp: 4000 }); noise(L, 0.01, 0.025, 0.25, { type: 'highpass', f0: 5000 }); });
  def('shot.drill', 0.32, 0.5, L => { tone(L, 'sawtooth', 340, 150, 0.01, 0.28, 0.32, { lp: 1800, lp1: 500 }); noise(L, 0.01, 0.26, 0.18, { f0: 4000, f1: 1500, q: 1.2 }); });
  def('shot.punch', 0.28, 0.65, L => { noise(L, 0.005, 0.22, 0.55, { f0: 300, f1: 1600, q: 0.6 }); tone(L, 'sine', 130, 48, 0.005, 0.2, 0.7); });
  def('shot.slam', 0.7, 0.8, L => { tone(L, 'sine', 95, 32, 0.005, 0.55, 0.9); noise(L, 0.005, 0.5, 0.5, { type: 'lowpass', f0: 700, f1: 140 }); });
  def('shot.flask', 0.36, 0.55, L => { tone(L, 'sine', 240, 520, 0.01, 0.2, 0.4); noise(L, 0.01, 0.28, 0.32, { type: 'lowpass', f0: 1400, f1: 500, q: 0.5 }); tone(L, 'triangle', 760, 300, 0.18, 0.12, 0.18); });
  def('shot.flaskBig', 0.6, 0.6, L => { tone(L, 'sine', 170, 420, 0.01, 0.35, 0.5); noise(L, 0.01, 0.5, 0.42, { type: 'lowpass', f0: 1100, f1: 300, q: 0.5 }); tone(L, 'sine', 90, 40, 0.02, 0.4, 0.45); });
  def('shot.note', 0.42, 0.5, L => seq(L, 'triangle', [[MIDI(64), 0, 0.2], [MIDI(67), 0, 0.2, 0.07], [MIDI(71), 0, 0.26, 0.14]], 0.01, 0.2, 0.32, { a: 0.006, sus: 0.6 }));
  def('shot.harvest', 0.55, 0.55, L => { tone(L, 'sine', 220, 660, 0.01, 0.42, 0.4, { a: 0.05 }); tone(L, 'triangle', 330, 990, 0.01, 0.42, 0.2, { a: 0.05 }); noise(L, 0.01, 0.4, 0.12, { f0: 2500, f1: 4000 }); });
  def('shot.ice', 0.3, 0.45, L => { tone(L, 'sine', 1800, 1200, 0.01, 0.2, 0.22); tone(L, 'sine', 2400, 1700, 0.03, 0.22, 0.14); noise(L, 0.01, 0.05, 0.1, { type: 'highpass', f0: 7000 }); });
  def('shot.frost', 0.42, 0.5, L => { noise(L, 0.01, 0.3, 0.3, { type: 'highpass', f0: 2500, f1: 6000, q: 0.4 }); tone(L, 'sine', 1000, 500, 0.01, 0.3, 0.25); });
  def('shot.spark', 0.22, 0.45, L => { tone(L, 'square', 900, 1700, 0.01, 0.12, 0.22, { lp: 5000 }); noise(L, 0.01, 0.06, 0.2, { type: 'highpass', f0: 4000 }); tone(L, 'triangle', 1700, 400, 0.12, 0.1, 0.12); });
  def('shot.turret', 0.36, 0.45, L => { for (let i = 0; i < 3; i++) tone(L, 'square', 600 + i * 40, 420, 0.01 + i * 0.09, 0.07, 0.16, { lp: 2400 }); });
  def('shot.bolt', 0.3, 0.7, L => { noise(L, 0.005, 0.14, 0.6, { type: 'highpass', f0: 2000, f1: 800 }); tone(L, 'sine', 240, 60, 0.005, 0.18, 0.5); });
  def('shot.lightning', 1.1, 0.9, L => { noise(L, 0.01, 0.95, 0.7, { type: 'lowpass', f0: 1100, f1: 90, q: 0.5 }); noise(L, 0.005, 0.06, 0.7, { type: 'highpass', f0: 3000 }); tone(L, 'sine', 120, 40, 0.01, 0.6, 0.5); });
  def('shot.slash', 0.26, 0.5, L => noise(L, 0.01, 0.22, 0.5, { f0: 2200, f1: 500, q: 0.9 }));
  def('shot.smoke', 0.5, 0.4, L => noise(L, 0.02, 0.45, 0.28, { type: 'lowpass', f0: 1400, f1: 400, q: 0.4, a: 0.1 }));
  def('shot.cannon', 0.5, 0.85, L => { tone(L, 'sine', 180, 50, 0.005, 0.32, 0.9); noise(L, 0.005, 0.28, 0.6, { type: 'lowpass', f0: 1800, f1: 400 }); });
  def('shot.hook', 0.34, 0.5, L => { tone(L, 'square', 320, 200, 0.01, 0.16, 0.25, { lp: 2200 }); for (let i = 0; i < 4; i++) noise(L, 0.05 + i * 0.05, 0.03, 0.18, { type: 'highpass', f0: 3500 }); });
  def('shot.shardSmall', 0.16, 0.5, L => { tone(L, 'triangle', 1900, 1100, 0.005, 0.09, 0.3); noise(L, 0.005, 0.04, 0.22, { type: 'highpass', f0: 5000 }); });
  def('shot.default', 0.2, 0.5, L => { tone(L, 'triangle', 700, 300, 0.01, 0.16, 0.4); noise(L, 0.01, 0.03, 0.12, { type: 'highpass', f0: 4000 }); });

  /* Treffer je Angriffsstil: kurzer Einschlag, Tonhoehe und Klangfarbe passend */
  const HIT = {
    star: [1500, 'triangle', 0.25], starBig: [900, 'triangle', 0.4], nail: [1800, 'square', 0.2], drill: [500, 'sawtooth', 0.35],
    punch: [160, 'sine', 0.6], slam: [110, 'sine', 0.7], flask: [420, 'sine', 0.35], flaskBig: [300, 'sine', 0.45],
    note: [660, 'triangle', 0.25], harvest: [520, 'triangle', 0.3], ice: [2000, 'sine', 0.3], frost: [1200, 'sine', 0.3],
    spark: [1300, 'square', 0.25], turret: [700, 'square', 0.25], bolt: [260, 'sine', 0.5], lightning: [180, 'sine', 0.6],
    slash: [700, 'sawtooth', 0.3], smoke: [300, 'sine', 0.2], cannon: [200, 'sine', 0.55], hook: [340, 'square', 0.3], shardSmall: [1900, 'triangle', 0.3], default: [500, 'triangle', 0.3]
  };
  Object.keys(HIT).forEach(k => {
    const h = HIT[k];
    def('hit.' + k, 0.22, 0.5, L => { impact(L, 0.005, h[0], h[1], h[2], 0.25); });
  });

  /* Ereignisse */
  def('explosion', 0.9, 0.9, L => { tone(L, 'sine', 120, 30, 0.005, 0.6, 0.9); noise(L, 0.005, 0.8, 0.8, { type: 'lowpass', f0: 1400, f1: 180, q: 0.5 }); });
  def('jump', 0.3, 0.45, L => { tone(L, 'sine', 300, 760, 0.01, 0.22, 0.35); noise(L, 0.01, 0.12, 0.08, { type: 'highpass', f0: 2000 }); });
  def('land', 0.2, 0.6, L => { tone(L, 'sine', 140, 50, 0.005, 0.16, 0.7); noise(L, 0.005, 0.08, 0.2, { type: 'lowpass', f0: 900, f1: 200 }); });
  def('dash', 0.3, 0.45, L => noise(L, 0.01, 0.26, 0.45, { f0: 400, f1: 2600, q: 1.0 }));
  def('heal', 0.5, 0.45, L => seq(L, 'sine', [[MIDI(72)], [MIDI(76)], [MIDI(79)], [MIDI(84)]], 0.01, 0.18, 0.28, { a: 0.01 }));
  def('death', 0.9, 0.7, L => { tone(L, 'sawtooth', 520, 90, 0.01, 0.7, 0.3, { lp: 2200, lp1: 300 }); noise(L, 0.01, 0.6, 0.3, { type: 'lowpass', f0: 900, f1: 120 }); });
  def('kill', 0.35, 0.5, L => seq(L, 'square', [[MIDI(76)], [MIDI(83)], [MIDI(88)]], 0.01, 0.1, 0.18, { lp: 3500, a: 0.004 }));
  def('respawn', 0.45, 0.5, L => { tone(L, 'triangle', 300, 900, 0.01, 0.35, 0.35, { a: 0.05 }); tone(L, 'sine', 600, 1350, 0.05, 0.3, 0.14, { a: 0.05 }); });
  def('superReady', 0.75, 0.75, L => { seq(L, 'triangle', [[MIDI(72)], [MIDI(76)], [MIDI(79)], [MIDI(84)], [MIDI(91)]], 0.005, 0.12, 0.42, { a: 0.003, sus: 0.7 }); tone(L, 'sine', MIDI(96), MIDI(96) * 1.01, 0.28, 0.35, 0.18); noise(L, 0.2, 0.3, 0.18, { type: 'highpass', f0: 6000 }); });
  def('noAmmo', 0.2, 0.4, L => { tone(L, 'square', 180, 160, 0.01, 0.06, 0.24, { lp: 1200 }); tone(L, 'square', 150, 140, 0.11, 0.06, 0.24, { lp: 1200 }); });
  def('gem', 0.26, 0.5, L => { tone(L, 'triangle', 1200, 1800, 0.01, 0.12, 0.4); tone(L, 'sine', 2400, 2600, 0.06, 0.16, 0.18); });
  def('cube', 0.24, 0.5, L => { tone(L, 'square', 420, 620, 0.01, 0.1, 0.22, { lp: 2500 }); noise(L, 0.01, 0.05, 0.14, { type: 'highpass', f0: 3000 }); });
  def('wallHit', 0.12, 0.4, L => noise(L, 0.005, 0.08, 0.45, { type: 'lowpass', f0: 1200, f1: 300 }));
  def('tileBreak', 0.5, 0.6, L => { noise(L, 0.005, 0.42, 0.55, { f0: 1800, f1: 400, q: 0.7 }); tone(L, 'sine', 160, 60, 0.005, 0.12, 0.35); });
  def('hurt', 0.25, 0.55, L => { tone(L, 'sawtooth', 220, 90, 0.005, 0.2, 0.22, { lp: 1500 }); noise(L, 0.005, 0.08, 0.2, { type: 'lowpass', f0: 1200, f1: 300 }); });
  def('gadget', 0.3, 0.4, L => seq(L, 'triangle', [[MIDI(79)], [MIDI(84)]], 0.01, 0.12, 0.25, { a: 0.004 }));
  def('countdown', 0.16, 0.5, L => tone(L, 'square', 880, 880, 0.005, 0.12, 0.2, { lp: 3000 }));
  def('go', 0.36, 0.55, L => { seq(L, 'square', [[MIDI(72)], [MIDI(79)], [MIDI(84)]], 0.005, 0.16, 0.2, { lp: 4000, a: 0.004, sus: 0.8 }); });
  def('ko', 1.0, 0.7, L => { seq(L, 'square', [[MIDI(67)], [MIDI(64)], [MIDI(60)]], 0.01, 0.22, 0.2, { lp: 3000, a: 0.005 }); tone(L, 'triangle', MIDI(48), MIDI(45), 0.4, 0.5, 0.35); noise(L, 0.4, 0.2, 0.2, { type: 'highpass', f0: 5000 }); });
  def('goal', 0.9, 0.7, L => { tone(L, 'sawtooth', 220, 880, 0.01, 0.55, 0.22, { lp: 3500, a: 0.02 }); seq(L, 'triangle', [[MIDI(72)], [MIDI(76)], [MIDI(79)], [MIDI(84)]], 0.5, 0.2, 0.3, { a: 0.005 }); });
  def('win', 1.6, 0.7, L => seq(L, 'triangle', [[MIDI(60)], [MIDI(64)], [MIDI(67)], [MIDI(72)], [MIDI(76)], [MIDI(79)], [MIDI(84)]], 0.01, 0.4, 0.3, { a: 0.006, sus: 0.7 }));
  def('lose', 1.6, 0.6, L => seq(L, 'triangle', [[MIDI(62)], [MIDI(58)], [MIDI(55)], [MIDI(50)]], 0.01, 0.5, 0.3, { a: 0.02, lp: 1600, sus: 0.6 }));
  def('overtime', 1.2, 0.6, L => { tone(L, 'sawtooth', 180, 1100, 0.01, 1.0, 0.25, { lp: 4000, lp1: 900 }); noise(L, 0.01, 1.0, 0.28, { f0: 800, f1: 5000, q: 0.5 }); });
  def('gas', 0.5, 0.55, L => { tone(L, 'sawtooth', 110, 90, 0.005, 0.4, 0.22, { lp: 800 }); tone(L, 'sawtooth', 112, 88, 0.25, 0.22, 0.2, { lp: 800 }); });
  def('structureSpawn', 0.25, 0.5, L => { tone(L, 'sine', 260, 620, 0.01, 0.14, 0.4); noise(L, 0.01, 0.04, 0.15, { type: 'highpass', f0: 2500 }); });
  def('structureDeath', 0.6, 0.8, L => { noise(L, 0.005, 0.5, 0.7, { type: 'lowpass', f0: 1500, f1: 200 }); tone(L, 'sine', 140, 40, 0.005, 0.35, 0.6); });
  def('ballKick', 0.16, 0.5, L => { tone(L, 'sine', 240, 130, 0.01, 0.12, 0.5, { a: 0.003 }); noise(L, 0.005, 0.03, 0.2, { type: 'highpass', f0: 2500 }); });
  def('ballPick', 0.2, 0.5, L => { tone(L, 'triangle', 880, 1320, 0.01, 0.12, 0.35); tone(L, 'sine', 1760, 1980, 0.04, 0.1, 0.12); });
  def('status.slow', 0.4, 0.4, L => tone(L, 'sine', 620, 260, 0.01, 0.34, 0.25, { a: 0.03 }));
  def('status.stun', 0.4, 0.5, L => { for (let i = 0; i < 4; i++) tone(L, 'triangle', 700 + (i % 2) * 220, 500, 0.01 + i * 0.08, 0.07, 0.2); });
  def('status.freeze', 0.4, 0.45, L => { tone(L, 'sine', 2600, 1800, 0.01, 0.2, 0.25); tone(L, 'sine', 3400, 2600, 0.08, 0.2, 0.15); noise(L, 0.01, 0.15, 0.1, { type: 'highpass', f0: 6000 }); });
  def('status.shield', 0.45, 0.5, L => { noise(L, 0.01, 0.4, 0.3, { f0: 500, f1: 3000, q: 0.6 }); tone(L, 'sine', 300, 700, 0.01, 0.35, 0.2, { a: 0.08 }); });
  def('status.speed', 0.35, 0.45, L => { noise(L, 0.01, 0.3, 0.4, { f0: 900, f1: 4000, q: 0.9 }); tone(L, 'triangle', 500, 1000, 0.01, 0.25, 0.2); });
  def('status.cloak', 0.5, 0.35, L => noise(L, 0.02, 0.45, 0.22, { type: 'lowpass', f0: 1800, f1: 300, q: 0.5, a: 0.12 }));
  def('modeTick', 0.1, 0.35, L => tone(L, 'square', 1500, 1500, 0.005, 0.05, 0.12, { lp: 4000 }));
  def('uiTap', 0.08, 0.4, L => { tone(L, 'sine', 1400, 900, 0.003, 0.05, 0.3); noise(L, 0.003, 0.012, 0.12, { type: 'highpass', f0: 5000 }); });
  def('uiBack', 0.1, 0.4, L => tone(L, 'triangle', 520, 360, 0.003, 0.07, 0.3));
  def('uiBuy', 0.5, 0.5, L => seq(L, 'triangle', [[MIDI(79)], [MIDI(84)], [MIDI(88)]], 0.005, 0.12, 0.28, { a: 0.004, sus: 0.6 }));
  def('uiError', 0.25, 0.4, L => { tone(L, 'square', 170, 150, 0.005, 0.12, 0.2, { lp: 1200 }); tone(L, 'square', 140, 120, 0.14, 0.1, 0.2, { lp: 1200 }); });
  def('boxOpen', 0.8, 0.55, L => { noise(L, 0.01, 0.5, 0.2, { f0: 600, f1: 4000, q: 0.8 }); seq(L, 'triangle', [[MIDI(72)], [MIDI(76)], [MIDI(79)], [MIDI(84)], [MIDI(91)]], 0.35, 0.22, 0.25, { a: 0.005, sus: 0.5 }); });
  def('levelUp', 0.9, 0.55, L => seq(L, 'triangle', [[MIDI(60)], [MIDI(64)], [MIDI(67)], [MIDI(72)], [MIDI(76)]], 0.01, 0.3, 0.3, { a: 0.006, sus: 0.7 }));
  def('reward', 0.55, 0.5, L => seq(L, 'sine', [[MIDI(84)], [MIDI(88)]], 0.01, 0.35, 0.3, { a: 0.005, sus: 0.6 }));
  def('coin', 0.18, 0.45, L => { tone(L, 'triangle', MIDI(88), 0, 0.01, 0.14, 0.3, { a: 0.002 }); tone(L, 'sine', MIDI(95), 0, 0.03, 0.12, 0.18, { a: 0.002 }); });

  SFX.NAMES = Object.keys(R);
  SFX.RECIPE = R;

  /* Rendert einen Effekt in einen AudioBuffer. Ctor = OfflineAudioContext (oder webkit-Variante). */
  SFX.render = function (name, Ctor, rate) {
    const r = R[name] || R['shot.default'];
    const sr = rate || 44100;
    const len = Math.ceil(r.len * sr) + Math.ceil(0.05 * sr);
    const ctx = new Ctor(1, len, sr);
    const L = { ctx, out: ctx.destination, noise: makeNoise(ctx) };
    r.fn(L);
    return ctx.startRendering().then(buf => {
      // Spitzenpegel auf Zielwert bringen (nichts clippt)
      const d = buf.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
      if (peak > 0) { const k = r.peak / peak; for (let i = 0; i < d.length; i++) d[i] *= k; }
      return buf;
    });
  };

  /* Stilname -> Effektname (unbekannte Stile fallen auf den Grundeffekt zurueck) */
  SFX.styleKey = function (prefix, style) {
    const k = prefix + '.' + style;
    if (R[k]) return k;
    return prefix === 'hit' ? 'hit.default' : 'shot.default';
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
