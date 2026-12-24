/* Headless-Matches: node tools/sim-test.js [--mode gemgrab] [--map ID] [--n 3] [--seed 1]
 * Ohne --mode laufen alle Modi gleichzeitig in eigenen Prozessen (hoechstens so viele wie CPU-Kerne minus 1).
 * Laesst Bots gegen Bots spielen und prueft Grundregeln (kein NaN, niemand in Waenden, Match endet). */
'use strict';
const KA = require('./load-node')();
if (!process.argv.includes('--mode')) {
  const { spawn } = require('child_process');
  const queue = KA.MODE_ORDER.slice(), slots = Math.max(1, require('os').cpus().length - 1);
  let bad = 0, open = 0;
  const next = () => {
    if (!queue.length) { if (!open) process.exit(bad ? 1 : 0); return; }
    const mode = queue.shift(); open++;
    let out = '';
    const c = spawn(process.execPath, [__filename, '--mode', mode].concat(process.argv.slice(2)));
    c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d);
    c.on('close', code => { open--; if (code) bad++; console.log('=== ' + mode + ' ===\n' + out); next(); });
  };
  for (let i = 0; i < slots; i++) next();
} else main();
function main() {
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const N = +arg('n', 2), seed0 = +arg('seed', 1);
const modes = arg('mode') ? [arg('mode')] : KA.MODE_ORDER;
let fails = 0, runs = 0;
const winsByBrawler = {};
for (const mode of modes) {
  const maps = arg('map') ? [arg('map')] : KA.MAP_LIST.filter(m => m.mode === mode).map(m => m.id);
  for (const mapId of maps) for (let i = 0; i < N; i++) {
    const seed = seed0 + i * 101, problems = [];
    let sim, t0 = Date.now();
    try {
      const rng = new KA.RNG(seed);
      const setup = KA.Matchmaking.build({ mode, mapId, brawlerId: rng.pick(KA.BRAWLER_ORDER), level: 5, skinId: 'default', trophies: 200, playerName: 'Test', seed });
      sim = KA.Sim.create(setup);
      sim.units.forEach(u => { u.isBot = true; });
      const bots = KA.BotManager.create(sim);
      const inWall = {};
      let ticks = 0;
      while (!sim.result && ticks < 60 * 60 * 8) {
        bots.tick(KA.DT); sim.tick(KA.DT); ticks++;
        sim.drainEvents();
        for (const u of sim.units) {
          if (![u.x, u.y, u.hp, u.ammo, u.superCharge, u.facing].every(Number.isFinite)) { problems.push('NaN bei ' + u.brawlerId + ' t=' + sim.time.toFixed(1)); break; }
          if (!u.alive || u.air) continue;
          const t = sim.map.get(Math.floor(u.x), Math.floor(u.y));
          if (KA.tileBlocksMove(t)) { inWall[u.id] = (inWall[u.id] || 0) + 1; if (inWall[u.id] === 30) problems.push(u.brawlerId + ' steckt in Kachel ' + t + ' bei ' + u.x.toFixed(1) + ',' + u.y.toFixed(1)); } else inWall[u.id] = 0;
        }
        if (problems.length > 6) break;
      }
      if (!sim.result) problems.push('Match endet nicht (t=' + sim.time.toFixed(0) + ')');
      else for (const u of sim.units) {
        const b = winsByBrawler[u.brawlerId] = winsByBrawler[u.brawlerId] || { n: 0, w: 0 };
        b.n++; if (sim.result.placements ? sim.result.placements[u.id] <= 4 : u.team === sim.result.winnerTeam) b.w++;
      }
    } catch (e) { problems.push(e.stack); }
    runs++; if (problems.length) fails++;
    const r = sim && sim.result;
    console.log((problems.length ? 'FEHLER ' : 'ok     ') + mode + ' / ' + mapId + ' seed ' + seed + ' | ' + (r ? 'Sieger ' + r.winnerTeam + ' (' + r.reason + ') nach ' + r.duration.toFixed(0) + 's' : '-') + ' | ' + (Date.now() - t0) + 'ms');
    problems.forEach(p => console.log('   - ' + p));
  }
}
console.log('\n' + runs + ' Matches, ' + fails + ' mit Problemen');
console.log('Siegquoten: ' + Object.keys(winsByBrawler).map(k => k + ' ' + Math.round(100 * winsByBrawler[k].w / winsByBrawler[k].n) + '% (' + winsByBrawler[k].n + ')').join(', '));
process.exit(fails ? 1 : 0);
}
