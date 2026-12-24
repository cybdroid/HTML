/* Krawall Arena - Musik, komplett synthetisch (Besitzer: H4).
 * Jeder Track wird EINMAL per OfflineAudioContext in einen AudioBuffer gerendert (CPU-schonend zur Laufzeit).
 * Schleifen werden nahtlos gefaltet (der Ausklang landet am Anfang). Einmal-Tracks (victory, defeat) laufen aus.
 * KA.Music.NAMES, KA.Music.render(name, Ctor, rate) -> Promise<AudioBuffer>, KA.Music.DEFS (Parameter). */
(function (root) {
  'use strict';
  const KA = root.KA;
  const MU = KA.Music = {};

  const MIDI = m => 440 * Math.pow(2, (m - 69) / 12);

  /* Akkorde als Midi-Toene (Basis = Grundton im Bass) */
  const C_MAJ = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]];   // C G Am F
  const A_MIN = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];   // Am F C G
  const D_MIN = [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 61, 64]];   // Dm Bb C A
  const E_MIN = [[64, 67, 71], [60, 64, 67], [55, 59, 62], [62, 66, 69]];   // Em C G D
  const SCALE_MAJ = [0, 2, 4, 5, 7, 9, 11];
  const SCALE_MIN = [0, 2, 3, 5, 7, 8, 10];

  /* Parameter der Tracks. style steuert Bass, Schlagzeug, Melodiedichte */
  MU.DEFS = {
    menu:     { bpm: 122, bars: 8, loop: true,  chords: C_MAJ, scale: SCALE_MAJ, seed: 7,  bass: 'bounce', drums: 'four',   lead: 0.78, leadOct: 72, leadWave: 'square',   level: 1.0 },
    battle:   { bpm: 150, bars: 8, loop: true,  chords: A_MIN, scale: SCALE_MIN, seed: 21, bass: 'drive',  drums: 'drive',  lead: 0.9,  leadOct: 76, leadWave: 'sawtooth', level: 1.0 },
    battle2:  { bpm: 146, bars: 8, loop: true,  chords: E_MIN, scale: SCALE_MIN, seed: 42, bass: 'drive',  drums: 'drive',  lead: 0.85, leadOct: 76, leadWave: 'square',   level: 1.0 },
    overtime: { bpm: 172, bars: 8, loop: true,  chords: A_MIN, scale: SCALE_MIN, seed: 33, bass: 'drive',  drums: 'fast',   lead: 0.95, leadOct: 76, leadWave: 'sawtooth', level: 1.08 },
    victory:  { bpm: 138, bars: 4, loop: false, chords: C_MAJ, scale: SCALE_MAJ, seed: 5,  bass: 'bounce', drums: 'fan',    lead: 1.0,  leadOct: 72, leadWave: 'square',   level: 1.0 },
    defeat:   { bpm: 80,  bars: 4, loop: false, chords: D_MIN, scale: SCALE_MIN, seed: 9,  bass: 'slow',   drums: 'sparse', lead: 0.55, leadOct: 69, leadWave: 'triangle', level: 0.9 }
  };
  MU.NAMES = Object.keys(MU.DEFS);

  /* Schlagzeug-Muster: Schritte von 0 bis 15 (16tel) */
  const DRUMS = {
    four:   { kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14], open: [6, 14] },
    drive:  { kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
    fast:   { kick: [0, 4, 8, 12, 14], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], roll: true },
    fan:    { kick: [0, 8], snare: [4, 12], hat: [2, 6, 10, 14], open: [] },
    sparse: { kick: [0, 8], snare: [], hat: [] }
  };
  /* Bass-Muster: Halbtonschritte gegen den Grundton, null = Pause */
  const BASS = {
    bounce: [0, null, 0, 12, 0, null, 7, 12],
    drive:  [0, 0, 12, 0, 0, 0, 12, 3, 0, 0, 12, 0, 0, 0, 12, 7],
    slow:   [0, null, null, null, 0, null, null, null]
  };

  /* Seeded Zufall (eigener kleiner Generator, deterministisch je Track) */
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function makeNoise(ctx) {
    const len = Math.floor(ctx.sampleRate * 1.2);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 987654;
    for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x7fffffff) * 2 - 1; }
    return b;
  }

  /* Komponiert den Track als Liste von Ereignissen (Zeit in Sekunden) */
  function compose(name) {
    const d = MU.DEFS[name];
    const R = rng(d.seed);
    const spb = 60 / d.bpm, step = spb / 4, bar = spb * 4;
    const ev = { kick: [], snare: [], hat: [], bass: [], lead: [], chord: [], roll: [] };
    const total = d.bars * bar;
    const dr = DRUMS[d.drums], bp = BASS[d.bass];
    for (let b = 0; b < d.bars; b++) {
      const t0 = b * bar;
      const ch = d.chords[b % d.chords.length];
      const root = ch[0] - 24;                                     // Bass zwei Oktaven tiefer
      // Schlagzeug
      dr.kick.forEach(s => ev.kick.push({ t: t0 + s * step, v: 0.9 }));
      dr.snare.forEach(s => ev.snare.push({ t: t0 + s * step, v: 0.55 }));
      dr.hat.forEach(s => ev.hat.push({ t: t0 + s * step, v: 0.22, open: false }));
      (dr.open || []).forEach(s => ev.hat.push({ t: t0 + s * step, v: 0.2, open: true }));
      if (dr.roll && b === d.bars - 1) for (let s = 8; s < 16; s++) ev.snare.push({ t: t0 + s * step, v: 0.35 + 0.05 * (s - 8) });
      // Bass
      bp.forEach((o, i) => {
        if (o === null) return;
        const sp = d.bass === 'drive' ? step : step * 2;
        ev.bass.push({ t: t0 + i * sp, m: root + o, d: sp * 0.9 });
      });
      // Akkorde: zwei Schlaege pro Takt
      [0, 8].forEach(s => ch.forEach((m, k) => ev.chord.push({ t: t0 + s * step, m, d: bar / 2.2, k })));
      // Melodie: Zufallsspaziergang ueber Akkordtoene und Tonleiter
      let idx = Math.floor(R() * 3);
      for (let s = 0; s < 16; s += 2) {
        if (R() > d.lead) continue;
        const lenSteps = R() < 0.5 ? 2 : 4;
        if (s + lenSteps > 16) continue;
        idx = Math.max(0, Math.min(5, idx + Math.floor(R() * 3) - 1));
        const base = ch[idx % 3] + 12 * Math.floor(idx / 3);
        let m = base;
        while (m < d.leadOct) m += 12;
        while (m >= d.leadOct + 12) m -= 12;
        ev.lead.push({ t: t0 + s * step, m, d: lenSteps * step * 0.92 });
      }
    }
    ev.total = total;
    return ev;
  }

  /* Stimmen: jede Funktion bekommt den Bus (GainNode) */
  function kick(L, bus, t, v) {
    const o = L.ctx.createOscillator(), g = L.ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.32);
  }
  function snare(L, bus, t, v) {
    const s = L.ctx.createBufferSource(); s.buffer = L.noise;
    const f = L.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.9;
    const g = L.ctx.createGain();
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t, 0.1); s.stop(t + 0.2);
    const o = L.ctx.createOscillator(), og = L.ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.1);
    og.gain.setValueAtTime(v * 0.6, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og); og.connect(bus); o.start(t); o.stop(t + 0.12);
  }
  function hat(L, bus, t, v, open) {
    const s = L.ctx.createBufferSource(); s.buffer = L.noise;
    const f = L.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7600;
    const g = L.ctx.createGain(), dur = open ? 0.13 : 0.04;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t, 0.3); s.stop(t + dur + 0.02);
  }
  function bass(L, bus, t, m, dur, v) {
    const o = L.ctx.createOscillator(), f = L.ctx.createBiquadFilter(), g = L.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = MIDI(m);
    f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(230, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.setValueAtTime(v * 0.85, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
    o.connect(f); f.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.06);
  }
  function lead(L, bus, t, m, dur, v, wave) {
    const o = L.ctx.createOscillator(), f = L.ctx.createBiquadFilter(), g = L.ctx.createGain();
    o.type = wave || 'square'; o.frequency.value = MIDI(m);
    f.type = 'lowpass'; f.frequency.value = 3200; f.Q.value = 0.6;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.setValueAtTime(v * 0.8, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);
    o.connect(f); f.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.08);
  }
  function chord(L, bus, t, m, dur, v) {
    const o1 = L.ctx.createOscillator(), o2 = L.ctx.createOscillator(), g = L.ctx.createGain(), f = L.ctx.createBiquadFilter();
    o1.type = 'triangle'; o1.frequency.value = MIDI(m);
    o2.type = 'sine'; o2.frequency.value = MIDI(m) * 1.004;
    f.type = 'lowpass'; f.frequency.value = 2400;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(bus);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  /* Rendert den Track; liefert AudioBuffer (Schleifen gefaltet, Einmal-Tracks mit Ausklang) */
  MU.render = function (name, Ctor, rate) {
    const def = MU.DEFS[name];
    if (!def) return Promise.reject(new Error('Unbekannter Track ' + name));
    const sr = rate || 22050;
    const ev = compose(name);
    const TAIL = 1.4;
    const frames = Math.ceil((ev.total + TAIL) * sr);
    const ctx = new Ctor(2, frames, sr);
    const L = { ctx, noise: makeNoise(ctx) };
    // Mischpult: Busse mit Panorama in den Ausgang
    const master = ctx.createGain(); master.gain.value = 0.9 * def.level;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    const bus = (gain, pan) => {
      const g = ctx.createGain(); g.gain.value = gain;
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (p) { p.pan.value = pan || 0; g.connect(p); p.connect(master); } else g.connect(master);
      return g;
    };
    const B = { kick: bus(0.85, 0), snare: bus(0.42, 0.05), hat: bus(0.16, 0.3), bass: bus(0.3, -0.05), lead: bus(0.2, -0.15), chord: bus(0.12, 0.12) };
    ev.kick.forEach(e => kick(L, B.kick, e.t, e.v));
    ev.snare.forEach(e => snare(L, B.snare, e.t, e.v));
    ev.hat.forEach(e => hat(L, B.hat, e.t, e.v, e.open));
    ev.bass.forEach(e => bass(L, B.bass, e.t, e.m, e.d, 0.55));
    ev.lead.forEach(e => lead(L, B.lead, e.t, e.m, e.d, 0.22, def.leadWave));
    ev.chord.forEach(e => chord(L, B.chord, e.t, e.m, e.d, 0.12 / (1 + 0.15 * e.k)));
    return ctx.startRendering().then(buf => {
      const chans = [buf.getChannelData(0), buf.getChannelData(1)];
      const loopN = Math.floor(ev.total * sr);
      const tailN = Math.min(loopN, Math.floor(TAIL * sr));
      if (def.loop) {
        // Ausklang auf den Anfang falten: Schleife ist nahtlos
        for (const c of chans) for (let i = 0; i < tailN; i++) c[i] += c[i + loopN];
      }
      const keep = def.loop ? loopN : chans[0].length;
      // Spitzenpegel normieren (nichts clippt), dann Ergebnis in eigenen Buffer
      let peak = 0;
      for (const c of chans) for (let i = 0; i < keep; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; }
      const k = peak > 0 ? 0.8 / peak : 1;
      const out = ctx.createBuffer(2, keep, sr);
      for (let ch = 0; ch < 2; ch++) {
        const o = out.getChannelData(ch), src = chans[ch];
        for (let i = 0; i < keep; i++) o[i] = src[i] * k;
      }
      return out;
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
