/* Krawall Arena - Match-Renderer (Besitzer: H3). Vertrag siehe docs/ARCHITECTURE.md Abschnitt 8.
 * Kamera schraeg von oben (Neigung 58 Grad, Sichtbreite ca. 20 Kacheln), folgt dem Spieler mit Vorlauf,
 * Kartenrand-Klemme, Kamerawackeln, Einfahrt und Siegeszoom. Einheiten ueber KA.Characters (H4),
 * Ringe und Schatten als Decals, Zielvorschau, Zonen, Gaswand, Geschosse, Effekte aus den Ereignissen. */
(function () {
  'use strict';
  const KA = window.KA;
  const THREE = window.THREE;
  const TAU = Math.PI * 2;
  const lerp = KA.util.lerp, clamp = KA.util.clamp, smooth = KA.util.smooth;
  const CAM = { fov: 26, pitch: 54 * Math.PI / 180, viewW: 20.5 };   // Neigung der Kamera (Test: 54 Grad)
  const RING = { own: '#4be36a', team: '#2f9bff', enemy: '#ff4b4b' };
  /* Ueberstand der Kamera ueber den Kartenrand in Kacheln (Messung siehe Bericht) */
  const CAM_OVER = { side: 5.3, bottom: 4, top: 2.5 };

  const state = {
    ready: false, scene: null, camera: null, sun: null, hemi: null,
    sim: null, localId: null, localTeam: 0, world: null, units: [], unitMap: new Map(),
    cam: { x: 0, y: 0, d: 20, look: new THREE.Vector3() }, camTarget: { x: 0, y: 0 },
    introT: 0, victoryT: 0, shakeAmp: 0, time: 0, lastRev: -1,
    gasRect: null, lightingTheme: '',
    unitOf: null, aim: null,
    tmpV: new THREE.Vector3(), tmpV2: new THREE.Vector3(), proj: new THREE.Vector3(),
    hidden: new Set(), zoneList: [], tilt: 12 * Math.PI / 180, gasA: 0
  };

  /* Startsperre (Anstoss, neue Runde) ist keine Betaeubung: keine Sterne ueber den Koepfen */
  function startLock(sim) { const st = sim.modeState; return !!st && (st.resetT > 0 || st.phase === 'intro'); }

  /* Liegt die Figur im Blickfeld? (Ausserhalb: visible=false, spart Draw Calls) */
  function inView(x, y, z) {
    const v = state.tmpV2.set(x, z + 0.6, y).project(state.camera);
    return v.z < 1 && v.x > -1.3 && v.x < 1.3 && v.y > -1.4 && v.y < 1.4;
  }

  /* Figur aus KA.Characters oder schlichte Platzhalter-Figur */
  const sharedCap = { geo: null, head: null };
  function fallbackFigure(unit) {
    if (!sharedCap.geo) {
      sharedCap.geo = new THREE.CapsuleGeometry(0.34, 0.36, 4, 8);
      sharedCap.head = new THREE.SphereGeometry(0.22, 10, 8);
    }
    const def = KA.BRAWLERS[unit.brawlerId] || {};
    const bodyMat = new THREE.MeshToonMaterial({ color: def.color || '#8a8a8a', gradientMap: KA.Gfx.toonGradient, transparent: true });
    const headMat = new THREE.MeshToonMaterial({ color: def.color2 || '#ffffff', gradientMap: KA.Gfx.toonGradient, transparent: true });
    const group = new THREE.Group();
    const body = new THREE.Mesh(sharedCap.geo, bodyMat);
    body.position.y = 0.52;
    const head = new THREE.Mesh(sharedCap.head, headMat);
    head.position.set(0, 1.0, 0.04);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 6), headMat);
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.7, 0.42);
    group.add(body, head, nose);
    KA.Gfx.outline(group, 0.035);
    let t = Math.random() * 10, flashT = 0, squash = 0;
    return {
      object3D: group, height: 1.2, fallback: true,
      update(dt, o) {
        t += dt;
        group.rotation.y = Math.PI / 2 - (o.facing || 0);
        body.position.y = 0.52 + (o.moving ? Math.abs(Math.sin(t * 13)) * 0.07 : Math.sin(t * 2) * 0.02);
        const sq = 1 + squash * 0.18;
        body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        squash = Math.max(0, squash - dt * 4);
        if (flashT > 0) { flashT -= dt; if (flashT <= 0) bodyMat.emissive.set(0x000000); }
        if (o.dead) group.rotation.x = Math.min(1.4, (group.rotation.x || 0) + dt * 5);
        else group.rotation.x = 0;
      },
      play(name) { if (name === 'attack' || name === 'super' || name === 'gadget') squash = 1; },
      setOpacity(op) { bodyMat.opacity = op; headMat.opacity = op; },
      flash(color, sec) { bodyMat.emissive.set(color); flashT = sec || 0.1; },
      dispose() { bodyMat.dispose(); headMat.dispose(); }
    };
  }

  function makeFigure(unit) {
    if (KA.Characters && KA.Characters.create) {
      try {
        const f = KA.Characters.create(unit.brawlerId, unit.skinId, { outline: true, lod: 'match' });
        if (f && f.object3D) return f;
      } catch (e) { console.error('[KA] Figur fehlgeschlagen, nehme Platzhalter', e); }
    }
    return fallbackFigure(unit);
  }

  /* ---------- Init ---------- */
  function init() {
    if (state.ready) return;
    const scene = new THREE.Scene();
    state.scene = scene;
    scene.fog = new THREE.Fog(0xf0c27a, 46, 130);
    const cam = new THREE.PerspectiveCamera(CAM.fov, 2.2, 0.5, 260);
    state.camera = cam;

    const hemi = new THREE.HemisphereLight(0xfff3d6, 0x6a4a9a, 1.9);
    scene.add(hemi);
    state.hemi = hemi;
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(-6, 14, 9);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = false;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.025;
    scene.add(sun, sun.target);
    state.sun = sun;

    KA.VFX.init(scene);
    KA.Projectiles.init(scene);
    state.camera.add(KA.VFX.overlay);
    scene.add(state.camera);
    state.unitOf = id => (state.sim ? state.sim.unitById(id) : null);
    KA.Gfx.onRestored(() => { if (state.sim) rebuildMatch(); });
    state.ready = true;
  }

  /* Kamera-Abstand: so, dass ca. CAM.viewW Kacheln in der Breite sichtbar sind */
  function camDistance() {
    const aspect = Math.max(1.2, KA.Gfx.w / Math.max(1, KA.Gfx.h));
    const tanV = Math.tan(CAM.fov * Math.PI / 360);
    return (CAM.viewW / 2) / (tanV * aspect);
  }

  /* Themen-Stimmung: Nebel- und Himmelsfarbe sowie Licht */
  const MOOD = {
    desert: { fog: 0xf0c27a, hemi: 0xfff1cf, ground: 0x8a5a2a, sun: 0xffe7b8 },
    forest: { fog: 0x9fdcae, hemi: 0xf1ffe0, ground: 0x3b6a4a, sun: 0xfff6dc },
    ice:    { fog: 0xc6ecfb, hemi: 0xeaf8ff, ground: 0x6e90c0, sun: 0xffffff },
    city:   { fog: 0x7d7aa6, hemi: 0xe6e0ff, ground: 0x3c3a5c, sun: 0xffeedd }
  };
  function applyMood(theme) {
    const m = MOOD[theme] || MOOD.desert;
    state.scene.fog.color.set(m.fog);
    if (KA.Gfx.renderer) KA.Gfx.renderer.setClearColor(m.fog, 1);
    state.hemi.color.set(m.hemi);
    state.hemi.groundColor.set(m.ground);
    state.sun.color.set(m.sun);
  }

  /* ---------- Match ---------- */
  function startMatch(sim, localId) {
    init();
    state.sim = sim;
    state.localId = localId;
    const local = sim.unitById(localId);
    state.localTeam = local ? local.team : 0;
    state.introT = 0; state.victoryT = 0; state.shakeAmp = 0; state.time = 0;
    state.gasRect = null;
    state.lastRev = -1;
    KA.VFX.clear();
    KA.Projectiles.clear();
    state.unitMap.clear();
    state.world = KA.World.build(sim, state.localTeam);
    state.scene.add(state.world.group);
    applyMood(sim.map.theme);
    state.units = [];
    sim.units.forEach(u => {
      const fig = makeFigure(u);
      const obj = fig.object3D;
      /* Figur haengt in einer Gruppe am Fuss: Kopf kippt zur Kamera, Fuesse bleiben am Boden */
      const pivot = new THREE.Group();
      pivot.add(obj);
      pivot.rotation.x = state.tilt;
      state.scene.add(pivot);
      const rec = { unit: u, fig, pivot, seen: true, alive: u.alive, deathT: 0, fxDeath: false, pos: { x: u.x, y: u.y, z: 0 }, op: 1, spawnT: 0, slowT: 0, stepT: 0 };
      state.units.push(rec);
      state.unitMap.set(u.id, rec);
    });
    /* Figuren vorbauen, damit es im Match keinen Ruckler gibt */
    if (KA.Characters && KA.Characters.warm) {
      sim.units.forEach(u => { try { KA.Characters.warm(u.brawlerId, u.skinId, 'match'); } catch (e) { console.error(e); } });
    }
    /* Kamera sofort auf den Spieler setzen */
    const lr = state.unitMap.get(localId);
    if (lr) { state.cam.x = local.x; state.cam.y = local.y; state.camTarget.x = local.x; state.camTarget.y = local.y; }
    state.cam.d = camDistance() * 1.25;
  }

  /* Matchbezogene Objekte freigeben; Ersteller bleiben (Pools, Projektionspuffer) */
  function endMatch() {
    if (!state.sim) return;
    state.units.forEach(rec => {
      state.scene.remove(rec.pivot);
      rec.fig.dispose();
    });
    state.units = [];
    state.unitMap.clear();
    if (state.world) { state.scene.remove(state.world.group); state.world.dispose(); state.world = null; }
    KA.VFX.clear();
    KA.Projectiles.clear();
    KA.VFX.decalBegin(); KA.VFX.decalEnd();
    state.sim = null;
    state.gasRect = null;
  }

  function rebuildMatch() {
    const sim = state.sim;
    endMatch();
    startMatch(sim, state.localId);
  }

  /* ---------- Einheiten und Figuren ---------- */
  function killFx(rec, x, y, z) {
    const brawler = KA.BRAWLERS[rec.unit.brawlerId];
    rec.fxDeath = true;
    rec.deathT = 0.9;
    rec.fig.play && rec.fig.play('death');
    KA.VFX.P.puff(x, y, z, '#d7d0ff', 0.9);
    KA.VFX.P.stars(x, y, z + 0.6, 6, '#ffe14a');
    KA.VFX.P.explode(x, y, z, 0.8, brawler ? brawler.color : '#c04bff');
  }
  function spawnFx(rec, x, y, z) {
    rec.fxDeath = false;
    rec.deathT = 0;
    rec.spawnT = 0.7;
    rec.fig.play && rec.fig.play('spawn');
    KA.VFX.column(x, y, rec.unit.team === state.localTeam ? '#9fe9ff' : '#ffb0b0', 1.0, 0.5, 6);
    KA.VFX.P.ring(x, y, 1.6, '#ffffff', 0.4);
  }

  function ringColor(rec) {
    const u = rec.unit;
    if (u.isLocal) return RING.own;
    return u.team === state.localTeam ? RING.team : RING.enemy;
  }

  /* Einheit pro Frame: Position, Sichtbarkeit, Transparenz, Figur */
  function updateUnit(rec, dt, alpha, time, sim, aimOn) {
    const u = rec.unit;
    const near = Math.hypot(u.x - u.px, u.y - u.py) < 3;
    const x = near ? lerp(u.px, u.x, alpha) : u.x, y = near ? lerp(u.py, u.y, alpha) : u.y;
    const z = u.z || 0;
    rec.pos.x = x; rec.pos.y = y; rec.pos.z = z;
    /* Tod und Wiederkehr aus dem Zustand ableiten (Ereignisse ergaenzen nur den Ort) */
    /* Versteckte Gegner: keine Todes- und Wiederkehr-Effekte (sie wuerden den Ort verraten) */
    if (!u.alive && rec.alive) { if (!rec.fxDeath && rec.seen) killFx(rec, x, y, z); rec.alive = false; }
    else if (u.alive && !rec.alive) { rec.alive = true; if (rec.seen || u.team === state.localTeam || u.isLocal) spawnFx(rec, x, y, z); }
    if (rec.deathT > 0) rec.deathT = Math.max(0, rec.deathT - dt);
    if (rec.spawnT > 0) rec.spawnT = Math.max(0, rec.spawnT - dt);

    const own = u.team === state.localTeam;
    const seen = u.isLocal || own || (sim.canSee ? sim.canSee(state.localTeam, u) : true);
    /* Gefallen liegt die Figur, bis 'spawn' kommt (eigene Figur bleibt sichtbar, Gegner nur kurz) */
    let visible = u.alive ? seen : (u.isLocal || own || rec.deathT > 0);
    rec.seen = u.alive ? seen : (u.isLocal || own);

    /* Transparenz: Gebuesch und Tarnung, Unverwundbarkeit blinkt */
    let op = 1;
    if (u.inBush && (u.isLocal || own)) op = 0.5;
    if (u.cloakT > 0 && own) op = Math.min(op, 0.45);
    if (u.invulnT > 0 && u.alive) op *= (Math.sin(time * 26) > 0 ? 1 : 0.4);
    if (rec.op !== op) { rec.fig.setOpacity && rec.fig.setOpacity(op); rec.op = op; }

    const spd = Math.hypot(u.vx || 0, u.vy || 0);
    rec.fig.update(dt, {
      moving: spd > 0.4, speed: spd, facing: u.facing || 0, aimAngle: u.aimAngle || 0, aiming: !!(u.isLocal && aimOn) || (u.busyT || 0) > 0,
      z, stunned: (u.stunT || 0) > 0 && !startLock(sim), frozen: (u.frozenT || 0) > 0,
      carrying: !!(u.hasBall || u.gems || u.cubes), dead: !u.alive
    });
    /* H4-Figuren heben sich selbst um st.z; nur Platzhalter bekommen die Hoehe hier */
    const obj = rec.fig.object3D;
    rec.pivot.position.set(x, 0, y);
    if (rec.fig.fallback) obj.position.y = z;
    visible = visible && inView(x, y, z);
    rec.pivot.visible = visible;
    rec.visible = visible;

    /* Statuseffekte als wiederkehrende Partikel */
    rec.stepT = (rec.stepT || 0) - dt;
    if (rec.stepT <= 0 && u.alive && rec.seen) {
      rec.stepT = 0.12;
      if ((u.burnT || 0) > 0) KA.VFX.P.flame(x, y, z + 0.3, '#ff8a2a', 0.4);
      if ((u.speedT || 0) > 0) KA.VFX.P.trail(x, y, z, '#ffd23a', 0.5);
      if ((u.stunT || 0) > 0 && !startLock(sim)) KA.VFX.P.stars(x, y, z + 0.4, 2, '#ffe14a');
    }
    return visible;
  }

  /* Ring und Schatten pro Frame als Decals (ein Mesh fuer alle Einheiten) */
  function drawDecals(sim, aimOn) {
    KA.VFX.decalBegin();
    KA.VFX.ringBegin();
    KA.VFX.arrowShow(false);
    for (let i = 0; i < state.units.length; i++) {
      const rec = state.units[i], u = rec.unit;
      if (!rec.visible) continue;
      const x = rec.pos.x, y = rec.pos.y;
      const rc = (u.slowT || 0) > 0 ? '#9fe9ff' : ringColor(rec);
      KA.VFX.ringAdd(x, y, 1.6, rc, u.alive ? 1 : 0.5);
      KA.VFX.decal(x, y, 1.26, '#000000', 0.38, 'soft');
      if (u.isLocal && u.alive) {
        const a = u.aimAngle || 0;
        KA.VFX.arrowShow(true, x + Math.cos(a) * 1.0, y + Math.sin(a) * 1.0, a, RING.own);
      }
    }
    /* Leuchtflaechen unter Pickups und Mine */
    if (state.world) state.world.glowSpots().forEach(s => KA.VFX.decal(s.x, s.y, s.size, s.c, s.a, 'glow'));
    /* Ball: Schatten am Boden */
    if (sim.ball) KA.VFX.decal(sim.ball.x, sim.ball.y, 0.9, '#000000', 0.32, 'soft');
    KA.VFX.decalEnd();
    KA.VFX.ringEnd();
  }

  /* Kamera folgt dem Spieler, Vorlauf in Laufrichtung und Zielrichtung, Kartenrand-Klemme */
  function updateCamera(dt, alpha, aim, local, sim) {
    const cam = state.cam;
    const lx = local ? (local.alive ? lerp(local.px, local.x, alpha) : cam.x) : cam.x;
    const ly = local ? (local.alive ? lerp(local.py, local.y, alpha) : cam.y) : cam.y;
    let dx = 0, dy = 0;
    if (local && local.alive) {
      dx += (local.mx || 0) * 1.5; dy += (local.my || 0) * 1.5;
      if (aim && aim.type !== 'gadget') { const d = Math.hypot(aim.dx, aim.dy) || 1; dx += aim.dx / d * (aim.mag == null ? 1 : aim.mag) * 2.2; dy += aim.dy / d * (aim.mag == null ? 1 : aim.mag) * 2.2; }
    }
    /* Mitte des Bildes leicht unter der Bildmitte (52 %), der Spieler steht im Normalfall in der Mitte */
    let tx = lx + dx, ty = ly + dy - 0.3;
    /* Kartenrand: Blickfeld bleibt im Feld, bei kleiner Karte zentriert */
    const w = sim.map.w, h = sim.map.h;
    const halfW = CAM.viewW / 2;
    const halfH = (camDistance() * Math.tan(CAM.fov * Math.PI / 360)) / Math.sin(CAM.pitch);
    /* Ueber den Kartenrand hinaus (Kacheln): seitlich CAM_OVER.side, unten CAM_OVER.bottom, oben CAM_OVER.top */
    /* Unten skaliert der Ueberstand mit der Sichtbarkeit (hohes Format sieht mehr Boden), damit der Spieler am Rand hoechstens bei ca. 62 % steht */
    const bottomOver = Math.max(CAM_OVER.bottom, 0.76 * halfH);
    tx = w <= 2 * halfW ? w / 2 : clamp(tx, halfW - CAM_OVER.side, w - halfW + CAM_OVER.side);
    ty = h <= 2 * halfH ? h / 2 : clamp(ty, halfH - CAM_OVER.top, h - halfH + bottomOver);
    const k = 1 - Math.exp(-dt * 7);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;

    /* Einfahrt zum Matchstart und Siegeszoom */
    state.introT = Math.min(1, state.introT + dt / 1.0);
    let zoom = 1.25 - 0.25 * smooth(state.introT);
    if (sim.result && sim.result.winnerTeam === state.localTeam) {
      state.victoryT = Math.min(1, state.victoryT + dt / 1.2);
      zoom *= 1 - 0.12 * smooth(state.victoryT);
    }
    const d = camDistance() * zoom;
    cam.d += (d - cam.d) * (1 - Math.exp(-dt * 6));

    /* Kamerawackeln */
    state.shakeAmp *= Math.exp(-dt * 7);
    const sh = state.shakeAmp;
    const ox = sh > 0.001 ? (Math.random() - 0.5) * sh : 0, oz = sh > 0.001 ? (Math.random() - 0.5) * sh : 0;

    const cam3 = state.camera;
    const tgt = state.tmpV.set(cam.x + ox, 0.4, cam.y + oz);
    const dir = state.proj.set(0, Math.sin(CAM.pitch), Math.cos(CAM.pitch)).multiplyScalar(cam.d);
    cam3.position.copy(tgt).add(dir);
    cam3.lookAt(tgt);
    cam3.aspect = Math.max(0.5, KA.Gfx.w / Math.max(1, KA.Gfx.h));
    cam3.updateProjectionMatrix();
    cam3.updateMatrixWorld();
    /* Sonne folgt dem Blickfeld (Schattenkarte) */
    state.sun.position.set(tgt.x - 6, 14, tgt.z + 9);
    state.sun.target.position.copy(tgt);
    state.sun.target.updateMatrixWorld();
  }

  /* Ereignisse verteilen: Effekte, Figuren, Welt, Geschosse */
  function handleEvent(ev, sim) {
    const W = state.world;
    const unitRec = ev.unitId != null ? state.unitMap.get(ev.unitId) : null;
    const brawl = unitRec ? KA.BRAWLERS[unitRec.unit.brawlerId] : null;
    const col = brawl ? brawl.color : '#ffffff';
    const P = KA.VFX.P;
    /* Versteckte Gegner verraten sich nicht: Effekte, die von ihnen oder auf sie ausgehen, entfallen */
    const vis = id => { if (id == null) return true; const r = state.unitMap.get(id); return !r || r.unit.isLocal || r.unit.team === state.localTeam || !!r.seen; };
    if (ev.type === 'hit' || ev.type === 'damage' || ev.type === 'heal') { if (!vis(ev.targetId)) return; }
    else if (['attack', 'super', 'gadget', 'shot', 'dash', 'status', 'superReady', 'noAmmo', 'pickup', 'explosion', 'death'].includes(ev.type)) { if (!vis(ev.unitId) || !vis(ev.ownerId)) return; }
    switch (ev.type) {
      case 'attack': {
        if (!unitRec) break;
        unitRec.fig.play && unitRec.fig.play('attack');
        const a = ev.angle || 0;
        if (ev.style === 'punch' || ev.style === 'slash' || ev.style === 'dash') {
          KA.VFX.emit('add', { x: ev.x + Math.cos(a) * 0.9, y: 0.6, z: ev.y + Math.sin(a) * 0.9, cell: 'crescent', c: col, s0: 1.3, s1: 1.7, life: 0.18, rot: a, a1: 0 });
          if (ev.style === 'punch') KA.VFX.emit('add', { x: ev.x + Math.cos(a) * 1.6, y: 0.6, z: ev.y + Math.sin(a) * 1.6, cell: 'flash', c: '#fff7c0', s0: 0.9, s1: 0.2, life: 0.14 });
        }
        break;
      }
      case 'super': {
        if (!unitRec) break;
        unitRec.fig.play && unitRec.fig.play('super');
        P.muzzle(ev.x, ev.y, 0.5, col, 1.8);
        P.ring(ev.x, ev.y, 1.8, col, 0.4);
        state.shakeAmp = Math.max(state.shakeAmp, 0.25);
        break;
      }
      case 'gadget': {
        if (!unitRec) break;
        unitRec.fig.play && unitRec.fig.play('gadget');
        P.ring(unitRec.pos.x, unitRec.pos.y, 1.3, col, 0.4);
        P.puff(unitRec.pos.x, unitRec.pos.y, 0.3, col, 0.8);
        break;
      }
      case 'shot': {
        P.muzzle(ev.x, ev.y, 0.45, col, 0.7);
        break;
      }
      case 'hit': {
        P.hit(ev.x, ev.y, 0.5, '#ffe27a');
        if (ev.style === 'punch') P.stars(ev.x, ev.y, 0.5, 4, '#fff3b0');
        break;
      }
      case 'projEnd': {
        if (ev.reason === 'wall') { P.dust(ev.x, ev.y, 0.2, 4, '#e9d6b0', 0.35); KA.VFX.debrisEmit(ev.x, ev.y, 0.3, '#c8a07a', 2, 2.5, 0.12); }
        else if (ev.reason === 'range') P.trail(ev.x, ev.y, 0.4, '#ffffff', 0.4);
        break;
      }
      case 'damage': {
        if (ev.targetId === state.localId && ev.amount >= 0.15 * ((state.unitMap.get(state.localId) || { unit: { maxHp: 1 } }).unit.maxHp || 1)) state.shakeAmp = Math.max(state.shakeAmp, 0.25);
        if (unitRec) { unitRec.fig.flash && unitRec.fig.flash('#ffffff', 0.08); unitRec.fig.play && unitRec.fig.play('hit'); }
        if (ev.x != null) P.hit(ev.x, ev.y, 0.6, '#ffb0a0');
        break;
      }
      case 'heal': {
        P.heal(ev.x, ev.y, 0.4);
        if (unitRec) unitRec.fig.flash && unitRec.fig.flash('#7dff9a', 0.15);
        break;
      }
      case 'explosion': {
        if (ev.style === 'frost') { P.ice(ev.x, ev.y, 0.3); P.ring(ev.x, ev.y, ev.r || 2.5, '#e8fbff', 0.45); }   // Blitzeis: Eis statt Feuer
        else P.explode(ev.x, ev.y, 0.2, ev.r || 1.2, ev.style === 'slam' ? '#ffb35a' : '#ff9a2a');
        state.shakeAmp = Math.max(state.shakeAmp, clamp((ev.r || 1) * 0.12, 0.08, 0.4));
        break;
      }
      case 'leap': {
        P.dust(ev.x, ev.y, 0.2, 6, '#e9d6b0', 0.6);
        break;
      }
      case 'land': {
        P.dust(ev.x, ev.y, 0.1, 8, '#e9d6b0', 0.8);
        P.ring(ev.x, ev.y, ev.r || 1.5, '#ffffff', 0.35);
        state.shakeAmp = Math.max(state.shakeAmp, 0.25);
        break;
      }
      case 'dash': {
        const n = 6;
        for (let i = 0; i <= n; i++) P.trail(lerp(ev.x0, ev.x1, i / n), lerp(ev.y0, ev.y1, i / n), 0.4, col, 0.55);
        break;
      }
      case 'tileBreak': {
        if (!W) break;
        const br = W.breakTile(ev.tx, ev.ty);
        if (!br) break;
        const mat = br.kind === 'crate' ? '#d69a4c' : br.kind === 'bush' ? '#3fb84a' : '#c9a27a';
        KA.VFX.debrisEmit(br.x, br.y, 0.45, mat, br.kind === 'bush' ? 3 : 8, 3.6, 0.22);
        if (br.kind === 'bush') P.leaves(br.x, br.y, 0.4, '#4fd060', 8);
        else P.dust(br.x, br.y, 0.3, 4, '#e9d6b0', 0.5);
        break;
      }
      case 'death': {
        if (ev.killerId === state.localId) state.shakeAmp = Math.max(state.shakeAmp, 0.3);
        if (unitRec) {
          const x = ev.x != null ? ev.x : unitRec.pos.x, y = ev.y != null ? ev.y : unitRec.pos.y;
          killFx(unitRec, x, y, 0.2);
        }
        break;
      }
      case 'respawn': {
        if (unitRec && unitRec.fig.play) unitRec.fig.play('spawn');
        break;
      }
      case 'superReady': {
        if (!unitRec) break;
        KA.VFX.emit('add', { x: unitRec.pos.x, y: 0.3, z: unitRec.pos.y, cell: 'glow', c: '#ffd23a', s0: 1.3, s1: 0.8, life: 0.5, vy: 1.4 });
        P.stars(unitRec.pos.x, unitRec.pos.y, 1.2, 3, '#ffd23a');
        break;
      }
      case 'noAmmo': {
        if (unitRec) P.puff(unitRec.pos.x, unitRec.pos.y, 0.4, '#cccccc', 0.35);
        break;
      }
      case 'pickupSpawn': {
        P.ring(ev.x, ev.y, 0.7, '#ffe98a', 0.3);
        break;
      }
      case 'pickup': {
        P.sparks(ev.x, ev.y, 0.5, 6, '#bfffd0');
        if (unitRec) unitRec.fig.flash && unitRec.fig.flash('#ffffff', 0.05);
        break;
      }
      case 'structureSpawn': {
        P.dust(ev.x, ev.y, 0.2, 6, '#e9d6b0', 0.7);
        P.ring(ev.x, ev.y, 1.2, '#ffffff', 0.4);
        break;
      }
      case 'structureDeath': {
        P.explode(ev.x, ev.y, 0.2, 0.9, '#ffb35a');
        KA.VFX.debrisEmit(ev.x, ev.y, 0.5, '#d69a4c', 8, 4, 0.2);
        break;
      }
      case 'status': {
        const st = ev.status;
        if (st === 'slow') P.ring(ev.x != null ? ev.x : unitRec.pos.x, ev.y != null ? ev.y : unitRec.pos.y, 1.0, '#9fe9ff', 0.3);
        else if (st === 'stun') P.stars(unitRec ? unitRec.pos.x : ev.x, unitRec ? unitRec.pos.y : ev.y, 1.2, 5, '#ffe14a');
        else if (st === 'freeze') P.ice(unitRec ? unitRec.pos.x : ev.x, unitRec ? unitRec.pos.y : ev.y, 0.4);
        else if (st === 'shield') P.ring(unitRec ? unitRec.pos.x : ev.x, unitRec ? unitRec.pos.y : ev.y, 1.2, '#ffd23a', 0.35);
        else if (st === 'speed') P.dust(unitRec ? unitRec.pos.x : ev.x, unitRec ? unitRec.pos.y : ev.y, 0.2, 3, '#ffd23a', 0.4);
        else if (st === 'cloak') P.puff(unitRec ? unitRec.pos.x : ev.x, unitRec ? unitRec.pos.y : ev.y, 0.3, '#7a5cff', 0.8);
        break;
      }
      case 'lightning': {
        P.bolt(ev.x, ev.y, '#f6f0ff');
        state.shakeAmp = Math.max(state.shakeAmp, 0.3);
        break;
      }
      case 'goal': {
        const gx = unitRec ? unitRec.pos.x : (sim.map.w / 2), gy = unitRec ? unitRec.pos.y : (sim.map.h / 2);
        P.confetti(gx, gy, 1.0, 50);
        state.shakeAmp = Math.max(state.shakeAmp, 0.35);
        break;
      }
      case 'ballKick': {
        P.dust(ev.x, ev.y, 0.3, 3, '#ffffff', 0.3);
        break;
      }
      case 'ballPick': {
        P.sparks(ev.x, ev.y, 0.5, 6, '#ffd23a');
        break;
      }
      case 'gas': {
        state.gasRect = { x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1 };
        break;
      }
      case 'matchEnd': {
        if (ev.result && ev.result.winnerTeam === state.localTeam) {
          const lr = state.unitMap.get(state.localId);
          if (lr) P.confetti(lr.pos.x, lr.pos.y, 1.2, 70);
        }
        break;
      }
      default: break;
    }
  }

  /* ---------- Hauptaufruf pro Frame ---------- */
  function handleEvents(events) {
    if (!state.sim) return;
    for (let i = 0; i < events.length; i++) handleEvent(events[i], state.sim);
  }

  function render(alpha, dt, aim) {
    if (!state.ready || !state.sim) return;
    const sim = state.sim;
    KA.Gfx.frame();
    /* Qualitaetswechsel: Schatten umschalten */
    if (KA.Gfx.revision !== state.lastRev) {
      state.lastRev = KA.Gfx.revision;
      state.sun.castShadow = KA.Gfx.shadows;
      if (state.world) state.world.applyShadows(KA.Gfx.shadows);
      state.units.forEach(rec => rec.fig.object3D.traverse(o => { if (o.isMesh) o.castShadow = KA.Gfx.shadows; }));
    }
    const local = sim.unitById(state.localId);
    state.time += dt > 0 ? dt : 0;
    state.camera.aspect = KA.Gfx.w / Math.max(1, KA.Gfx.h);

    const aimOn = !!aim && aim.type !== 'gadget';
    /* Einheiten */
    /* Kamera zuerst (Blickfeld-Pruefung der Figuren braucht die aktuelle Kamera) */
    updateCamera(dt, alpha, aim, local, sim);
    for (let i = 0; i < state.units.length; i++) updateUnit(state.units[i], dt, alpha, state.time, sim, aimOn);
    /* Gegner, die man nicht sieht: ihre Geschosse bleiben ebenfalls unsichtbar */
    state.hidden.clear();
    state.units.forEach(rec => { if (!rec.seen && !rec.unit.isLocal && rec.unit.team !== state.localTeam) state.hidden.add(rec.unit.id); });
    /* Gebuesch: Transparenz fuer Einheiten im Gebuesch */
    const W = state.world;
    if (W) {
      W.resetBushFade();
      for (let i = 0; i < state.units.length; i++) {
        const u = state.units[i].unit;
        if (u.inBush && u.alive && (u.isLocal || u.team === state.localTeam || state.units[i].seen)) W.setBushFade(Math.floor(u.x), Math.floor(u.y), u.isLocal || u.team === state.localTeam ? 0.5 : 0.6);
      }
      W.update(dt, state.time, sim, alpha, state.unitOf);
    }
    /* Zonen, Gaswand, Schilde und Eis */
    /* Warnkreise: Zonen der Sim, Landepunkte von Wuerfen und Spruengen (rot Gegner, blau eigene) */
    const zl = state.zoneList; zl.length = 0;
    (sim.areas || []).forEach(a => { if (a.kind === 'gas') return; if (a.kind === 'warn') zl.push({ kind: a.team === state.localTeam ? 'ownwarn' : 'warn', x: a.x, y: a.y, r: a.r, t: Math.max(0, a.T - a.t), T: a.T });   /* sim zaehlt hoch, die Anzeige braucht die Restzeit */ else zl.push(a); });
    (sim.lobs || []).forEach(l => { zl.push({ kind: l.team === state.localTeam ? 'ownwarn' : 'warn', x: l.x1, y: l.y1, r: l.radius || 1, t: Math.max(0, (l.T || 0) - (l.t || 0)), T: l.T || 1 }); });
    state.units.forEach(rec => { const a = rec.unit.air; if (a && rec.unit.alive) zl.push({ kind: rec.unit.team === state.localTeam ? 'ownwarn' : 'warn', x: a.x1, y: a.y1, r: 1.0, t: Math.max(0, (a.T || 0) - (a.t || 0)), T: a.T || 1 }); });
    KA.VFX.setZones(zl);
    let gasCircle = null;
    (sim.areas || []).forEach(a => { if (a.kind === 'gas') gasCircle = a; });
    if (gasCircle) KA.VFX.setGas(null, gasCircle);
    else if (state.gasRect) KA.VFX.setGas(state.gasRect, null);
    else KA.VFX.setGas(null, null);
    /* Randtoenung, wenn der eigene Kaempfer im Gas steht */
    let inGas = false;
    if (local && local.alive) {
      if (gasCircle) inGas = Math.hypot(local.x - gasCircle.x, local.y - gasCircle.y) > gasCircle.r;
      else if (state.gasRect) { const g = state.gasRect; inGas = local.x < g.x0 || local.x > g.x1 || local.y < g.y0 || local.y > g.y1; }
    }
    state.gasA += ((inGas ? 0.55 : 0) - state.gasA) * (1 - Math.exp(-dt * 6));
    KA.VFX.setOverlay(state.gasA, state.camera.aspect);
    const shields = [], ices = [];
    for (let i = 0; i < state.units.length; i++) {
      const rec = state.units[i], u = rec.unit;
      if (!rec.visible || !u.alive) continue;
      if ((u.shieldT || 0) > 0) shields.push({ x: rec.pos.x, y: rec.pos.y, z: rec.pos.z, c: '#ffd23a', a: 0.55, scale: 1.7 });
      if ((u.frozenT || 0) > 0) ices.push({ x: rec.pos.x, y: rec.pos.y, z: rec.pos.z, c: '#9fe9ff', a: 0.7, scale: 1.25 });
    }
    KA.VFX.setStatusVolumes(shields, ices);
    /* Zielvorschau des lokalen Spielers */
    if (local && local.alive && aimOn) {
      const lr = state.unitMap.get(state.localId);
      KA.Projectiles.showAim({ x: lr.pos.x, y: lr.pos.y }, aim, local.def || KA.BRAWLERS[local.brawlerId] || null, sim.map);
    } else KA.Projectiles.hideAim();
    /* Decals, Geschosse, Effekte */
    drawDecals(sim, aimOn);
    KA.Projectiles.update(sim, alpha, state.time, state.unitOf, state.localTeam, state.hidden);
    KA.VFX.update(dt, state.time);
    /* Zeichnen */
    KA.Gfx.renderer.render(state.scene, state.camera);
  }

  /* Ein Punkt der Buehne (CSS-Pixel), so wie er auf dem Bildschirm steht. x,y = Spielkoordinaten, height = Hoehe. */
  function project(x, y, height) {
    if (!state.camera) return { x: 0, y: 0, visible: false };
    const v = state.proj.set(x, height || 0, y).project(state.camera);
    const W = KA.Gfx.w, H = KA.Gfx.h;
    return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, visible: v.z < 1 && v.x > -1.15 && v.x < 1.15 && v.y > -1.15 && v.y < 1.15 };
  }

  function shake(amount) { state.shakeAmp = Math.max(state.shakeAmp, amount || 0); }

  function stats() {
    const info = KA.Gfx.info ? KA.Gfx.info() : null;
    return Object.assign({}, info, { units: state.units.length, vfx: KA.VFX.stats ? KA.VFX.stats() : null });
  }

  KA.Renderer = {
    setTilt(deg) { state.tilt = deg * Math.PI / 180; },
    setPitch(deg) { CAM.pitch = deg * Math.PI / 180; },
    init, startMatch, handleEvents, render, endMatch, project, shake, stats,
    /* Zum Testen und Debuggen: Szene und Kamera (nicht fuer Spielcode gedacht) */
    get scene() { return state.scene; },
    get camera() { return state.camera; },
    get state() { return state; }
  };
})();
