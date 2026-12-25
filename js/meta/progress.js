/* Krawall Arena - Fortschritt (Besitzer: H5).
 * applyMatchResult() verarbeitet das Ergebnis eines Matches: Trophaeen je Kaempfer, Muenzen, Power-Punkte,
 * Freischaltungen und Quests. Dazu Level-Kosten, Trophaenpfad und die Tageskennung. Keine Anzeige hier. */
(function () {
  'use strict';
  const KA = window.KA;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const maxLevel = () => KA.MAX_LEVEL || 11;

  /* Freischaltung nach gespielten Matches (Vega ist am Anfang frei, der zweite nach etwa 2 Matches) */
  const UNLOCK_AT = { vega: 0, bolzen: 2, brumm: 5, pyra: 9, knolle: 14, tuefti: 20, frostine: 27, zack: 35, donna: 44, kralle: 55 };

  /* Trophaeen-Stufen fuer Sieg/Niederlage. Ab `from` gilt die Zeile. Unter 100 gibt es keinen Verlust. */
  const TIERS = [
    { from: 0, win: 8, loss: 0 }, { from: 100, win: 7, loss: -6 }, { from: 250, win: 6, loss: -5 },
    { from: 400, win: 5, loss: -4 }, { from: 600, win: 4, loss: -3 }, { from: 800, win: 3, loss: -2 }, { from: 1000, win: 2, loss: -2 }
  ];
  /* Krawall-Rang (10 Spieler): Trophaeen je Platz, wird ab 1000 Trophaeen um bis zu 35 % kleiner */
  const RANK_TROPHIES = [9, 6, 4, 3, 2, 1, 0, -1, -2, -3];

  /* Kosten fuer Level n -> n+1 (Index n-1): Power-Punkte und Muenzen, je Kaempfer */
  const PP_COST = [8, 15, 55, 85, 125, 175, 235, 305, 385, 475];
  const COIN_COST = [30, 50, 90, 150, 240, 360, 520, 720, 980, 1300];

  /* Trophaenpfad: Gesamt-Trophaeen je Stufe (40 Stufen). Belohnungen wechseln im festen Rhythmus. */
  const ROAD_AT = [10, 25, 45, 70, 100, 140, 185, 240, 300, 370, 450, 540, 640, 750, 870,
    1000, 1140, 1290, 1450, 1620, 1800, 2000, 2220, 2460, 2720, 3000, 3300, 3620, 3960, 4320,
    4700, 5100, 5520, 5960, 6420, 6900, 7400, 7920, 8460, 9020];

  function tierFor(t) {
    let r = TIERS[0];
    for (const x of TIERS) if (t >= x.from) r = x;
    return r;
  }

  /* Trophaenaenderung eines Kaempfers. o = { showdown, rank, outcome, mvp }. Gibt die Differenz zurueck, nie unter 0 Stand. */
  function trophyChange(t, o) {
    let d = 0;
    if (o.showdown) {
      const base = RANK_TROPHIES[clamp((o.rank || 10) - 1, 0, RANK_TROPHIES.length - 1)];
      const k = 1 - 0.35 * clamp(t / 1000, 0, 1);
      d = base > 0 ? Math.max(1, Math.round(base * k)) : (t < 100 ? 0 : Math.round(base * k));
    } else if (o.outcome === 'win') {
      d = tierFor(t).win + (o.mvp ? 1 : 0);
    } else if (o.outcome === 'loss') {
      d = t < 100 ? 0 : Math.min(0, tierFor(t).loss + (o.mvp ? 1 : 0));
    }
    return Math.max(0, t + d) - t;
  }

  /* Power-Punkte fuer den gespielten Kaempfer */
  function powerFor(o) {
    if (o.showdown) return o.rank === 1 ? 4 : o.rank <= 3 ? 2 : 1;
    const base = o.outcome === 'win' ? 4 : o.outcome === 'draw' ? 3 : 2;
    return base + (o.mvp ? 2 : 0) + Math.min(3, Math.floor((o.kills || 0) / 2));
  }

  /* Muenzen fuer das Match */
  function coinsFor(o) {
    let c = 12 + Math.min(10, (o.kills || 0) * 2);
    if (o.showdown) c += Math.max(0, 10 - (o.rank || 10)) * 2;
    else if (o.outcome === 'win') c += 14;
    if (o.mvp) c += 8;
    return c;
  }

  function upgradeCost(level) {
    if (level < 1 || level >= maxLevel()) return null;
    return { pp: PP_COST[level - 1], coins: COIN_COST[level - 1] };
  }

  /* Kaempfer verbessern. Gibt { ok, reason?, need?, level? } zurueck. */
  function upgrade(id) {
    const data = KA.Save.data, b = data.brawlers[id];
    if (!b || !b.unlocked) return { ok: false, reason: 'locked' };
    const c = upgradeCost(b.level);
    if (!c) return { ok: false, reason: 'max' };
    if (b.pp < c.pp) return { ok: false, reason: 'pp', need: c.pp - b.pp };
    if (data.coins < c.coins) return { ok: false, reason: 'coins', need: c.coins - data.coins };
    data.coins -= c.coins;
    b.pp -= c.pp;
    b.level += 1;
    KA.Save.save();
    return { ok: true, level: b.level };
  }

  function unlockAt(id) { return UNLOCK_AT[id] != null ? UNLOCK_AT[id] : 999; }

  /* Schaltet Kaempfer frei, deren Matchzahl erreicht ist. Gibt die neu freigeschalteten IDs zurueck. */
  function syncUnlocks() {
    const data = KA.Save.data, fresh = [];
    (KA.BRAWLER_ORDER || []).forEach(id => {
      const b = data.brawlers[id];
      if (b && !b.unlocked && data.stats.matches >= unlockAt(id)) { b.unlocked = true; fresh.push(id); }
    });
    return fresh;
  }

  /* Lokaler Kalendertag als 'JJJJ-MM-TT' (Basis fuer Tagesangebote und Tagesquests) */
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* FNV-1a: Text -> Startwert fuer KA.RNG (deterministisch pro Tag) */
  function seed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }

  /* Belohnung je Stufe: Muenzen immer, Juwelen und Power-Punkte im Rhythmus, jede 5. Stufe eine Kiste */
  function roadReward(n) {
    const r = { coins: 30 + n * 6 };
    if (n % 2 === 0) r.gems = 1 + Math.floor(n / 10);
    if (n % 4 === 0) r.pp = 4 + Math.floor(n / 5);
    if (n % 5 === 0) r.crates = 1;
    return r;
  }
  const ROAD = ROAD_AT.map((at, i) => ({ n: i + 1, at, reward: roadReward(i + 1) }));

  /* Belohnung auszahlen. Power-Punkte gehen an den ausgewaehlten Kaempfer. */
  function grant(r) {
    const data = KA.Save.data;
    if (r.coins) data.coins += r.coins;
    if (r.gems) data.gems += r.gems;
    if (r.pp) data.brawlers[data.selected].pp += r.pp;
    if (r.crates) data.shop.crates += r.crates;
    return r;
  }

  /* Zustand aller Trophaenpfad-Stufen fuer die Anzeige */
  function roadState() {
    const total = KA.Save.totalTrophies(), claimed = KA.Save.data.road.claimed;
    return ROAD.map(s => Object.assign({}, s, { reached: total >= s.at, claimed: claimed.includes(s.n) }));
  }

  function roadClaimable() { return roadState().filter(s => s.reached && !s.claimed).length; }

  function claimRoad(n) {
    const data = KA.Save.data, step = ROAD.find(s => s.n === n);
    if (!step || data.road.claimed.includes(n) || KA.Save.totalTrophies() < step.at) return null;
    grant(step.reward);
    data.road.claimed.push(n);
    KA.Save.save();
    return step.reward;
  }

  /* Ein Match verbuchen. ctx = { match, result, localId } (wie in ARCHITECTURE.md, Abschnitt 11).
   * Rueckgabe: Zusammenfassung fuer den Ergebnis-Bildschirm. */
  function applyMatchResult(ctx) {
    const data = KA.Save.data, match = ctx.match || {}, result = ctx.result || {}, localId = ctx.localId;
    const units = Array.isArray(result.units) ? result.units : [];
    const me = units.find(u => u.id === localId) || units.find(u => u.isLocal) || {};
    const brawlerId = data.brawlers[match.brawlerId] ? match.brawlerId : (data.brawlers[me.brawlerId] ? me.brawlerId : data.selected);
    const b = data.brawlers[brawlerId];
    const modeId = match.mode || result.mode || data.selectedMode;
    const showdown = modeId === 'showdown' || !!result.placements;
    const st = Object.assign({ kills: 0, deaths: 0, damage: 0, healing: 0, gemsPicked: 0, goals: 0 }, me.stats || {});
    /* Sofort-Aufgeben (Countdown, Abbruch): Trophaenen wie bei einer Niederlage, sonst nichts */
    const forfeit = result.reason === 'forfeit';
    const mvp = !forfeit && result.mvpId != null && result.mvpId === localId;

    let rank = null, outcome;
    if (showdown) {
      rank = (result.placements && result.placements[localId]) || units.length || 10;
      outcome = rank === 1 ? 'win' : 'loss';
    } else if (result.winnerTeam === -1) {
      outcome = 'draw';
    } else {
      outcome = result.winnerTeam === (me.team == null ? 0 : me.team) ? 'win' : 'loss';
    }

    const totalBefore = KA.Save.totalTrophies();
    const before = b.trophies;
    const delta = trophyChange(before, { showdown, rank, outcome, mvp });
    b.trophies = before + delta;
    b.highest = Math.max(b.highest, b.trophies);

    let pp = 0, coins = 0, gems = 0, s = data.stats, quests = [];
    if (!forfeit) {
      pp = powerFor({ showdown, rank, outcome, mvp, kills: st.kills });
      b.pp += pp;
      coins = coinsFor({ showdown, rank, outcome, mvp, kills: st.kills });
      data.coins += coins;
      gems = outcome === 'win' && Math.random() < 0.15 ? 1 : 0;
      data.gems += gems;
      s.matches += 1;
      if (outcome === 'win') s.wins += 1;
      else if (outcome === 'draw') s.draws += 1;
      else s.losses += 1;
      if (mvp) s.mvp += 1;
      if (showdown && rank <= 3) s.top3 += 1;
      s.kills += st.kills; s.deaths += st.deaths; s.damage += st.damage; s.healing += st.healing;
      s.gemsPicked += st.gemsPicked; s.goals += st.goals;
      quests = KA.Quests && KA.Quests.onMatch
        ? KA.Quests.onMatch({ mode: modeId, outcome, rank, showdown, mvp, stats: st })
        : [];
    }
    const unlocked = forfeit ? [] : syncUnlocks();

    const players = units.map(u => ({
      id: u.id, name: u.name, brawlerId: u.brawlerId, level: u.level, team: u.team,
      isLocal: u.id === localId, isMvp: result.mvpId === u.id,
      rank: showdown && result.placements ? result.placements[u.id] : null,
      stats: Object.assign({ kills: 0, deaths: 0, damage: 0, healing: 0, gemsPicked: 0, goals: 0 }, u.stats || {})
    }));
    players.sort((x, y) => showdown ? (x.rank || 99) - (y.rank || 99) : (x.team - y.team) || (y.stats.kills - x.stats.kills));

    const total = KA.Save.totalTrophies();
    const roadNew = ROAD.filter(r => totalBefore < r.at && total >= r.at).map(r => r.n);
    KA.Save.save();

    return {
      outcome, showdown, rank, isMvp: mvp, forfeit, mode: modeId, mapId: match.mapId || result.mapId || null, brawlerId,
      trophiesBefore: before, trophiesDelta: delta, trophiesAfter: b.trophies, totalTrophies: total,
      coins, powerPoints: pp, gems, stats: st, players, quests, unlocked, roadNew, matchNo: s.matches
    };
  }

  KA.Progress = {
    UNLOCK_AT, TIERS, RANK_TROPHIES, PP_COST, COIN_COST, ROAD, ROAD_AT,
    tierFor, trophyChange, powerFor, coinsFor,
    upgradeCost, upgrade,
    unlockAt, syncUnlocks,
    dayKey, seed,
    grant, roadState, roadClaimable, claimRoad,
    applyMatchResult
  };
})();
