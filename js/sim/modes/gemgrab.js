/* Krawall Arena - Kristalljagd (gemgrab, 3v3). Besitzer: H2.
 * Die Kristallmine im Zentrum spuckt alle 7 s einen Kristall aus und pausiert, solange 12 lose Kristalle liegen.
 * Eingesammelte Kristalle tragen die Einheiten bei sich (unit.gems), beim Tod fallen sie zu Boden.
 * Hat ein Team mindestens 10 Kristalle und mehr als das andere, startet ein 15-s-Countdown. */
(function (root) {
  'use strict';
  const KA = root.KA, M = KA.ModeUtil, U = KA.util;
  const MINE_T = 7, LOOSE_MAX = 12, GOAL = 10, CD_T = 15, OT_STEP = 30, OT_MAX = 30;

  function teamGems(sim, team) {
    let n = 0;
    for (const u of sim.units) if (u.team === team) n += u.gems || 0;
    return n;
  }
  function looseGems(sim) {
    let n = 0;
    for (const p of sim.pickups) if (p.kind === 'gem') n++;
    return n;
  }
  function homeOf(sim, team) {
    const pts = (sim.map.spawns[team] || []).map(M.center);
    let x = 0, y = 0;
    for (const p of pts) { x += p.x; y += p.y; }
    return pts.length ? { x: x / pts.length, y: y / pts.length } : { x: sim.map.w / 2, y: sim.map.h / 2 };
  }

  KA.Modes.gemgrab = {
    id: 'gemgrab', name: 'Kristalljagd', desc: 'Sammelt 10 Kristalle und haltet sie 15 Sekunden.',
    icon: 'gem', color: '#c35bff',
    teams: 2, teamSize: 3, duration: 150, respawn: true, respawnTime: 3,

    init(sim) {
      const mine = M.markers(sim, 'G')[0] || { x: sim.map.w / 2, y: sim.map.h / 2 };
      sim.modeState = { mine, mineT: 3, cd: null, cdShown: -1, ot: 0, home: [homeOf(sim, 0), homeOf(sim, 1)] };
    },

    tick(sim, dt) {
      if (sim.result) return;
      const st = sim.modeState;

      /* Mine: ein Kristall alle 7 s, pausiert bei zu vielen losen Kristallen */
      st.mineT -= dt;
      if (st.mineT <= 0) {
        if (looseGems(sim) < LOOSE_MAX) {
          const p = M.freeNear(sim, st.mine.x + (sim.rng.next() - 0.5) * 2.4, st.mine.y + (sim.rng.next() - 0.5) * 2.4, st.mine);
          sim.spawnPickup({ kind: 'gem', x: p.x, y: p.y });
          st.mineT = MINE_T;
        } else st.mineT = 0.5;
      }

      /* Countdown: Team mit >= 10 Kristallen und Vorsprung */
      const g0 = teamGems(sim, 0), g1 = teamGems(sim, 1);
      const lead = g0 > g1 ? 0 : g1 > g0 ? 1 : -1;
      if (lead >= 0 && Math.max(g0, g1) >= GOAL) {
        if (!st.cd || st.cd.team !== lead) {
          st.cd = { team: lead, t: CD_T };
          st.cdShown = -1;
          M.announce(sim, 'cd', lead === 0 ? 'Haltet die Kristalle!' : 'Gegner sammelt!', lead, true);
        }
        st.cd.t -= dt;
        const n = Math.max(0, Math.ceil(st.cd.t));
        if (n !== st.cdShown) { st.cdShown = n; sim.emit('modeCountdown', { team: lead, n }); }
        if (st.cd.t <= 0) sim.end({ winnerTeam: lead, reason: 'gems', score: [g0, g1] });
      } else if (st.cd) {
        st.cd = null;
        st.cdShown = -1;
        sim.emit('modeCountdown', { team: -1, n: 0 });
      }
    },

    /* Die Sim laesst die Kristalle beim Tod selbst fallen (combat.js, unit.gems = 0). */

    /* Einsammeln zaehlt die Sim (unit.gems); hier nur Ansage bei der Mine */
    onPickup(sim, unit, pickup) { /* Zaehlung in unit.gems, Countdown in tick() */ },

    onTimeUp(sim) {
      const st = sim.modeState;
      const g0 = teamGems(sim, 0), g1 = teamGems(sim, 1);
      if (g0 !== g1) { sim.end({ winnerTeam: g0 > g1 ? 0 : 1, reason: 'time', score: [g0, g1] }); return; }
      if (st.ot >= OT_MAX) { sim.end({ winnerTeam: -1, reason: 'draw', score: [g0, g1] }); return; }
      st.ot += OT_STEP;
      sim.timeLeft = OT_STEP;
      M.announce(sim, 'overtime', 'Verlängerung!', null, true);
    },

    respawnPoint(sim, unit) { return M.spawnFor(sim, unit, sim.map.spawns[unit.team]); },

    hud(sim, local) {
      const st = sim.modeState;
      const own = teamGems(sim, local.team), foe = teamGems(sim, 1 - local.team);
      const cd = st.cd;
      return {
        left: { icon: 'gem', value: own, color: KA.TEAM_COLORS[0], sub: 'Ziel ' + GOAL, seg: { n: GOAL, value: own } },
        right: { icon: 'gem', value: foe, color: KA.TEAM_COLORS[1], sub: 'Gegner', seg: { n: GOAL, value: foe } },
        center: cd
          ? { text: cd.team === local.team ? 'Haltet durch! ' + Math.max(0, Math.ceil(cd.t)) : 'Gegner gewinnt in ' + Math.max(0, Math.ceil(cd.t)), sub: cd.team === local.team ? 'Kristalle sichern' : 'Holt sie euch!' }
          : { text: 'Kristalle sammeln', sub: 'Ziel: ' + GOAL + ' Kristalle' },
        progress: cd ? { value: 1 - cd.t / CD_T, team: cd.team } : null
      };
    },

    /* Ziel fuer die KI: Traeger schuetzen, Traeger jagen, Kristalle holen, sonst Mine */
    objective(sim, unit) {
      const st = sim.modeState;
      if ((unit.gems || 0) >= 2) return { x: st.home[unit.team].x, y: st.home[unit.team].y, kind: 'hide', weight: 1 };
      let carrier = null, cd = 1e9;
      for (const e of sim.units) {
        if (!e.alive || e.team === unit.team || !(e.gems > 0)) continue;
        const d = U.dist(unit.x, unit.y, e.x, e.y);
        if (d < cd) { cd = d; carrier = e; }
      }
      if (carrier && (cd < 14 || (st.cd && st.cd.team !== unit.team))) return { x: carrier.x, y: carrier.y, kind: 'hunt', weight: 1 };
      let pick = null, pd = 1e9;
      for (const p of sim.pickups) {
        if (p.kind !== 'gem') continue;
        const d = U.dist(unit.x, unit.y, p.x, p.y);
        if (d < pd) { pd = d; pick = p; }
      }
      if (pick && pd < 14) return { x: pick.x, y: pick.y, kind: 'gem', weight: 1 };
      return { x: st.mine.x, y: st.mine.y, kind: 'mine', weight: 0.8 };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
