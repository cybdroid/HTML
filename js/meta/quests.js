/* Krawall Arena - Quests (Besitzer: H5).
 * 3 Tagesquests (deterministisch pro Kalendertag) und 3 Langzeitquests (werden nach Abholung ersetzt).
 * Der Fortschritt kommt aus dem Ergebnis jedes Matches (KA.Progress.applyMatchResult ruft onMatch auf). */
(function () {
  'use strict';
  const KA = window.KA;

  /* Tagesquests: key = Matchwert, target = Liste moeglicher Ziele */
  const DAILY = [
    { key: 'matches', target: [2, 3] }, { key: 'wins', target: [1, 2] }, { key: 'kills', target: [4, 8] },
    { key: 'damage', target: [5000, 9000] }, { key: 'healing', target: [1000, 2500] }, { key: 'gemsPicked', target: [3, 6] },
    { key: 'goals', target: [1] }, { key: 'top3', target: [1, 2] }, { key: 'mvp', target: [1] },
    { key: 'mode:gemgrab', target: [1, 2] }, { key: 'mode:showdown', target: [1] }, { key: 'mode:ball', target: [1] },
    { key: 'mode:heist', target: [1] }, { key: 'mode:knockout', target: [1] }, { key: 'modewin:gemgrab', target: [1] }
  ];

  /* Langzeitquests mit festem Ziel und Belohnung */
  const LONG = [
    { key: 'matches', target: 50, reward: { coins: 300, gems: 5, pp: 20 } },
    { key: 'wins', target: 30, reward: { coins: 300, gems: 5, pp: 20 } },
    { key: 'kills', target: 120, reward: { coins: 260, gems: 4, pp: 18 } },
    { key: 'damage', target: 400000, reward: { coins: 260, gems: 4, pp: 18 } },
    { key: 'healing', target: 60000, reward: { coins: 220, gems: 3, pp: 16 } },
    { key: 'gemsPicked', target: 60, reward: { coins: 240, gems: 4, pp: 16 } },
    { key: 'goals', target: 15, reward: { coins: 240, gems: 4, pp: 16 } },
    { key: 'mvp', target: 15, reward: { coins: 280, gems: 5, pp: 18 } },
    { key: 'top3', target: 30, reward: { coins: 260, gems: 4, pp: 18 } },
    { key: 'mode:showdown', target: 15, reward: { coins: 240, gems: 4, pp: 16 } },
    { key: 'modewin:gemgrab', target: 20, reward: { coins: 240, gems: 4, pp: 16 } }
  ];

  const pretty = n => KA.util ? KA.util.fmt(n) : String(n);
  /* Heil-Quests nur, wenn ein Heiler frei ist (Knolle, Frostine, Zack). Sonst waeren sie unerfuellbar. */
  const HEALERS = ['knolle', 'frostine', 'zack'];
  const available = key => key !== 'healing' || HEALERS.some(id => KA.Save.data.brawlers[id] && KA.Save.data.brawlers[id].unlocked);
  const modeName = id => (KA.Modes && KA.Modes[id] && KA.Modes[id].name) || id;

  const matches = n => (n === 1 ? 'ein Match' : n + ' Matches');

  function titleFor(key, n) {
    if (key.indexOf('modewin:') === 0) return `Gewinne ${matches(n)} im Modus ${modeName(key.slice(8))}`;
    if (key.indexOf('mode:') === 0) return `Spiele ${n}x ${modeName(key.slice(5))}`;
    switch (key) {
      case 'matches': return `Spiele ${matches(n)}`;
      case 'wins': return `Gewinne ${matches(n)}`;
      case 'kills': return `Besiege ${n} Gegner`;
      case 'damage': return `Verursache ${pretty(n)} Schaden`;
      case 'healing': return `Heile ${pretty(n)} Leben`;
      case 'gemsPicked': return `Sammle ${n} Kristalle`;
      case 'goals': return n === 1 ? 'Schieße ein Tor' : `Schieße ${n} Tore`;
      case 'mvp': return `Werde ${n}x MVP`;
      case 'top3': return `Erreiche ${n}x die Top 3 im Krawall`;
      default: return `Ziel ${n}`;
    }
  }

  function makeDaily(day) {
    const rng = new KA.RNG(KA.Progress.seed('daily:' + day));
    const pool = DAILY.filter(d => available(d.key)), picks = [];
    while (picks.length < 3 && pool.length) {
      const d = pool.splice(rng.int(0, pool.length - 1), 1)[0];
      const i = picks.length;
      const n = d.target[rng.int(0, d.target.length - 1)];
      picks.push({
        uid: day + ':' + i, kind: 'daily', day, key: d.key, title: titleFor(d.key, n), target: n,
        progress: 0, reward: { coins: 40 + i * 10, pp: 2 + i, gems: i === 2 ? 1 : 0 }, claimed: false
      });
    }
    return picks;
  }

  function makeLong(existingKeys) {
    const options = LONG.filter(l => !existingKeys.includes(l.key) && available(l.key));
    const d = (options.length ? options : LONG)[Math.floor(Math.random() * (options.length || LONG.length))];
    return {
      uid: 'L' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), kind: 'long', day: '',
      key: d.key, title: titleFor(d.key, d.target), target: d.target, progress: 0,
      reward: Object.assign({}, d.reward), claimed: false
    };
  }

  /* Bereinigt die Quest-Liste und sorgt fuer 3 Tages- und 3 Langzeitquests. Gibt die aktuelle Liste zurueck. */
  function refresh() {
    const data = KA.Save.data, today = KA.Progress.dayKey();
    let list = (data.quests || []).filter(q => q && (q.kind === 'long' || q.kind === 'daily'))
      .filter(q => q.kind === 'long' || q.day === today)
      .filter(q => typeof q.key === 'string' && q.target > 0)
      .map(q => ({ uid: String(q.uid), kind: q.kind, day: q.day || '', key: q.key, title: String(q.title || titleFor(q.key, q.target)),
        target: Math.floor(q.target), progress: Math.max(0, Math.min(Math.floor(q.target), Math.floor(Number(q.progress) || 0))),
        reward: Object.assign({ coins: 0, pp: 0, gems: 0 }, q.reward || {}), claimed: !!q.claimed }));
    const dailyToday = list.filter(q => q.kind === 'daily');
    if (dailyToday.length !== 3) {
      list = list.filter(q => q.kind !== 'daily').concat(makeDaily(today));
    }
    let longs = list.filter(q => q.kind === 'long');
    while (longs.length < 3) {
      const nq = makeLong(list.map(q => q.key));
      list.push(nq);
      longs = list.filter(q => q.kind === 'long');
    }
    data.quests = list;
    return list;
  }

  /* Zaehlt die Matchwerte in die Quests. Gibt die Aenderungen fuer den Ergebnis-Bildschirm zurueck. */
  function onMatch(ctx) {
    const list = refresh(), st = ctx.stats || {}, mode = ctx.mode || '';
    const inc = {
      matches: 1,
      wins: ctx.outcome === 'win' ? 1 : 0,
      kills: st.kills || 0, damage: st.damage || 0, healing: st.healing || 0,
      gemsPicked: st.gemsPicked || 0, goals: st.goals || 0,
      mvp: ctx.mvp ? 1 : 0,
      top3: ctx.showdown && ctx.rank <= 3 ? 1 : 0
    };
    inc['mode:' + mode] = 1;
    if (ctx.outcome === 'win') inc['modewin:' + mode] = 1;
    const changes = [];
    list.forEach(q => {
      if (q.claimed) return;
      const add = inc[q.key] || 0;
      if (!add) return;
      const before = q.progress;
      q.progress = Math.min(q.target, q.progress + add);
      changes.push({ uid: q.uid, title: q.title, kind: q.kind, before, after: q.progress, target: q.target, done: q.progress >= q.target, reward: q.reward });
    });
    KA.Save.data.quests = list;
    KA.Save.save();
    return changes;
  }

  /* Belohnung abholen. Langzeitquests werden danach durch eine neue ersetzt. Gibt die Belohnung oder null zurueck. */
  function claim(uid) {
    const list = refresh(), q = list.find(x => x.uid === uid);
    if (!q || q.claimed || q.progress < q.target) return null;
    q.claimed = true;
    KA.Progress.grant(q.reward);
    let out = list;
    if (q.kind === 'long') {
      out = list.filter(x => x !== q);
      out.push(makeLong(out.map(x => x.key)));
    }
    KA.Save.data.quests = out;
    KA.Save.save();
    return q.reward;
  }

  /* Anzahl abholbarer Belohnungen (fuer die roten Punkte) */
  function claimable() {
    return refresh().filter(q => !q.claimed && q.progress >= q.target).length;
  }

  KA.Quests = { DAILY, LONG, titleFor, refresh, onMatch, claim, claimable };
})();
