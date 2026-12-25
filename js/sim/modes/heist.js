/* Krawall Arena - Tresorknacker (heist, 3v3). Besitzer: H2.
 * Jedes Team hat einen Tresor (Struktur "safe"). Wer den gegnerischen zuerst zerstoert, gewinnt.
 * Ist die Zeit um, gewinnt das Team mit dem hoeheren Rest-Prozent seines Tresors (Gleichstand = Unentschieden). */
(function (root) {
  'use strict';
  const KA = root.KA, M = KA.ModeUtil, U = KA.util;
  const SAFE_HP = 16000, DANGER_R = 9;

  function safeOf(sim, team) {
    return sim.structures.find(s => s.kind === 'safe' && s.team === team && s.alive !== false) || null;
  }
  function pct(sim, team) {
    const s = safeOf(sim, team);
    return s ? Math.max(0, s.hp) / s.maxHp : 0;
  }

  KA.Modes.heist = {
    id: 'heist', name: 'Tresorknacker', desc: 'Knackt den gegnerischen Tresor, bevor der eigene fällt.',
    icon: 'safe', color: '#ffb020',
    teams: 2, teamSize: 3, duration: 150, respawn: true, respawnTime: 3,

    init(sim) {
      const st = sim.modeState = { win: null, has: [false, false], home: [] };
      for (const team of [0, 1]) {
        const p = M.markers(sim, team === 0 ? 'S' : 'T')[0];
        if (!p) continue;
        sim.spawnStructure({ kind: 'safe', team, ownerId: null, x: p.x, y: p.y, r: 0.9, hp: SAFE_HP, maxHp: SAFE_HP });
        st.has[team] = true;
      }
      for (const team of [0, 1]) {
        const pts = (sim.map.spawns[team] || []).map(M.center);
        st.home[team] = pts.length ? { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length } : { x: sim.map.w / 2, y: sim.map.h / 2 };
      }
    },

    tick(sim, dt) {
      if (sim.result) return;
      const st = sim.modeState;
      if (st.win != null) { sim.end({ winnerTeam: st.win, reason: st.win === -1 ? 'draw' : 'safe' }); return; }
      for (const team of [0, 1]) {
        if (st.has[team] && !safeOf(sim, team)) { sim.end({ winnerTeam: 1 - team, reason: 'safe' }); return; }
      }
    },

    onStructureDeath(sim, s) {
      if (s.kind !== 'safe') return;
      const st = sim.modeState;
      st.deadAt = st.deadAt || [null, null];
      st.deadAt[s.team] = sim.time;
      /* Beide Tresore im selben Tick: Unentschieden */
      if (st.deadAt[1 - s.team] === sim.time) { st.win = -1; return; }
      if (st.win == null) {
        st.win = 1 - s.team;
        M.announce(sim, 'safe', 'Tresor geknackt!', st.win, true);
      }
    },

    onTimeUp(sim) {
      const a = pct(sim, 0), b = pct(sim, 1);
      if (a === b) { sim.end({ winnerTeam: -1, reason: 'draw' }); return; }
      sim.end({ winnerTeam: a > b ? 0 : 1, reason: 'time', score: [Math.round(a * 100), Math.round(b * 100)] });
    },

    respawnPoint(sim, unit) { return M.spawnFor(sim, unit, sim.map.spawns[unit.team]); },

    hud(sim, local) {
      const own = Math.round(pct(sim, local.team) * 100), foe = Math.round(pct(sim, 1 - local.team) * 100);
      return {
        left: { icon: 'safe', value: own + ' %', color: KA.TEAM_COLORS[0], sub: 'Euer Tresor', seg: { n: 10, value: Math.round(own / 10) } },
        right: { icon: 'safe', value: foe + ' %', color: KA.TEAM_COLORS[1], sub: 'Gegner', seg: { n: 10, value: Math.round(foe / 10) } },
        center: { text: 'Knackt den Tresor!', sub: 'Mehr Rest gewinnt' },
        progress: null
      };
    },

    /* Ziel fuer die KI: Gegnertresor angreifen; wenn Gegner am eigenen Tresor sind, verteidigen */
    objective(sim, unit) {
      const st = sim.modeState;
      const mine = safeOf(sim, unit.team), foe = safeOf(sim, 1 - unit.team);
      if (mine) {
        for (const e of sim.units) {
          if (e.alive && e.team !== unit.team && U.dist(e.x, e.y, mine.x, mine.y) < DANGER_R) {
            return { x: mine.x, y: mine.y, kind: 'defend', weight: 1.3 };
          }
        }
      }
      if (foe) return { x: foe.x, y: foe.y, kind: 'attack', weight: 1 };
      return { x: st.home[unit.team].x, y: st.home[unit.team].y, kind: 'home', weight: 0.5 };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
