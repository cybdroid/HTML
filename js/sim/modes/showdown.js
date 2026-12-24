/* Krawall Arena - Letzter Krawall (showdown, 10 Einzelspieler). Besitzer: H2.
 * Jede Einheit ist ein eigenes Team (0..9), kein Respawn. Kisten (K) zerbrechen zu Kraftwuerfeln.
 * Ab 25 s schrumpft das Gas auf die Mitte. Rang = Platz beim Ausscheiden, Sieger = letzter Lebender. */
(function (root) {
  'use strict';
  const KA = root.KA, M = KA.ModeUtil, U = KA.util;
  const BOX_HP = 1400;
  const GAS = { start: 50, shrink: 75, fullW: 22, fullH: 22, endW: 1.6, endH: 1.6, cx: 22, cy: 22, dps0: 0.012, dps1: 0.35, text: 'Das Gas kommt!' };

  function placeAll(sim, st, winner) {
    const placements = Object.assign({}, st.place);
    if (winner) placements[winner.id] = 1;
    return placements;
  }
  function finish(sim, st, winner) {
    if (st.ended) return;
    st.ended = true;
    let w = winner;
    if (!w) {
      /* Alle gleichzeitig ausgeschieden: der zuletzt Ausgeschiedene hat Platz 1 */
      const id = Object.keys(st.place).find(k => st.place[k] === 1);
      w = sim.units.find(u => String(u.id) === id) || null;
    }
    sim.end({ winnerTeam: w ? w.team : -1, reason: 'last', placements: placeAll(sim, st, w) });
  }

  KA.Modes.showdown = {
    id: 'showdown', name: 'Letzter Krawall', desc: 'Zehn Kämpfer, einer bleibt. Kisten geben Kraftwürfel.',
    icon: 'skull', color: '#ff9a3c',
    teams: 10, teamSize: 1, duration: 150, respawn: false, respawnTime: 0,

    init(sim) {
      const st = sim.modeState = { place: {}, dead: [], ended: false, gas: {} };
      M.gasReset(st.gas);
      for (const k of M.markers(sim, 'K')) {
        sim.spawnStructure({ kind: 'box', team: -1, ownerId: null, x: k.x, y: k.y, r: 0.6, hp: BOX_HP, maxHp: BOX_HP });
      }
      M.announce(sim, 'start', 'Letzter Krawall!', null, true);
    },

    tick(sim, dt) {
      if (sim.result) return;
      const st = sim.modeState;
      M.gasTick(sim, st.gas, dt, GAS);
      const alive = sim.units.filter(u => u.alive);
      if (alive.length === 1) finish(sim, st, alive[0]);
      else if (alive.length === 0) finish(sim, st, null);
    },

    /* Platz = Anzahl der noch Lebenden nach diesem Tod + 1 */
    onDeath(sim, unit) {
      const st = sim.modeState;
      if (st.place[unit.id]) return;
      let left = 0;
      for (const u of sim.units) if (u.alive && u.id !== unit.id) left++;
      st.place[unit.id] = left + 1;
      st.dead.push(unit.id);
      if (unit.isLocal) M.announce(sim, 'out', 'Platz ' + (left + 1) + ' von ' + sim.units.length, null, false);
    },

    /* Kiste zerbricht: 1 Kraftwuerfel, dazu mit 40 % Wahrscheinlichkeit einer mehr */
    onStructureDeath(sim, s) {
      if (s.kind !== 'box') return;
      const n = 1 + (sim.rng.next() < 0.4 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const a = sim.rng.next() * Math.PI * 2, r = 0.3 + sim.rng.next() * 0.8;
        const p = M.freeNear(sim, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, { x: s.x, y: s.y });
        sim.spawnPickup({ kind: 'cube', x: p.x, y: p.y });
      }
    },

    onPickup(sim, unit, pickup) { /* Kraftwuerfel-Effekt (+HP, +Schaden) liegt bei der Sim */ },

    /* Zeit abgelaufen: Lebende nach Leben sortiert, der staerkste gewinnt */
    onTimeUp(sim) {
      const st = sim.modeState;
      const alive = sim.units.filter(u => u.alive).sort((a, b) => (b.hp - a.hp) || (a.id < b.id ? -1 : 1));
      if (!alive.length) { finish(sim, st, null); return; }
      alive.forEach((u, i) => { st.place[u.id] = i + 1; });
      st.ended = true;
      sim.end({ winnerTeam: alive[0].team, reason: 'time', placements: Object.assign({}, st.place) });
    },

    respawnPoint(sim, unit) { return { x: unit.x, y: unit.y }; },

    hud(sim, local) {
      const st = sim.modeState;
      const alive = M.alive(sim);
      const cubes = local.cubes || 0;
      return {
        left: { icon: 'skull', value: alive, color: KA.TEAM_COLORS[0], sub: 'übrig' },
        right: { icon: 'cube', value: cubes, color: '#ffd23a', sub: 'Würfel' },
        center: { text: 'Noch ' + alive + ' übrig', sub: st.gas.on ? 'Gas schließt sich' : 'Kisten knacken' },
        progress: null
      };
    },

    /* Ziel fuer die KI: Gas meiden, Kraftwuerfel holen, Kisten knacken, sonst in die Mitte */
    objective(sim, unit) {
      const st = sim.modeState;
      if (st.gas.on && !M.gasInside(st.gas, unit.x, unit.y)) return { x: GAS.cx, y: GAS.cy, kind: 'gas', weight: 2 };
      let pick = null, pd = 1e9;
      for (const p of sim.pickups) {
        if (p.kind !== 'cube') continue;
        const d = U.dist(unit.x, unit.y, p.x, p.y);
        if (d < pd) { pd = d; pick = p; }
      }
      if (pick && pd < 12) return { x: pick.x, y: pick.y, kind: 'cube', weight: 0.9 };
      let box = null, bd = 1e9;
      for (const s of sim.structures) {
        if (s.kind !== 'box' || !s.alive) continue;
        const d = U.dist(unit.x, unit.y, s.x, s.y);
        if (d < bd) { bd = d; box = s; }
      }
      if (box && bd < 16) return { x: box.x, y: box.y, kind: 'box', weight: 0.5 };
      return { x: GAS.cx, y: GAS.cy, kind: 'center', weight: 0.3 };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
