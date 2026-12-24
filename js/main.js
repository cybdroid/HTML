/* Krawall Arena - App-Ablauf und Hauptschleife (Besitzer: Manager).
 * Zustaende: boot -> menu -> match -> result -> menu
 * Alle anderen Module werden NUR ueber die in docs/ARCHITECTURE.md beschriebenen Schnittstellen angesprochen. */
(function () {
  'use strict';
  const KA = window.KA;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);

  const App = KA.App = {
    state: 'boot',
    paused: false,
    sim: null, bots: null, match: null, localId: null, result: null,
    speed: 1,                       // nur fuer Tests (?speed=4)
    fps: 60,
    errors: [],
    boot, startMatch, quitMatch, finishMatch, toMenu, setPaused
  };

  window.addEventListener('error', e => { App.errors.push(String(e.message) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
  window.addEventListener('unhandledrejection', e => { App.errors.push('Promise: ' + (e.reason && e.reason.stack || e.reason)); });

  /* ---------- Start ---------- */
  const tick = () => new Promise(r => setTimeout(r, 0));
  function progress(p, text) { $('boot-fill').style.width = Math.round(p * 100) + '%'; if (text) $('boot-text').textContent = text; }

  async function boot() {
    try {
      KA.viewport.refresh();
      if (document.fonts && document.fonts.load) {
        await Promise.race([Promise.all([document.fonts.load('20px "KA Display"'), document.fonts.load('900 20px "KA Text"')]), new Promise(r => setTimeout(r, 1500))]).catch(() => {});
      }
      progress(0.08, 'Spielstand wird geladen ...'); await tick();
      KA.Save.load();
      progress(0.18, 'Arena wird aufgebaut ...'); await tick();
      KA.Gfx.init($('gl'));
      KA.Gfx.setQuality(KA.Save.data.settings.quality);
      await KA.Textures.generate(p => progress(0.18 + p * 0.3));
      progress(0.5, 'Figuren wärmen sich auf ...'); await tick();
      KA.Renderer.init();
      KA.MenuScene.init();
      await KA.Portraits.generate(p => progress(0.5 + p * 0.35));
      progress(0.88, 'Fast fertig ...'); await tick();
      KA.Audio.init();
      KA.Audio.setVolumes(KA.Save.data.settings);
      KA.Input.init($('controls'));
      KA.HUD.init($('hud'), $('overlay'));
      KA.UI.init($('ui'), $('modal'));
      KA.viewport.onResize(resize);
      $('gl').addEventListener('webglcontextlost', () => { if (App.state === 'match' && !App.sim.result) KA.HUD.openPause(); });
      resize();
      progress(1, 'Los geht\'s!');
      requestAnimationFrame(frame);
      toMenu();
      $('boot').classList.add('done');
      setTimeout(() => { $('boot').style.display = 'none'; }, 600);
      tryFullscreenOnce();
      if (params.has('auto')) autoStart();
      window.__KA_READY = true;
    } catch (e) {
      console.error(e);
      App.errors.push('Boot: ' + (e && e.stack || e));
      $('boot-text').textContent = 'Fehler beim Start: ' + (e && e.message || e);
    }
  }

  /* ?auto=gemgrab&brawler=vega&map=ID&bot=1&speed=2 startet direkt ein Match (Tests) */
  function autoStart() {
    App.speed = parseFloat(params.get('speed')) || 1;
    startMatch({
      mode: params.get('auto') || 'gemgrab',
      mapId: params.get('map') || null,
      brawlerId: params.get('brawler') || KA.Save.data.selected,
      autoPlay: params.get('bot') === '1'
    });
  }

  function resize() { KA.Gfx.resize(KA.viewport.w, KA.viewport.h); if (KA.HUD.resize) KA.HUD.resize(); }

  /* Vollbild + Querformat beim ersten Tippen (im WebView meist wirkungslos, darf nie werfen) */
  function tryFullscreenOnce() {
    const go = () => {
      window.removeEventListener('pointerup', go);
      KA.Audio.unlock();
      if (!KA.Save.data.settings.fullscreen || !matchMedia('(pointer: coarse)').matches) return;
      try {
        const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {});
      } catch (e) { /* egal */ }
    };
    window.addEventListener('pointerup', go);
  }

  /* ---------- Match ---------- */
  function startMatch(cfg) {
    const save = KA.Save.data;
    const mode = KA.Modes[cfg.mode] || KA.Modes.gemgrab;
    const brawlerId = cfg.brawlerId || save.selected;
    const setup = KA.Matchmaking.build({
      mode: mode.id, mapId: cfg.mapId || null, brawlerId,
      level: (save.brawlers[brawlerId] || {}).level || 1,
      skinId: (save.brawlers[brawlerId] || {}).skin || 'default',
      trophies: (save.brawlers[brawlerId] || {}).trophies || 0,
      playerName: save.name, difficulty: cfg.difficulty
    });
    const sim = KA.Sim.create(setup);
    const local = sim.units.find(u => u.isLocal);
    if (cfg.autoPlay) local.isBot = true;
    App.sim = sim; App.localId = local.id; App.match = Object.assign({ autoPlay: false }, cfg, { mode: mode.id, mapId: setup.mapId, brawlerId });
    App.bots = KA.BotManager.create(sim);
    App.result = null; App.paused = false; App.endT = 0; App.outT = 0; App.acc = 0;
    KA.UI.hideAll();
    KA.MenuScene.hide();
    KA.Renderer.startMatch(sim, App.localId);
    KA.HUD.start(sim, App.localId, App.match);
    KA.Input.enable(sim, App.localId);
    KA.Audio.playMusic('battle');
    App.state = 'match';
    KA.emit('match:start', App.match);
  }

  function stopMatch() {
    KA.Input.disable();
    KA.HUD.stop();
    KA.Renderer.endMatch();
    App.sim = null; App.bots = null; App.paused = false;
  }

  /* Spieler gibt auf: zaehlt als Niederlage */
  function quitMatch() {
    if (App.state !== 'match') return;
    App.paused = false;
    const r = App.sim.result || App.sim.forfeit(App.localId);
    // Ereignisse vom Aufgeben noch abholen, sonst laeuft die Kampfmusik im Ergebnis weiter
    KA.Audio.handleEvents(App.sim.drainEvents(), App.sim, App.sim.unitById(App.localId));
    finishMatch(r);
  }

  function finishMatch(result) {
    if (App.state !== 'match') return;
    const summary = KA.Progress.applyMatchResult({ match: App.match, result, localId: App.localId });
    stopMatch();
    App.state = 'result';
    App.result = summary;
    KA.UI.showResult(summary);
    KA.emit('match:end', summary);
  }

  function toMenu() {
    App.state = 'menu';
    KA.Audio.playMusic('menu');
    KA.MenuScene.show({ brawlerId: KA.Save.data.selected, skinId: KA.Save.data.brawlers[KA.Save.data.selected].skin });
    KA.UI.show('lobby');
  }

  function setPaused(p) {
    if (App.state !== 'match') return;
    App.paused = !!p;
    if (p) KA.Input.reset();
    KA.emit('match:paused', App.paused);
  }

  /* ---------- Hauptschleife ---------- */
  let last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (ts - last) / 1000)); last = ts;
    if (dt > 0) App.fps = KA.util.lerp(App.fps, 1 / dt, 0.05);
    try {
      if (App.state === 'match') stepMatch(dt);
      else KA.MenuScene.render(dt);
    } catch (e) {
      const key = String(e && e.stack || e);
      if (App.errors.length < 40 && !App.errors.includes(key)) { App.errors.push(key); console.error(e); }
    }
  }

  function stepMatch(dt) {
    const sim = App.sim, DT = KA.DT, local = sim.unitById(App.localId);
    let aim = null;
    if (!App.paused) {
      const inp = KA.Input.poll(dt);
      if (!App.match.autoPlay) {
        sim.setMove(App.localId, inp.mx, inp.my);
        for (const a of inp.actions) {
          if (a.type === 'attack') sim.fireAttack(App.localId, a.aim);
          else if (a.type === 'super') sim.fireSuper(App.localId, a.aim);
          else if (a.type === 'gadget') sim.useGadget(App.localId);
        }
        aim = inp.aim;
      }
      App.acc += dt * App.speed;
      let n = 0; const max = Math.ceil(6 * App.speed);
      while (App.acc >= DT && n < max) { App.bots.tick(DT); sim.tick(DT); App.acc -= DT; n++; }
      if (n >= max) App.acc = 0;
    }
    const events = sim.drainEvents();
    if (events.length) {
      KA.Renderer.handleEvents(events);
      KA.HUD.handleEvents(events);
      KA.Audio.handleEvents(events, sim, local);
      haptics(events, local);
    }
    KA.Audio.setListener(local.x, local.y);
    const alpha = App.paused ? 1 : KA.util.clamp(App.acc / DT, 0, 1);
    KA.Renderer.render(alpha, App.paused ? 0 : dt * App.speed, aim);
    KA.HUD.update(alpha, App.paused ? 0 : dt);
    // Showdown: nach dem Ausscheiden kurz zusehen, dann direkt zum Ergebnis (Platz steht schon fest)
    if (!sim.result && !App.paused && sim.mode.id === 'showdown' && !local.alive) {
      App.outT += dt;
      if (App.outT > 2.5) {
        const leader = sim.units.find(u => u.alive);
        sim.end({ winnerTeam: leader ? leader.team : -1, reason: 'out' });
      }
    }
    if (sim.result && !App.paused) {
      App.endT += dt;
      if (App.endT > 3.2) finishMatch(sim.result);   // Sieges-/Niederlagen-Jubel ausspielen lassen
    }
  }

  /* Vibration bei eigenem Abschuss und schweren Treffern */
  function haptics(events, local) {
    if (!KA.Input.vibrate || App.match.autoPlay) return;
    for (const e of events) {
      if (e.type === 'death' && e.killerId === local.id && e.unitId !== local.id) KA.Input.vibrate(45);
      else if (e.type === 'death' && e.unitId === local.id) KA.Input.vibrate(120);
      else if (e.type === 'damage' && e.targetId === local.id && e.amount > local.maxHp * 0.15) KA.Input.vibrate(25);
    }
  }

  /* App im Hintergrund: Ton aus, Match pausieren */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { KA.Audio.suspend(); if (App.state === 'match' && !App.sim.result) KA.HUD.openPause(); }
    else KA.Audio.resume();
  });
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('gesturestart', e => e.preventDefault());

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
