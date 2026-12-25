/* Krawall Arena - Audio-Steuerung (Besitzer: H4).
 * KA.Audio.init()            beim Start: Rendert Effekte und Musik im Hintergrund (ohne AudioContext, ohne Geste)
 * KA.Audio.unlock()          beim ersten Tippen: legt den AudioContext an bzw. setzt ihn fort (darf oft aufgerufen werden)
 * KA.Audio.setVolumes({music, sfx})   Lautstaerken 0..1 (aus KA.Save.data.settings)
 * KA.Audio.playMusic('menu'|'battle'|'overtime'|'victory'|'defeat'|null)   weiche Ueberblendung, Schleifen nahtlos
 * KA.Audio.sfx(name, {vol, pitch, x, y})     einzelner Effekt; x/y in Kacheln -> Lautstaerke und Panorama nach Abstand
 * KA.Audio.handleEvents(events, sim, localUnit)   Simulations-Ereignisse -> Effekte und Musikwechsel bei Matchende
 * KA.Audio.setListener(x, y)  Hoerposition (Kacheln, meist die eigene Figur)
 * KA.Audio.suspend() / resume()  App im Hintergrund / Vordergrund
 * Nichts in dieser Datei darf werfen: ohne WebAudio ist alles still. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const AU = KA.Audio = {};

  const HEAR = 22;                // Hoerreichweite in Kacheln
  const MAX_VOICES = 22;          // gleichzeitig klingende Effekte
  let ctx = null, master = null, comp = null, sfxBus = null, musBus = null;
  let started = false, loaded = {}, sfxBuf = {}, musBuf = {}, want = null, cur = null;
  let volumes = { music: 0.6, sfx: 0.8 };
  let listener = { x: 0, y: 0 };
  let voices = 0;
  const lastPlay = {};
  let localId = null;
  let gasT = -10;

  const nowSec = () => (ctx ? ctx.currentTime : 0);
  const clock = () => (root.performance ? root.performance.now() / 1000 : Date.now() / 1000);
  const OfflineCtor = () => root.OfflineAudioContext || root.webkitOfflineAudioContext;
  const Ctor = () => root.AudioContext || root.webkitAudioContext;
  const yieldNow = () => new Promise(r => setTimeout(r, 0));

  /* Hintergrund-Rendering: erst Musik fuers Menue, dann Effekte, dann die uebrigen Tracks */
  async function loadAll() {
    const OC = OfflineCtor();
    if (!OC || !KA.Music || !KA.SFX) return;
    // Reihenfolge: Menue, Kampf (zwei Stuecke und Overtime) zuerst, danach die Effekte in Haeppchen, zuletzt Sieg und Niederlage
    const jobs = [['m', 'menu'], ['m', 'battle'], ['m', 'battle2'], ['m', 'overtime'], ...KA.SFX.NAMES.map(n => ['s', n]), ['m', 'victory'], ['m', 'defeat']];
    for (const [kind, name] of jobs) {
      try {
        if (kind === 's') {
          sfxBuf[name] = await KA.SFX.render(name, OC, 44100);
        } else {
          musBuf[name] = await KA.Music.render(name, OC, 22050);
          if (want === name) startTrack(name);
        }
      } catch (e) {
        console.error('[KA] Audio-Rendern fehlgeschlagen: ' + name, e);
      }
      await yieldNow();
    }
    loaded.all = true;
  }

  AU.init = function () {
    if (started) return;
    started = true;
    try { loadAll(); } catch (e) { /* still */ }
  };

  /* Erst nach einer Nutzergeste: AudioContext anlegen und fortsetzen */
  AU.unlock = function () {
    try {
      if (!ctx) {
        const AC = Ctor();
        if (!AC) return;
        ctx = new AC({ latencyHint: 'interactive' });
        master = ctx.createGain();
        comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 6;
        comp.attack.value = 0.003; comp.release.value = 0.25;
        sfxBus = ctx.createGain(); musBus = ctx.createGain();
        sfxBus.connect(master); musBus.connect(master);
        master.connect(comp); comp.connect(ctx.destination);
        AU.setVolumes(volumes);
        if (want) startTrack(want);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (e) { ctx = null; }
  };

  AU.setVolumes = function (v) {
    v = v || {};
    if (v.music != null) volumes.music = KA.util.clamp(+v.music || 0, 0, 1);
    if (v.sfx != null) volumes.sfx = KA.util.clamp(+v.sfx || 0, 0, 1);
    if (musBus) musBus.gain.value = volumes.music;
    if (sfxBus) sfxBus.gain.value = volumes.sfx;
  };

  /* ---------- Musik ---------- */
  function fadeOut(c, t) {
    try {
      c.g.gain.cancelScheduledValues(t);
      c.g.gain.setValueAtTime(c.g.gain.value, t);
      c.g.gain.linearRampToValueAtTime(0, t + 0.8);
      c.src.stop(t + 0.9);
    } catch (e) { /* schon gestoppt */ }
  }

  function startTrack(name) {
    if (!ctx) return;
    if (!name) { if (cur) fadeOut(cur, nowSec()); cur = null; return; }
    if (cur && cur.name === name) return;
    const buf = musBuf[name];
    if (!buf) return;                      // wird gestartet, sobald gerendert
    const t = nowSec();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !!(KA.Music.DEFS[name] && KA.Music.DEFS[name].loop);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + 1.0);
    src.connect(g); g.connect(musBus);
    src.start(t);
    const prev = cur;
    cur = { name, src, g };
    if (prev) fadeOut(prev, t);
  }

  AU.playMusic = function (name) {
    // Kampfmusik: zwei Stuecke, pro Aufruf zufaellig gewaehlt
    if (name === 'battle') name = Math.random() < 0.5 ? 'battle' : 'battle2';
    want = name || null;
    if (!ctx) return;
    // Gewuenschter Track noch nicht gerendert: vorheriges Stueck ausblenden (ein Match darf nie mit Menuemusik laufen)
    if (want && !musBuf[want]) { if (cur) { fadeOut(cur, nowSec()); cur = null; } return; }
    startTrack(want);
  };

  /* ---------- Effekte ---------- */
  AU.sfx = function (name, opts) {
    try {
      if (!ctx || !sfxBuf[name]) return;
      opts = opts || {};
      let g = opts.vol == null ? 1 : opts.vol, pan = 0;
      if (opts.x != null && opts.y != null) {
        const dx = opts.x - listener.x, dy = opts.y - listener.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > HEAR) return;
        g *= Math.pow(1 - d / HEAR, 1.5);
        pan = KA.util.clamp(dx / 9, -1, 1);
      }
      if (g < 0.02 || voices >= MAX_VOICES) return;
      const t = clock();
      const gap = opts.gap || 0.03;
      if (lastPlay[name] !== undefined && t - lastPlay[name] < gap) return;   // Dauerfeuer ausduennen
      lastPlay[name] = t;
      const src = ctx.createBufferSource();
      src.buffer = sfxBuf[name];
      src.playbackRate.value = (opts.pitch || 1) * (0.97 + Math.random() * 0.06);
      const gain = ctx.createGain();
      gain.gain.value = g;
      src.connect(gain);
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        gain.connect(p); p.connect(sfxBus);
      } else {
        gain.connect(sfxBus);
      }
      voices++;
      src.onended = () => { voices = Math.max(0, voices - 1); };
      src.start();
    } catch (e) { /* nie werfen */ }
  };

  AU.setListener = function (x, y) { listener.x = x || 0; listener.y = y || 0; };

  AU.suspend = function () {
    try { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); } catch (e) { /* egal */ }
  };
  AU.resume = function () {
    try { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch (e) { /* egal */ }
  };

  /* ---------- Simulations-Ereignisse -> Effekte ---------- */
  function unitOf(sim, id) { try { return sim && sim.unitById ? sim.unitById(id) : null; } catch (e) { return null; } }
  /* Ist die Einheit fuer den eigenen Kaempfer sichtbar? Eigene Team immer; Gegner nur ausserhalb von Gebuesch */
  function seen(sim, lu, u) {
    if (!lu || !u || u.team === lu.team) return true;
    try { return sim && sim.canSee ? !!sim.canSee(lu.team, u) : true; } catch (e) { return true; }
  }

  AU.handleEvents = function (events, sim, localUnit) {
    if (!events || !events.length) return;
    if (localUnit) localId = localUnit.id;
    const lid = localId, lteam = localUnit ? localUnit.team : 0;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      try {
        switch (e.type) {
          case 'countdown':
            AU.sfx(e.n === 0 ? 'go' : 'countdown', { vol: 0.9, pitch: 1 + (3 - (e.n || 0)) * 0.08 });
            break;
          case 'shot': {
            const mine = e.unitId === lid;
            AU.sfx(KA.SFX.styleKey('shot', e.style), { x: e.x, y: e.y, vol: mine ? 0.95 : 0.7, gap: 0.035 });
            break;
          }
          case 'hit':
            AU.sfx(KA.SFX.styleKey('hit', e.style), { x: e.x, y: e.y, vol: e.targetId === lid ? 0.9 : 0.6, gap: 0.05 });
            break;
          case 'damage':
            if (e.targetId === lid) AU.sfx('hurt', { vol: Math.min(1, 0.55 + (e.amount || 0) / 2500) });
            break;
          case 'heal': {
            const tu = unitOf(sim, e.targetId);
            if (tu && !seen(sim, localUnit, tu)) break;
            if (e.targetId === lid) AU.sfx('heal', { vol: 0.7 });
            else AU.sfx('heal', { x: e.x, y: e.y, vol: 0.45 });
            break;
          }
          case 'explosion':
            AU.sfx('explosion', { x: e.x, y: e.y, vol: 0.9 });
            break;
          case 'leap':
            AU.sfx('jump', { x: e.x, y: e.y, vol: 0.8 });
            break;
          case 'land':
            AU.sfx('land', { x: e.x, y: e.y, vol: 0.9 });
            break;
          case 'dash': {
            const du = unitOf(sim, e.unitId);
            if (du && !seen(sim, localUnit, du)) break;
            AU.sfx('dash', { x: e.x1, y: e.y1, vol: 0.7 });
            break;
          }
          case 'gadget':
            AU.sfx('gadget', { x: e.x, y: e.y, vol: e.unitId === lid ? 0.8 : 0.5 });
            break;
          case 'tileBreak':
            AU.sfx('tileBreak', { x: e.tx + 0.5, y: e.ty + 0.5, vol: 0.8, gap: 0.08 });
            break;
          case 'projEnd':
            if (e.reason === 'wall') AU.sfx('wallHit', { x: e.x, y: e.y, vol: 0.5, gap: 0.06 });
            break;
          case 'death':
            if (e.killerId === lid && e.unitId !== lid) AU.sfx('kill', { vol: 0.9 });
            AU.sfx('death', { x: e.x, y: e.y, vol: e.unitId === lid ? 1 : 0.7 });
            break;
          case 'respawn':
            if (e.unitId === lid) AU.sfx('respawn', { vol: 0.9 });
            break;
          case 'superReady':
            if (e.unitId === lid) AU.sfx('superReady', { vol: 0.9 });
            break;
          case 'noAmmo':
            if (e.unitId === lid) AU.sfx('noAmmo', { vol: 0.7, gap: 0.3 });
            break;
          case 'pickup': {
            const k = e.kind === 'cube' ? 'cube' : 'gem';
            if (e.unitId === lid) AU.sfx(k, { vol: 0.9 });
            else AU.sfx(k, { x: e.x, y: e.y, vol: 0.4 });
            break;
          }
          case 'structureSpawn':
            AU.sfx('structureSpawn', { x: e.x, y: e.y, vol: 0.7 });
            break;
          case 'structureDeath':
            AU.sfx('structureDeath', { x: e.x, y: e.y, vol: 0.9 });
            break;
          case 'status': {
            const u = unitOf(sim, e.unitId);
            const st = 'status.' + e.status;
            if (u && !seen(sim, localUnit, u)) break;
            if (KA.SFX.RECIPE[st]) AU.sfx(st, { x: u ? u.x : undefined, y: u ? u.y : undefined, vol: e.unitId === lid ? 0.9 : 0.6 });
            break;
          }
          case 'lightning':
            AU.sfx('shot.lightning', { x: e.x, y: e.y, vol: 0.9 });
            break;
          case 'goal':
            AU.sfx('goal', { vol: 1 });
            break;
          case 'ballKick':
            AU.sfx('ballKick', { x: e.x, y: e.y, vol: 0.8 });
            break;
          case 'ballPick':
            AU.sfx('ballPick', { x: e.x, y: e.y, vol: 0.8 });
            break;
          case 'announce':
            if (e.key === 'ko') AU.sfx('ko', { vol: 1 });
            else if (e.key === 'overtime') { AU.sfx('overtime', { vol: 0.9 }); AU.playMusic('overtime'); }
            break;
          case 'modeCountdown':
            AU.sfx('modeTick', { vol: 0.6, gap: 0.2 });
            break;
          case 'gas':
            if ((e.t || 0) - gasT > 4) { gasT = e.t || 0; AU.sfx('gas', { vol: 0.6 }); }
            break;
          case 'matchEnd': {
            const r = e.result || {};
            const won = r.winnerTeam === lteam;
            const draw = r.winnerTeam === -1 || r.winnerTeam == null;
            if (draw) { AU.sfx('uiBack', { vol: 0.6 }); AU.playMusic(null); }
            else if (won) { AU.sfx('win', { vol: 1 }); AU.playMusic('victory'); }
            else { AU.sfx('lose', { vol: 0.9 }); AU.playMusic('defeat'); }
            break;
          }
          default: break;
        }
      } catch (err) { /* ein kaputtes Ereignis darf das Spiel nicht stoppen */ }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
