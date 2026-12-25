/* Krawall Arena - Simulation (Besitzer: H1 Engine). DOM-frei, deterministisch ueber sim.rng.
 * Schnittstelle siehe docs/ARCHITECTURE.md Abschnitt 6.
 * Aufteilung: sim.js (Zustand, Bewegung, Pickups, Ende; der Ball gehoert dem Modus H2), combat.js (Schaden, Projektile, Wuerfe, Flaechen),
 * abilities.js (Angriffe, Supers, Gadgets, Sternkraefte, Geschuetze/Minen). */
(function (root) {
  'use strict';
  const KA = root.KA;
  const U = KA.util;
  const P = KA.Physics;
  const SIM_DT = KA.DT;

  const DEFAULT_DURATION = 120;      // Sekunden, falls der Modus keine Dauer angibt
  const COUNTDOWN = 3;               // Sekunden vor dem Start
  const AIM_LEAD = 0.8;              // Anteil der berechneten Flugzeit, um den vorgehalten wird (leichte Vorhalte)

  /* Zeichen -> Kacheltyp. Marker (Spawn/Ziele) sind begehbarer Boden. */
  const CHAR_TILE = {
    '.': KA.T.FLOOR, '#': KA.T.WALL, 'X': KA.T.SOLID, 'B': KA.T.BUSH, 'W': KA.T.WATER, 'C': KA.T.CRATE,
    'a': KA.T.GOAL0, 'b': KA.T.GOAL1,
    '1': KA.T.FLOOR, '2': KA.T.FLOOR, 'P': KA.T.FLOOR, 'K': KA.T.FLOOR, 'G': KA.T.FLOOR,
    'O': KA.T.FLOOR, 'S': KA.T.FLOOR, 'T': KA.T.FLOOR
  };

  /* Notfall-Karte, falls KA.MAPS (H2) fehlt oder die ID unbekannt ist */
  function fallbackMap(mode) {
    const w = 21, h = 33, rows = [];
    for (let y = 0; y < h; y++) {
      let r = '';
      for (let x = 0; x < w; x++) {
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        r += edge ? 'X' : (x === 10 && (y > 12 && y < 20) ? 'W' : '.');
      }
      rows.push(r);
    }
    const put = (x, y, c) => { rows[y] = rows[y].slice(0, x) + c + rows[y].slice(x + 1); };
    put(4, 27, '1'); put(10, 27, '1'); put(16, 27, '1'); put(4, 5, '2'); put(10, 5, '2'); put(16, 5, '2');
    put(10, 16, 'O');
    return { id: 'fallback', name: 'Testarena', mode, theme: 'desert', w, h, rows };
  }

  function parseMap(md) {
    const h = md.rows.length, w = md.w || md.rows[0].length;
    const tiles = new Uint8Array(w * h);
    const m = P.makeMap(md.id, w, h, md.theme || 'desert', tiles);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = md.rows[y][x] || 'X';
      tiles[y * w + x] = CHAR_TILE[c] != null ? CHAR_TILE[c] : KA.T.FLOOR;
      const cx = x + 0.5, cy = y + 0.5;
      if (c === '1') m.spawns[0].push({ x: cx, y: cy });
      else if (c === '2') m.spawns[1].push({ x: cx, y: cy });
      else if (c === 'P') m.spawns.P.push({ x: cx, y: cy });
      else if (c === 'K' || c === 'G' || c === 'O' || c === 'S' || c === 'T') m.markers[c].push({ x: cx, y: cy });
    }
    return m;
  }

  /* Einheit anlegen; Werte aus KA.BRAWLERS, Level skaliert Leben und Schaden */
  function makeUnit(sim, p, idx) {
    const def = KA.BRAWLERS[p.brawlerId];
    if (!def) throw new Error('Unbekannter Kaempfer: ' + p.brawlerId);
    const lm = KA.levelMul(p.level || 1);
    const hp = Math.round(def.hp * lm);
    return {
      id: idx + 1, name: p.name || def.name, brawlerId: def.id, def, skinId: p.skinId || 'default',
      level: p.level || 1, team: p.team | 0, isLocal: !!p.isLocal, isBot: !!p.isBot,
      skill: p.skill == null ? 0.5 : p.skill, trophies: p.trophies || 0, lvlMul: lm,
      x: 0, y: 0, px: 0, py: 0, z: 0, vx: 0, vy: 0, r: def.radius, facing: 0, aimAngle: 0, mx: 0, my: 0,
      hp, maxHp: hp, ammo: 3, maxAmmo: 3, superCharge: 0, gadgetUses: def.gadget.uses, gadgetCd: 0,
      alive: true, respawnT: 0, deathT: -1, invulnT: 0, inBush: false, revealT: 0, cloakT: 0, hideAlpha: 1,
      slowT: 0, slowMul: 1, stunT: 0, frozenT: 0, speedT: 0, speedMul: 1, shieldT: 0, shieldMul: 1, burnT: 0,
      air: null, dash: null, busyT: 0, attackT: 10, hurtT: 0, regenBlock: 0, attackBuf: 0,
      gems: 0, cubes: 0, cubeMul: 1, hasBall: false, nextDamageMul: 1, boostMul: 1, starState: {}, deathOrder: -1,
      aiming: false, bufAim: null, salvo: null, noAmmoT: 0, invulnSpawn: false, forfeited: false,
      stats: { kills: 0, deaths: 0, damage: 0, healing: 0, taken: 0, gemsPicked: 0, goals: 0 }
    };
  }

  class Sim {
    constructor(setup) {
      this.setup = setup;
      this.time = 0;
      this.phase = 'countdown';
      this.countdown = COUNTDOWN;
      this._cdShown = 4;
      this.timeLeft = DEFAULT_DURATION;
      this.seed = setup.seed == null ? 1 : setup.seed;
      this.rng = new KA.RNG(this.seed);
      this.result = null;
      this.modeState = {};
      this.events = [];
      this._nid = 1000;
      this._deaths = 0;
      this._tickNo = 0; this._rev = false;
      this.delayed = [];

      const modeId = typeof setup.mode === 'string' ? setup.mode : (setup.mode && setup.mode.id);
      this.mode = (KA.Modes && KA.Modes[modeId]) || { id: modeId || 'gemgrab', name: 'Testmodus', duration: DEFAULT_DURATION, respawn: true, respawnTime: 3 };
      this.timeLeft = this.mode.duration || DEFAULT_DURATION;
      this.duration = this.timeLeft;

      const md = (KA.MAPS && KA.MAPS[setup.mapId]) || fallbackMap(this.mode.id);
      this.map = parseMap(md);
      this.map.id = md.id;
      // Showdown-Startplaetze zufaellig ueber sim.rng (S1-24)
      this._pOrder = this.mode.id === 'showdown' ? this.rng.shuffle(this.map.spawns.P.map((_, i) => i)) : null;

      this.units = setup.players.map((p, i) => makeUnit(this, p, i));
      this._nid = Math.max(this._nid, this.units.length + 1);
      this.unitMap = new Map(this.units.map(u => [u.id, u]));
      this._revUnits = this.units.slice().reverse();
      this.projectiles = []; this.lobs = []; this.areas = []; this.pickups = []; this.structures = [];
      this.ball = null;
      this.teamCount = {};
      this.units.forEach(u => {
        const k = u.team;
        const idx = this.teamCount[k] = (this.teamCount[k] || 0) + 1;
        this.placeAtSpawn(u, idx - 1);
      });
      // sim.ball pflegt ausschliesslich der Modus (H2, ball.js) in init/tick
      if (this.mode.init) this.mode.init(this);
    }

    /* ---------- Spawn ---------- */
    spawnPointFor(u, idx) {
      const m = this.map;
      if (this.mode.id === 'showdown') {
        const list = m.spawns.P.length ? m.spawns.P : [{ x: 5, y: 5 }];
        const ord = this._pOrder && this._pOrder.length === list.length ? this._pOrder : null;
        return ord ? list[ord[(u.id - 1 + idx) % list.length]] : list[(idx + u.id) % list.length];
      }
      const list = m.spawns[u.team] && m.spawns[u.team].length ? m.spawns[u.team] : [{ x: 5, y: 5 }];
      return list[idx % list.length];
    }
    placeAtSpawn(u, idx) {
      const sp = this.spawnPointFor(u, idx);
      const s = P.freeSpot(this.map, sp.x, sp.y, u.r, 4);
      u.x = u.px = s.x; u.y = u.py = s.y;
      u.facing = u.team === 0 ? -Math.PI / 2 : Math.PI / 2;
      u.aimAngle = u.facing;
    }

    /* ---------- Oeffentliche Schnittstelle ---------- */
    unitById(id) { return this.unitMap.get(id) || null; }

    setMove(id, mx, my) {
      const u = this.unitById(id); if (!u) return;
      const m = Math.hypot(mx, my);
      if (m > 1) { mx /= m; my /= m; }
      u.mx = Number.isFinite(mx) ? mx : 0; u.my = Number.isFinite(my) ? my : 0;
    }

    fireAttack(id, aim) { KA.Combat._cur = this; const u = this.unitById(id); return u ? KA.Abilities.fire(this, u, 'attack', aim) : false; }
    fireSuper(id, aim) { KA.Combat._cur = this; const u = this.unitById(id); return u ? KA.Abilities.fire(this, u, 'super', aim) : false; }
    useGadget(id) { KA.Combat._cur = this; const u = this.unitById(id); return u ? KA.Abilities.gadget(this, u) : false; }

    forfeit(localId) {
      if (this.result) return this.result;
      const u = this.unitById(localId);
      if (u) u.forfeited = true;
      if (this.mode.id === 'showdown') {
        // Aufgeber: schlechtester Rang aller Lebenden; Sieger = bester Ueberlebender (kein Team 1)
        const placements = this.rankShowdown(u || null);
        const rest = this.units.filter(v => v.alive && v !== u).sort((a, b) => (b.hp / b.maxHp) - (a.hp / a.maxHp) || a.id - b.id);
        this.end({ winnerTeam: rest.length ? rest[0].team : -1, reason: 'forfeit', placements });
      } else {
        const winner = u ? (u.team === 0 ? 1 : 0) : -1;
        this.end({ winnerTeam: winner, reason: 'forfeit' });
      }
      return this.result;
    }

    canSee(viewerTeam, unit) {
      if (!unit || !unit.alive) return false;
      if (unit.team === viewerTeam) return true;
      if (unit.revealT > 0) return true;
      if (unit.cloakT > 0) return false;
      if (!unit.inBush) return true;
      // Im Gebuesch: sichtbar, wenn ein eigenes Team-Mitglied (lebend) in 2,2 Kacheln Abstand steht
      for (const v of this.units) {
        if (v.team !== viewerTeam || !v.alive) continue;
        if (U.dist2(v.x, v.y, unit.x, unit.y) <= 2.2 * 2.2) return true;
      }
      return false;
    }

    /* Naechstes sichtbares Ziel fuer `unit` in `range`. opts: { structures, lineOfSight } */
    nearestEnemy(unit, range, opts) {
      opts = opts || {};
      let best = null, bd = range * range;
      for (const v of this.units) {
        if (v.team === unit.team || !v.alive || v.id === unit.id) continue;
        if (!this.canSee(unit.team, v)) continue;
        const d2 = U.dist2(unit.x, unit.y, v.x, v.y);
        if (d2 > bd) continue;
        if (opts.lineOfSight && !P.lineClear(this.map, unit.x, unit.y, v.x, v.y)) continue;
        bd = d2; best = v;
      }
      if (opts.structures) {
        for (const s of this.structures) {
          if (s.team === unit.team || !s.alive) continue;
          const d2 = U.dist2(unit.x, unit.y, s.x, s.y);
          if (d2 > bd) continue;
          if (opts.lineOfSight && !P.lineClear(this.map, unit.x, unit.y, s.x, s.y)) continue;
          bd = d2; best = s;
        }
      }
      return best;
    }

    lineOfSight(x0, y0, x1, y1) { return P.lineClear(this.map, x0, y0, x1, y1); }

    breakTiles(x, y, r) { return KA.Combat.breakTiles(this, x, y, r); }

    spawnPickup(p) {
      const pk = {
        id: this._newId(), kind: p.kind === 'cube' ? 'cube' : 'gem',
        x: p.x, y: p.y, px: p.x, py: p.y, z: p.z || 0, t: 0,
        vx: 0, vy: 0, vz: 0, landed: p.z == null || p.z <= 0
      };
      if (p.throwFrom) {   // Auswurf-Bogen: kleiner Sprung von der Quelle zur Zielkachel
        const a = Math.atan2(p.y - p.throwFrom.y, p.x - p.throwFrom.x);
        const d = Math.hypot(p.x - p.throwFrom.x, p.y - p.throwFrom.y);
        pk.x = p.throwFrom.x; pk.y = p.throwFrom.y; pk.px = pk.x; pk.py = pk.y;
        pk.vx = Math.cos(a) * d / 0.5; pk.vy = Math.sin(a) * d / 0.5; pk.vz = 3.2; pk.z = 0.3; pk.landed = false;
        pk.tx = p.x; pk.ty = p.y;
      }
      this.pickups.push(pk);
      this.emit('pickupSpawn', { id: pk.id, kind: pk.kind, x: pk.x, y: pk.y });
      return pk;
    }

    spawnStructure(s) {
      const st = Object.assign({ kind: 'box', team: -1, ownerId: null, r: 0.5, hp: 1, maxHp: 1, facing: 0, alive: true, boostT: 0 }, s);
      st.id = this._newId();
      st.maxHp = st.maxHp || st.hp;
      this.structures.push(st);
      this.emit('structureSpawn', { id: st.id, kind: st.kind, x: st.x, y: st.y });
      return st;
    }

    damage(target, amount, src, opts) { return KA.Combat.damage(this, target, amount, src, opts); }
    heal(unit, amount, src) { return KA.Combat.heal(this, unit, amount, src); }

    /* Ereignis-Envelope: type und t gewinnen immer gegen gleichnamige Datenfelder */
    emit(type, data) {
      const ev = {};
      if (data) for (const k in data) ev[k] = data[k];
      ev.type = type; ev.t = this.time;
      this.events.push(ev);
      return ev;
    }
    drainEvents() { const e = this.events; this.events = []; return e; }

    _newId() { return this._nid++; }

    /* ---------- Ende ---------- */
    /* Showdown-Rang: Ueberlebende zuerst (hoechster Lebensanteil vorn), danach nach Todeszeitpunkt (spaeter = besser).
     * forfeiter (optional): noch lebend -> landet auf dem schlechtesten Rang aller noch Lebenden. */
    rankShowdown(forfeiter) {
      const alive = this.units.filter(v => v.alive && v !== forfeiter)
        .sort((a, b) => (b.hp / b.maxHp) - (a.hp / a.maxHp) || a.id - b.id);
      const dead = this.units.filter(v => !v.alive).sort((a, b) => b.deathOrder - a.deathOrder);   // auch ein bereits toter Aufgeber wird eingeordnet
      const order = forfeiter && forfeiter.alive ? alive.concat([forfeiter], dead) : alive.concat(dead);
      const placements = {};
      order.forEach((u, i) => { placements[u.id] = i + 1; });
      return placements;
    }

    end(opts) {
      if (this.result) return this.result;
      opts = opts || {};
      const score = opts.score || [this.modeState.scoreA | 0, this.modeState.scoreB | 0];
      const placements = opts.placements || (this.mode.id === 'showdown' ? this.rankShowdown(null) : null);
      const wt = opts.winnerTeam == null ? -1 : opts.winnerTeam;
      // MVP: aus dem Siegerteam (bei Unentschieden aus allen), nie der Aufgebende, bei 0 Leistung null
      let mvp = null, best = 0;
      for (const u of this.units) {
        if (u.forfeited || (wt >= 0 && u.team !== wt)) continue;
        const s = u.stats;
        const v = s.kills * 3 + s.damage / 1000 + s.healing / 2000 + s.goals * 4 + s.gemsPicked;
        if (v > best) { best = v; mvp = u; }
      }
      this.phase = 'ended';
      this.result = {
        winnerTeam: wt,
        reason: opts.reason || 'end',
        duration: this.time,
        mvpId: mvp ? mvp.id : null,
        placements,
        score,
        units: this.units.map(u => ({ id: u.id, name: u.name, brawlerId: u.brawlerId, level: u.level, team: u.team, isLocal: u.isLocal, stats: Object.assign({}, u.stats) }))
      };
      this.emit('matchEnd', { result: this.result });
      return this.result;
    }

    /* ---------- Spielschleife ---------- */
    tick(dt) {
      dt = dt || SIM_DT;
      this.time += dt;
      KA.Combat._cur = this;
      if (this.phase === 'ended') return;
      if (this.phase === 'countdown') {
        this.countdown -= dt;
        const n = Math.ceil(this.countdown - 1e-6);
        if (n < this._cdShown && n > 0) { this._cdShown = n; this.emit('countdown', { n }); }   // n = 0 nur einmal (Phasenwechsel) (S1-17)
        if (this.countdown <= 0) {
          this.phase = 'playing';
          this.emit('countdown', { n: 0 });
          if (this.mode.onStart) this.mode.onStart(this);
        }
      } else {
        this.timeLeft -= dt;
        if (this.timeLeft <= 0) {
          // onTimeUp darf die Zeit neu setzen (Verlaengerung): dann laeuft das Match weiter
          this.timeLeft = 0;
          if (this.mode.onTimeUp) this.mode.onTimeUp(this);
          if (this.timeLeft <= 0 && !this.result) this.end({ reason: 'time', winnerTeam: -1 });
          if (this.result) return;
        }
      }
      if (this.delayed.length) {   // angekuendigte Einschlaege laufen unabhaengig vom Schuetzen weiter (S1-07)
        const keep = [];
        for (const d of this.delayed) { d.t -= dt; if (d.t <= 0) d.fn(this); else keep.push(d); }
        this.delayed = keep;
      }
      const playing = this.phase === 'playing';
      // Verarbeitungsrichtung wechselt jeden Tick: kein fester Vorteil fuer eine Seite
      this._tickNo++;
      this._rev = (this._tickNo & 1) === 1;
      const order = this._rev ? this._revUnits : this.units;
      for (let i = 0; i < order.length; i++) this.updateUnit(order[i], dt, playing);
      this.separateUnits();
      KA.Abilities.tickWorld(this, dt, playing);
      KA.Combat.tickWorld(this, dt);
      if (playing) {
        this.updatePickups(dt);
        if (this.mode.tick) this.mode.tick(this, dt);
      }
      this.prune();
    }

    updateUnit(u, dt, playing) {
      u.px = u.x; u.py = u.y;
      u.attackT += dt; u.hurtT = Math.max(0, u.hurtT - dt);
      u.regenBlock = Math.max(0, u.regenBlock - dt);
      u.revealT = Math.max(0, u.revealT - dt);
      u.invulnT = Math.max(0, u.invulnT - dt);
      u.attackBuf = Math.max(0, u.attackBuf - dt);
      u.busyT = Math.max(0, u.busyT - dt);
      u.gadgetCd = Math.max(0, u.gadgetCd - dt);
      u.slowT = Math.max(0, u.slowT - dt); if (u.slowT <= 0) u.slowMul = 1;
      u.speedT = Math.max(0, u.speedT - dt); if (u.speedT <= 0) u.speedMul = 1;
      u.shieldT = Math.max(0, u.shieldT - dt); if (u.shieldT <= 0) u.shieldMul = 1;
      u.stunT = Math.max(0, u.stunT - dt);
      u.frozenT = Math.max(0, u.frozenT - dt);
      u.cloakT = Math.max(0, u.cloakT - dt);
      u.burnT = Math.max(0, u.burnT - dt);
      u.hideAlpha = KA.util.damp(u.hideAlpha, u.inBush && u.revealT <= 0 && u.cloakT <= 0 ? 0.55 : (u.cloakT > 0 ? 0.25 : 1), 10, dt);

      if (!u.alive) {
        if (u.respawnT > 0 && playing) {
          u.respawnT -= dt;
          if (u.respawnT <= 0) this.respawnUnit(u);
        }
        return;
      }
      if (!playing) { u.mx = 0; u.my = 0; return; }

      // Munition fliesst nach: ein Schuss alle attack.reload Sekunden
      const reload = u.def.attack.reload || 1.5;
      if (u.ammo < u.maxAmmo) u.ammo = Math.min(u.maxAmmo, u.ammo + dt / reload);
      // Regeneration nach 3 s ohne Schaden/Angriff: 13 % maxHp pro Sekunde
      if (u.regenBlock <= 0 && u.burnT <= 0 && u.hp < u.maxHp) {   // Brand verhindert Regeneration
        u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.13 * (u.starState.regenMul || 1) * dt);
      }
      u.inBush = this.map.get(Math.floor(u.x), Math.floor(u.y)) === KA.T.BUSH;
      KA.Abilities.tickUnit(this, u, dt);
      if (u.air) this.updateAir(u, dt);
      else if (!u.dash) this.moveUnit(u, dt);
      u.vx = (u.x - u.px) / dt; u.vy = (u.y - u.py) / dt;
    }

    /* Bewegung mit Kollision; stun/frozen/Eisblock blockieren */
    moveUnit(u, dt) {
      if (u.stunT > 0 || u.frozenT > 0 || (u.busyT > 0 && u.starState.rooted)) return;
      const mag = Math.hypot(u.mx, u.my);
      if (mag < 0.02) return;
      const sp = u.def.speed * u.speedMul * u.slowMul * (u.starState.speedMul || 1);
      const dx = u.mx * sp * dt, dy = u.my * sp * dt;
      const r = P.moveCircle(this.map, u.x, u.y, u.r, dx, dy);
      u.x = r.x; u.y = r.y;
      if (!u.aiming) u.facing = Math.atan2(u.my, u.mx);
    }

    /* Sprung/Wurf/Rueckstoss-Flug: nicht treffbar, ignoriert Kacheln, Landung auf freier Kachel */
    updateAir(u, dt) {
      const a = u.air;
      a.t += dt;
      const k = Math.min(1, a.t / a.T);
      u.x = U.lerp(a.x0, a.x1, k); u.y = U.lerp(a.y0, a.y1, k);
      u.z = Math.sin(Math.PI * k) * a.height;
      if (k >= 1) {
        const s = P.landSpot(this.map, a.x1, a.y1, u.r, a.x0, a.y0);   // nie ausserhalb der Karte (S1-02)
        u.x = s.x; u.y = s.y; u.z = 0; u.air = null;
        this.emit('land', { unitId: u.id, x: u.x, y: u.y, r: a.radius || 0 });
        if (a.onLand) a.onLand(this, u);
      }
    }

    /* Startet einen Flug (Sprung, Wurf, Haken-Zug). opts: { T, height, radius, onLand } */
    startAir(u, x1, y1, opts) {
      u.air = { t: 0, T: Math.max(0.05, opts.T), x0: u.x, y0: u.y, x1, y1, height: opts.height || 0, radius: opts.radius || 0, onLand: opts.onLand || null };
      if (opts.event !== false) this.emit('leap', { unitId: u.id, x: x1, y: y1, r: opts.radius || 0 });
    }

    respawnUnit(u) {
      const idx = this.units.filter(v => v.team === u.team).indexOf(u);
      let sp = this.mode.respawnPoint ? this.mode.respawnPoint(this, u) : null;
      if (!sp) sp = this.spawnPointFor(u, idx);
      this.reviveUnit(u, sp.x, sp.y);
    }

    /* Belebt eine Einheit an (x,y) neu: volles Leben, Munition, 2,5 s Schutz (auch fuer K.O.-Runden) */
    reviveUnit(u, x, y) {
      const s = P.freeSpot(this.map, x, y, u.r, 5);
      u.x = u.px = s.x; u.y = u.py = s.y;
      u.alive = true; u.z = 0; u.hp = u.maxHp; u.ammo = u.maxAmmo; u.respawnT = 0;
      u.invulnT = 2.5; u.invulnSpawn = true; u.attackT = 0; u.regenBlock = 0; u.air = null; u.dash = null;
      u.slowMul = 1; u.speedMul = 1; u.shieldMul = 1; u.stunT = 0; u.frozenT = 0; u.burnT = 0; u.cloakT = 0;
      u.slowT = u.speedT = u.shieldT = 0;
      u.starState = {};
      this.emit('respawn', { unitId: u.id, x: u.x, y: u.y });
    }

    /* Einheiten schieben sich sanft auseinander */
    /* Gegenseitiges Wegschieben. Jede Bewegung wird sofort uebernommen (moveCircle liefert ein gemeinsames
     * Ergebnisobjekt, S1-01). Gestapelte Einheiten bekommen eine feste Richtung statt uebersprungen zu werden. */
    separateUnits() {
      const us = this.units;
      for (let i = 0; i < us.length; i++) {
        const a = us[i]; if (!a.alive || a.air) continue;
        for (let j = i + 1; j < us.length; j++) {
          const b = us[j]; if (!b.alive || b.air) continue;
          let dx = b.x - a.x, dy = b.y - a.y;
          const min = a.r + b.r;
          let d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          if (d2 < 1e-6) { dx = 0.001 * (a.id % 2 ? 1 : -1); dy = 0; d2 = dx * dx; }
          const d = Math.sqrt(d2), push = (min - d) * 0.5;
          const nx = dx / d * push, ny = dy / d * push;
          const ra = P.moveCircle(this.map, a.x, a.y, a.r, -nx, -ny);
          a.x = ra.x; a.y = ra.y;
          const rb = P.moveCircle(this.map, b.x, b.y, b.r, nx, ny);
          b.x = rb.x; b.y = rb.y;
        }
      }
    }

    /* ---------- Pickups ---------- */
    updatePickups(dt) {
      for (const pk of this.pickups) {
        pk.t += dt; pk.px = pk.x; pk.py = pk.y;
        if (!pk.landed) {
          pk.vz -= 14 * dt; pk.z += pk.vz * dt;
          pk.x += pk.vx * dt; pk.y += pk.vy * dt;
          if (pk.z <= 0) {
            pk.z = 0; pk.landed = true;
            if (pk.tx != null) { const s = P.freeSpot(this.map, pk.tx, pk.ty, 0.2, 3); pk.x = s.x; pk.y = s.y; }
          }
        }
        if (!pk.landed) continue;
        // Die naechste Einheit in Reichweite bekommt den Kristall, nicht die erste in der Liste (S1-38)
        let best = null, bd = 0.9 * 0.9;
        for (const u of this.units) {
          if (!u.alive || u.air) continue;
          const d2 = U.dist2(u.x, u.y, pk.x, pk.y);
          if (d2 <= bd) { bd = d2; best = u; }
        }
        if (!best) continue;
        const u = best;
        pk.collected = true;
        if (pk.kind === 'gem') { u.gems++; u.stats.gemsPicked++; }
        else this.addCube(u);
        this.emit('pickup', { id: pk.id, kind: pk.kind, x: pk.x, y: pk.y, unitId: u.id });
        if (this.mode.onPickup) this.mode.onPickup(this, u, pk);
      }
    }

    /* Kraftwuerfel: +400 maximales Leben und +10 % Schaden (mit Obergrenze) */
    addCube(u) {
      u.cubes++;
      u.maxHp += 400; u.hp += 400;
      u.cubeMul = 1 + 0.1 * u.cubes;   // additiv: je Wuerfel +10 % Schaden
    }

    prune() {
      if (this.projectiles.length) this.projectiles = this.projectiles.filter(p => !p.dead);
      if (this.lobs.length) this.lobs = this.lobs.filter(p => !p.dead);
      if (this.areas.length) this.areas = this.areas.filter(p => !p.dead);
      if (this.pickups.length) this.pickups = this.pickups.filter(p => !p.collected);   // liegende Kristalle verfallen nie (S1-21)
      if (this.structures.length) this.structures = this.structures.filter(s => s.alive || s.keep);
    }
  }

  /* Automatisches Zielen: Richtung zum naechsten sichtbaren Gegner (mit leichter Vorhalte), sonst Blickrichtung */
  Sim.prototype.autoAim = function (u, range, spd, los) {
    // Zuerst Einheiten, dann Strukturen; mit Sichtlinie, sofern verlangt (S1-09)
    let t = this.nearestEnemy(u, range + 1, { structures: false, lineOfSight: los !== false });
    if (!t) t = this.nearestEnemy(u, range + 1, { structures: true, lineOfSight: los !== false });
    if (!t) return { dx: Math.cos(u.facing), dy: Math.sin(u.facing), mag: 1, target: null };
    // Vorhalte: Flugzeit = Abstand / Geschossgeschwindigkeit, nur fuer Projektile (spd > 0) und nur auf Einheiten
    let tx = t.x, ty = t.y;
    if (t.brawlerId && spd > 0) {
      const lead = Math.min(0.6, Math.hypot(t.x - u.x, t.y - u.y) / spd) * AIM_LEAD;
      tx += (t.vx || 0) * lead; ty += (t.vy || 0) * lead;
    }
    const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy) || 1;
    return { dx: dx / d, dy: dy / d, mag: Math.min(1, d / range), target: t };
  };

  KA.Sim = {
    create(setup) { return new Sim(setup); },
    SIM_DT, COUNTDOWN, DEFAULT_DURATION, Class: Sim
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
