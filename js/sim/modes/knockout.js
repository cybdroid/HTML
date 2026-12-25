/* Krawall Arena - K.O.-Runde (knockout, 3v3). Besitzer: H2.
 * Kein Respawn innerhalb einer Runde. Wer zuerst zwei Runden gewinnt, gewinnt das Match.
 * Runde endet bei K.O. (ein Team komplett tot) oder nach 80 s; dann entscheidet die Anzahl der Lebenden,
 * danach der Lebenspunkt-Anteil. Gleichstand = Runde wird nicht gezaehlt und wiederholt (max. 3 Unentschieden).
 * Gas ab 40 s Rundenzeit. */
(function (root) {
  'use strict';
  const KA = root.KA, M = KA.ModeUtil, U = KA.util;
  const ROUND_T = 80, INTRO_T = 2.5, KO_T = 2.2, MAX_DRAWS = 3;
  const GAS = { start: 40, shrink: 35, fullW: 10.5, fullH: 16.5, endW: 1.6, endH: 1.6, cx: 10.5, cy: 16.5, dps0: 0.03, dps1: 0.5, text: 'Das Gas zieht zu!' };

  function revive(sim, u, p) {
    if (sim.reviveUnit) { sim.reviveUnit(u, p.x, p.y); return; }
    u.alive = true; u.hp = u.maxHp; u.ammo = u.maxAmmo; u.superCharge = 0;
    u.gadgetCd = 0; u.gadgetUses = u.def && u.def.gadget ? (u.def.gadget.uses || 0) : 0;
    u.respawnT = 0; u.invulnT = 0; u.slowT = 0; u.stunT = 0; u.frozenT = 0; u.burnT = 0;
    u.shieldT = 0; u.speedT = 0; u.cloakT = 0; u.air = null; u.dash = null; u.busyT = 0; u.hasBall = false;
    u.x = u.px = p.x; u.y = u.py = p.y; u.vx = 0; u.vy = 0;
    sim.emit('respawn', { unitId: u.id, x: p.x, y: p.y });
  }

  function hpShare(team, sim) {
    let s = 0;
    for (const u of sim.units) if (u.team === team && u.alive) s += u.hp / u.maxHp;
    return s;
  }
  function timeoutWinner(sim) {
    const a = M.alive(sim, 0), b = M.alive(sim, 1);
    if (a !== b) return a > b ? 0 : 1;
    const ha = hpShare(0, sim), hb = hpShare(1, sim);
    if (Math.abs(ha - hb) < 0.001) return -1;
    return ha > hb ? 0 : 1;
  }

  /* Rundenwechsel raeumt alles Offene weg: Geschosse, Wurfbahnen, Flaechen, Pickups, Geschuetze und Minen.
   * Arrays werden in place geleert (Renderer haelt Referenzen). */
  function clearRoundLeftovers(sim) {
    sim.projectiles.length = 0;
    sim.lobs.length = 0;
    sim.areas.length = 0;
    sim.delayed.length = 0;
    sim.pickups.length = 0;
    for (const u of sim.units) { u.salvo = []; u.busyT = 0; }
    for (let i = sim.structures.length - 1; i >= 0; i--) {
      const s = sim.structures[i];
      if (s.kind === 'turret' || s.kind === 'mine' || s.ownerId != null) sim.structures.splice(i, 1);
    }
  }

  /* Die erste Runde beginnt sofort (kein Intro); danach 2,5 s Startsperre */
  function startRound(sim, first) {
    const st = sim.modeState;
    st.round++;
    st.phase = first ? 'fight' : 'intro';
    st.t = INTRO_T;
    st.needTime = true;
    M.gasReset(st.gas);
    clearRoundLeftovers(sim);
    const k = [0, 0];
    for (const u of sim.units) {
      const list = sim.map.spawns[u.team] || [];
      const p = list.length ? M.center(list[k[u.team] % list.length]) : { x: u.x, y: u.y };
      k[u.team]++;
      revive(sim, u, p);
      const def = u.def || KA.BRAWLERS[u.brawlerId];
      u.superCharge = 0; u.attackT = 0;
      u.gadgetUses = def.gadget ? (def.gadget.uses || 0) : 0; u.gadgetCd = 0;
      u.stunT = first ? 0 : INTRO_T;
    }
    M.announce(sim, 'round', 'Runde ' + st.round, null, true);
  }

  function endRound(sim, winner, why) {
    const st = sim.modeState;
    st.roundWinner = winner;
    st.phase = 'ko';
    st.t = KO_T;
    if (winner >= 0) M.announce(sim, 'ko', why === 'time' ? 'Zeit um!' : 'K.O.!', winner, true);
    else M.announce(sim, 'ko', 'Unentschieden!', null, true);
  }

  function afterRound(sim) {
    const st = sim.modeState;
    if (st.roundWinner >= 0) st.wins[st.roundWinner]++;
    else st.draws++;
    if (st.wins[0] >= 2 || st.wins[1] >= 2) {
      sim.end({ winnerTeam: st.wins[0] > st.wins[1] ? 0 : 1, reason: 'rounds', score: st.wins.slice() });
      return;
    }
    if (st.draws >= MAX_DRAWS) { sim.end({ winnerTeam: -1, reason: 'draw', score: st.wins.slice() }); return; }
    startRound(sim, false);
  }

  KA.Modes.knockout = {
    id: 'knockout', name: 'K.O.-Runde', desc: 'Kein Respawn. Wer zwei Runden gewinnt, gewinnt.',
    icon: 'skull', color: '#ff4d6d',
    teams: 2, teamSize: 3, duration: ROUND_T, respawn: false, respawnTime: 0,

    init(sim) {
      sim.modeState = { round: 0, wins: [0, 0], draws: 0, phase: 'intro', t: 0, gas: {}, roundWinner: -1, needTime: false };
      M.gasReset(sim.modeState.gas);
      sim.modeState.gasCfg = Object.assign({}, GAS, M.gasCenter(sim));
      startRound(sim, true);
    },

    tick(sim, dt) {
      if (sim.result) return;
      const st = sim.modeState;
      if (st.needTime) { sim.timeLeft = ROUND_T; st.needTime = false; }
      if (st.phase === 'intro') {
        st.t -= dt;
        if (st.t <= 0) { st.phase = 'fight'; M.announce(sim, 'go', 'Los!', null, true); }
        return;
      }
      if (st.phase === 'fight') {
        M.gasTick(sim, st.gas, dt, st.gasCfg);
        const a = M.alive(sim, 0), b = M.alive(sim, 1);
        if (a === 0 || b === 0) endRound(sim, a === 0 && b === 0 ? -1 : (a > 0 ? 0 : 1), 'ko');
        return;
      }
      if (st.phase === 'ko') {
        st.t -= dt;
        if (st.t <= 0) afterRound(sim);
      }
    },

    onDeath() { /* Rundenende prueft tick() anhand der Lebenden */ },

    onTimeUp(sim) {
      const st = sim.modeState;
      if (st.phase === 'fight') { endRound(sim, timeoutWinner(sim), 'time'); sim.timeLeft = KO_T; return; }
      sim.timeLeft = KO_T;
    },

    respawnPoint(sim, unit) { return { x: unit.x, y: unit.y }; },

    hud(sim, local) {
      const st = sim.modeState;
      const own = M.alive(sim, local.team), foe = M.alive(sim, 1 - local.team);
      return {
        left: { icon: 'crown', value: st.wins[local.team], color: KA.TEAM_COLORS[0], sub: 'Siege', seg: { n: 2, value: st.wins[local.team] } },
        right: { icon: 'crown', value: st.wins[1 - local.team], color: KA.TEAM_COLORS[1], sub: 'Gegner', seg: { n: 2, value: st.wins[1 - local.team] } },
        center: { text: 'Runde ' + st.round, sub: 'Ihr ' + own + ' : ' + foe + ' Gegner' },
        progress: null
      };
    },

    /* Ziel fuer die KI: Gegner suchen (Gaszone meiden) */
    objective(sim, unit) {
      const st = sim.modeState;
      if (st.gas.on && !M.gasInside(st.gas, unit.x, unit.y)) return { x: st.gasCfg.cx, y: st.gasCfg.cy, kind: 'gas', weight: 2 };
      let best = null, bd = 1e9;
      for (const e of sim.units) {
        if (!e.alive || e.team === unit.team) continue;
        const d = U.dist(unit.x, unit.y, e.x, e.y);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) return { x: best.x, y: best.y, kind: 'push', weight: 0.8 };
      return { x: st.gasCfg.cx, y: st.gasCfg.cy, kind: 'center', weight: 0.3 };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
