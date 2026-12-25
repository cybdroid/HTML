/* Krawall Arena - Krawallball (ball, 3v3). Besitzer: H2.
 * Der Ball liegt in der Mitte. Wer ihn beruehrt, traegt ihn (kein Angriff moeglich, der Angriff ist der Schuss).
 * Angriff = Schuss, Super = harter Schuss. Zwei Tore gewinnen. Gleichstand: Verlaengerung ohne Mauern (erstes Tor gewinnt).
 * Ball-Physik liegt in diesem Modul: sim.ball wird hier gepflegt. Die Sim ruft onAction() vor jedem Angriff/Super auf. */
(function (root) {
  'use strict';
  const KA = root.KA, M = KA.ModeUtil, U = KA.util, T = KA.T;
  const GOALS_TO_WIN = 2, RESET_T = 1.6, OT_T = 60;
  const DECAY = 2.2;            // Reibung 1/s: Strecke = Startgeschwindigkeit / DECAY
  const RANGE = 9, SUPER_RANGE = 12;   // Schussweite in Kacheln bei mag = 1
  const PICK_R = 0.95, KICK_CD = 0.55;

  function ballAt(x, y) { return { x, y, px: x, py: y, z: 0, vx: 0, vy: 0, carrierId: null }; }
  function blocked(sim, x, y) { return KA.tileBlocksMove(sim.map.get(Math.floor(x), Math.floor(y))); }

  /* Schwerpunkt der Torkacheln je Team (Tor, das Team verteidigt) */
  function goalCenters(sim) {
    const acc = [{ x: 0, y: 0, n: 0 }, { x: 0, y: 0, n: 0 }];
    for (let y = 0; y < sim.map.h; y++) for (let x = 0; x < sim.map.w; x++) {
      const t = sim.map.get(x, y);
      const k = t === T.GOAL0 ? 0 : t === T.GOAL1 ? 1 : -1;
      if (k < 0) continue;
      acc[k].x += x + 0.5; acc[k].y += y + 0.5; acc[k].n++;
    }
    return acc.map((a, i) => a.n ? { x: a.x / a.n, y: a.y / a.n } : { x: sim.map.w / 2, y: i ? 1 : sim.map.h - 1 });
  }

  function resetBall(sim, st) {
    const b = sim.ball;
    b.x = st.center.x; b.y = st.center.y; b.px = b.x; b.py = b.y;
    b.vx = 0; b.vy = 0; b.carrierId = null;
    for (const u of sim.units) u.hasBall = false;
  }

  /* Nach einem Tor: alle zurueck auf die Startplaetze, volle Leben, Projektile und Flaechen weg,
   * danach 1,5 s Anstoss-Pause mit kurzem Countdown. */
  function kickoffReset(sim, st) {
    sim.projectiles.length = 0;
    sim.lobs.length = 0;
    sim.areas.length = 0;
    sim.delayed.length = 0;
    for (let i = sim.structures.length - 1; i >= 0; i--) {
      const s = sim.structures[i];
      if (s.kind === 'turret' || s.kind === 'mine' || s.ownerId != null) sim.structures.splice(i, 1);
    }
    const k = [0, 0];
    for (const u of sim.units) {
      const list = sim.map.spawns[u.team] || [];
      const p = list.length ? M.center(list[k[u.team] % list.length]) : { x: u.x, y: u.y };
      k[u.team]++;
      sim.reviveUnit(u, p.x, p.y);
      u.stunT = RESET_T;
      u.salvo = []; u.busyT = 0;
    }
    M.announce(sim, 'kickoff', '3 - 2 - 1', null, false);
  }

  function score(sim, st, team) {
    if (st.done) return;
    st.goals[team]++;
    /* Tor zaehlt fuer den letzten Beruehrer, aber nur fuer das eigene Team (kein Eigentor-Stat) */
    const scorer = st.lastTouch != null ? sim.unitById(st.lastTouch) : null;
    if (scorer && scorer.team === team) scorer.stats.goals++;
    sim.emit('goal', { team, unitId: st.lastTouch, score: st.goals[team] });
    M.announce(sim, 'goal', 'TOR!', team, true);
    if (st.ot || st.goals[team] >= GOALS_TO_WIN) {
      st.done = true;
      sim.end({ winnerTeam: team, reason: 'goals', score: st.goals.slice() });
      return;
    }
    resetBall(sim, st);
    kickoffReset(sim, st);
    st.resetT = RESET_T;
  }

  /* Ball bewegen: Waende und Wasser prallen ab, Tore sind offen */
  function moveBall(sim, b, dx, dy) {
    if (!blocked(sim, b.x + dx, b.y)) b.x += dx; else b.vx = -b.vx * 0.6;
    if (!blocked(sim, b.x, b.y + dy)) b.y += dy; else b.vy = -b.vy * 0.6;
  }

  function checkGoal(sim, st) {
    const b = sim.ball;
    const t = sim.map.get(Math.floor(b.x), Math.floor(b.y));
    const defender = t === T.GOAL0 ? 0 : t === T.GOAL1 ? 1 : -1;
    if (defender < 0) return;
    /* Hineintragen in das eigene Tor zaehlt nicht: der Ball faellt zurueck, der Traeger wartet kurz */
    const c = b.carrierId != null ? sim.unitById(b.carrierId) : null;
    if (c && c.team === defender) {
      c.hasBall = false;
      b.carrierId = null;
      b.x = b.px; b.y = b.py; b.vx = 0; b.vy = 0;
      st.kickCd[c.id] = 1.0;
      return;
    }
    score(sim, st, 1 - defender);   // Tor von Team 0 -> Punkt fuer Team 1 (und umgekehrt)
  }

  function removeWalls(sim) {
    for (let y = 0; y < sim.map.h; y++) for (let x = 0; x < sim.map.w; x++) {
      const t = sim.map.get(x, y);
      if (t === T.WALL || t === T.CRATE) {
        sim.map.set(x, y, T.FLOOR);
        sim.emit('tileBreak', { tx: x, ty: y, tile: t });
      }
    }
  }

  /* Ist unit unter den lebenden Teamkameraden dem Punkt (x,y) am naechsten? */
  function isClosest(sim, unit, x, y) {
    const du = U.dist(unit.x, unit.y, x, y);
    for (const e of sim.units) {
      if (!e.alive || e.team !== unit.team || e === unit) continue;
      if (U.dist(e.x, e.y, x, y) < du) return false;
    }
    return true;
  }

  KA.Modes.ball = {
    id: 'ball', name: 'Krawallball', desc: 'Ball tragen, schießen, zwei Tore gewinnen.',
    icon: 'ball', color: '#3fd0ff',
    teams: 2, teamSize: 3, duration: 150, respawn: true, respawnTime: 3,

    init(sim) {
      const o = M.markers(sim, 'O')[0] || { x: sim.map.w / 2, y: sim.map.h / 2 };
      const goals = goalCenters(sim);
      sim.modeState = { center: o, goals: [0, 0], goalPos: goals, kickCd: {}, lastTouch: null, resetT: 0, ot: false, done: false };
      sim.ball = ballAt(o.x, o.y);
    },

    /* Angriff/Super eines Traegers = Schuss in Blickrichtung. Ohne Ball: normaler Angriff (false). */
    onAction(sim, unit, kind, aim) {
      const st = sim.modeState, b = sim.ball;
      if (!unit.hasBall || b.carrierId !== unit.id) return false;
      const a = aim ? Math.atan2(aim.dy, aim.dx) : (unit.aimAngle != null ? unit.aimAngle : unit.facing);
      const isSuper = kind === 'super';
      const travel = isSuper ? SUPER_RANGE : RANGE * (aim ? KA.util.clamp(aim.mag, 0.2, 1) : 1);
      const v0 = DECAY * travel;
      const p = M.freeNear(sim, unit.x + Math.cos(a) * 0.6, unit.y + Math.sin(a) * 0.6, { x: unit.x, y: unit.y });
      b.x = p.x; b.y = p.y; b.px = b.x; b.py = b.y;
      b.vx = Math.cos(a) * v0; b.vy = Math.sin(a) * v0;
      b.carrierId = null;
      unit.hasBall = false;
      st.kickCd[unit.id] = KICK_CD;
      st.lastTouch = unit.id;
      sim.emit('ballKick', { unitId: unit.id, x: b.x, y: b.y });
      return true;
    },

    tick(sim, dt) {
      if (sim.result || !sim.ball) return;
      const st = sim.modeState, b = sim.ball;
      for (const id in st.kickCd) st.kickCd[id] = Math.max(0, st.kickCd[id] - dt);
      if (st.resetT > 0) st.resetT = Math.max(0, st.resetT - dt);

      if (b.carrierId != null) {
        const c = sim.unitById(b.carrierId);
        if (!c || !c.alive) {
          /* Traeger gestorben: der Ball bleibt liegen (onDeath hat das schon behandelt, hier als Sicherung) */
          b.carrierId = null;
          b.vx = 0; b.vy = 0;
        } else {
          b.px = b.x; b.py = b.y;
          b.x = c.x; b.y = c.y;
          checkGoal(sim, st);
          return;
        }
      }

      /* Freier Ball: Reibung und Bewegung in Teilschritten */
      b.px = b.x; b.py = b.y;
      const f = Math.exp(-DECAY * dt);
      b.vx *= f; b.vy *= f;
      if (Math.abs(b.vx) < 0.02) b.vx = 0;
      if (Math.abs(b.vy) < 0.02) b.vy = 0;
      const sp = Math.hypot(b.vx, b.vy) * dt;
      const n = Math.max(1, Math.ceil(sp / 0.2));
      const h = dt / n;
      for (let i = 0; i < n && !st.done; i++) {
        moveBall(sim, b, b.vx * h, b.vy * h);
        checkGoal(sim, st);
      }
      if (st.done || st.resetT > 0) return;

      /* Aufnehmen: naechste freie Einheit in Reichweite (Kicker wartet kurz); gleiche Entfernung nach Id */
      let pick = null, pd = PICK_R;
      for (const u of sim.units) {
        if (!u.alive || u.hasBall || (st.kickCd[u.id] || 0) > 0) continue;
        const d = U.dist(u.x, u.y, b.x, b.y);
        if (d < pd - 1e-6) { pd = d; pick = u; }
        else if (pick && Math.abs(d - pd) <= 1e-6 && sim.rng.next() < 0.5) { pick = u; }   // gleich nah: Zufall der Sim (kein fester Vorrang)
      }
      if (pick) {
        b.carrierId = pick.id;
        pick.hasBall = true;
        b.vx = 0; b.vy = 0;
        st.lastTouch = pick.id;
        sim.emit('ballPick', { unitId: pick.id, x: pick.x, y: pick.y });
      }
    },

    /* Traeger stirbt: Ball faellt an der Stelle zu Boden und rollt leicht weiter */
    onDeath(sim, unit) {
      const b = sim.ball;
      if (!b || b.carrierId !== unit.id) return;
      unit.hasBall = false;
      b.carrierId = null;
      b.x = unit.x; b.y = unit.y; b.px = b.x; b.py = b.y;
      const a = sim.rng.next() * Math.PI * 2;
      b.vx = Math.cos(a) * 2.5; b.vy = Math.sin(a) * 2.5;
    },

    onPickup(sim, unit, pickup) { /* Ball-Aufnahme liegt in tick() */ },

    onTimeUp(sim) {
      const st = sim.modeState;
      if (st.goals[0] !== st.goals[1]) { sim.end({ winnerTeam: st.goals[0] > st.goals[1] ? 0 : 1, reason: 'time', score: st.goals.slice() }); return; }
      if (st.ot) { sim.end({ winnerTeam: -1, reason: 'draw', score: st.goals.slice() }); return; }
      st.ot = true;
      removeWalls(sim);
      sim.timeLeft = OT_T;
      M.announce(sim, 'overtime', 'Verlängerung ohne Mauern!', null, true);
    },

    respawnPoint(sim, unit) { return M.spawnFor(sim, unit, sim.map.spawns[unit.team]); },

    hud(sim, local) {
      const st = sim.modeState;
      return {
        left: { icon: 'ball', value: st.goals[local.team], color: KA.TEAM_COLORS[0], sub: 'Tore', seg: { n: GOALS_TO_WIN, value: st.goals[local.team] } },
        right: { icon: 'ball', value: st.goals[1 - local.team], color: KA.TEAM_COLORS[1], sub: 'Tore', seg: { n: GOALS_TO_WIN, value: st.goals[1 - local.team] } },
        center: st.ot ? { text: 'Golden Goal', sub: 'Erstes Tor gewinnt' } : { text: 'Ball ins Tor!', sub: 'Ziel: ' + GOALS_TO_WIN + ' Tore' },
        progress: null
      };
    },

    /* Ziel fuer die KI: Traeger aufs gegnerische Tor, Ball holen, Traegerin decken, Tor verteidigen */
    objective(sim, unit) {
      const st = sim.modeState, b = sim.ball;
      const target = st.goalPos[1 - unit.team], home = st.goalPos[unit.team];
      if (unit.hasBall) return { x: target.x, y: target.y, kind: 'goal', weight: 1.2 };
      if (b.carrierId != null) {
        const c = sim.unitById(b.carrierId);
        if (c && c.alive && c.team !== unit.team) {
          if (isClosest(sim, unit, c.x, c.y)) return { x: c.x, y: c.y, kind: 'hunt', weight: 1 };
          return { x: home.x + (c.x - home.x) * 0.45, y: home.y + (c.y - home.y) * 0.45, kind: 'defend', weight: 0.9 };
        }
        if (c && c.alive) {
          const dx = target.x - c.x, dy = target.y - c.y, l = Math.hypot(dx, dy) || 1;
          const side = unit.id % 2 ? 1 : -1;
          return { x: c.x + dx * 0.45 - dy / l * 2.5 * side, y: c.y + dy * 0.45 + dx / l * 2.5 * side, kind: 'support', weight: 0.8 };
        }
      }
      if (isClosest(sim, unit, b.x, b.y)) return { x: b.x, y: b.y, kind: 'ball', weight: 1 };
      return { x: home.x + (b.x - home.x) * 0.6, y: home.y + (b.y - home.y) * 0.6, kind: 'defend', weight: 0.6 };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
