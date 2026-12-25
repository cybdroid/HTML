/* Krawall Arena - Matchmaking (Besitzer: H2). Baut das Setup fuer KA.Sim.create.
 * Teams ausgeglichen (hoechstens ein Tank pro Team, hoechstens zwei gleiche Klassen), Bot-Skill steigt mit den Trophaeen,
 * Bot-Level passt zum Spieler, zufaellige Skins aus KA.SKINS, witzige Namen aus eigenem Pool. DOM-frei. */
(function (root) {
  'use strict';
  const KA = root.KA;

  /* Eigene, erfundene Namen (keine echten Personen, keine Marken) */
  const NAMES = [
    'Schnitzelkönig', 'Knallfrosch', 'Pfannenwender', 'Sockenschreck', 'Kaktusbär', 'Hosenmatz', 'Blitzbratwurst',
    'Mondkuchen', 'Keksdieb', 'Käsekrone', 'Donnerbesen', 'Zitronenfalter', 'Waldgnom', 'Wackelpudding', 'Brezelbaron',
    'Muffinmonster', 'Nudelnixe', 'Tintenfisch Toni', 'Schnurrbartbaron', 'Gummibär Gustav', 'Quietschente', 'Rübenritter',
    'Bratkartoffel', 'Stachelschwein', 'Pudelmütze', 'Dackelgang', 'Schrubbtiger', 'Holzkopf', 'Sturmkuchen',
    'Pfefferminzprinz', 'Raketenrudi', 'Kaffeeklatsch', 'Kohlrabi-König', 'Papierflieger', 'Wolkenschubser', 'Zündholz Zoe',
    'Fischstäbchen', 'Apfelstrudel', 'Bierdeckel Bert', 'Kuschelhai', 'Wühlmaus', 'Schleimkönig', 'Seifenblase',
    'Taschenlampe', 'Ofenhüter', 'Lachsbrötchen', 'Bananenbieger', 'Kartoffelkanone', 'Rollmops Rita', 'Schrottwichtel',
    'Donnerkeks', 'Murmelmeister', 'Traktorpaul', 'Glühwürmchen', 'Nebelhorn', 'Kakaokobold', 'Brummkreisel',
    'Sandsack Schorsch', 'Eisbein Egon', 'Waldschrat', 'Schokoladenhase', 'Zwiebelritter', 'Schnarchnase', 'Milchbubi',
    'Tomatenkönig', 'Wasserkocher', 'Käsehobel', 'Plüschdrache', 'Funkenflug', 'Schuhlöffel', 'Heringssalat',
    'Maulwurfkönig', 'Pizzaschnecke', 'Flaschenpost', 'Knoblauchkönig', 'Rostlaube', 'Tischtennis Tim', 'Wackeldackel',
    'Staubwedel', 'Hosenträger', 'Mülltonnen-Max', 'Kuckucksuhr', 'Lakritzprinz', 'Gurkengott', 'Blubberbauch',
    'Bratwurstbaron', 'Kürbiskopf', 'Hasenflüsterer', 'Pinselpaul', 'Schlafmützenkönig', 'Zuckerwattewolke',
    'Zimtschnecke', 'Sonnenblumenschubser', 'Kohlkopf Kurt', 'Eulenschreck', 'Tannenzapfen', 'Schnapsidee', 'Honigtopf',
    'Nudelholz Norbert'
  ];

  /* Klassen fuer die Teamzusammenstellung */
  function classOf(id) {
    const r = KA.BRAWLERS[id] ? KA.BRAWLERS[id].role : '';
    if (/Scharf/.test(r)) return 'sniper';
    if (/Schaden/.test(r)) return 'dmg';
    if (r === 'Tank') return 'tank';
    if (r === 'Werferin') return 'lob';
    if (r === 'Unterstützung') return 'support';
    if (r === 'Kontrolle') return 'control';
    if (r === 'Assassine') return 'assassin';
    return 'fighter';
  }

  /* Team mit `size` Kaempfern: hoechstens ein Tank, hoechstens zwei gleiche Klassen (bei 3er-Teams) */
  function pickTeam(rng, size, fixed) {
    const team = fixed.slice();
    let guard = 0;
    while (team.length < size && guard++ < 400) {
      const id = rng.pick(KA.BRAWLER_ORDER);
      if (team.includes(id)) continue;
      const cls = classOf(id);
      if (size > 1 && cls === 'tank' && team.some(x => classOf(x) === 'tank')) continue;
      if (size > 2 && team.filter(x => classOf(x) === cls).length >= 2) continue;
      team.push(id);
    }
    while (team.length < size) team.push(rng.pick(KA.BRAWLER_ORDER));
    return team;
  }

  /* Skill 0..1: Anfaenger (wenig Trophaeen) bekommen schwache Bots, spaeter wird es fordernd */
  function botSkill(rng, trophies, difficulty) {
    let base;
    if (typeof difficulty === 'number') base = difficulty;
    else if (difficulty === 'leicht') base = 0.25;
    else if (difficulty === 'mittel') base = 0.5;
    else if (difficulty === 'schwer') base = 0.85;
    else base = TUNE.baseSkill + trophies / TUNE.trophyDiv;
    base += (rng.next() - 0.5) * 0.16;
    return KA.util.clamp(base, 0.12, 0.97);
  }

  function skinFor(rng, brawlerId) {
    const list = KA.SKINS && KA.SKINS[brawlerId];
    return list && list.length ? rng.pick(list).id : 'default';
  }

  /* Schwierigkeit: alle Stellschrauben an dieser einen Stelle.
   * k = 1 bei 0 Trophaeen, 0 ab easeTrophies. Verbuendete werden staerker, Gegner schwaecher (Skill, Level). */
  const TUNE = {
    easeTrophies: 800,   // ab hier kein Schwierigkeits-Bonus mehr
    allyBoost: 0.4,      // Verbuendete: Skill + allyBoost * k
    enemyCut: 0.4,       // Gegner: Skill - enemyCut * k
    showdownCut: 0.12,   // Showdown: neun Gegner statt drei, deshalb durchgehend etwas schwaecher
    levelCutAt: 0.5,     // ab diesem k Gegner eine Stufe niedriger
    enemyLevelCut: 1,
    minSkill: 0.05, maxSkill: 0.97,
    baseSkill: 0.22, trophyDiv: 2200,  // Basis-Skill der Bots nach Trophaeen
    /* Bot-Reaktion und Zielfehler je Skill (0 = perfekt, 1 = Anfaenger) */
    reactBase: 0.42, reactSpan: 0.3,  // Reaktionszeit = reactBase - reactSpan * skill
    aimBase: 0.04, aimSpan: 0.4,      // Zielfehler (rad) = aimBase + aimSpan * (1 - skill)
    holdBase: 0.04, holdSpan: 0.8,    // Feuerpause zwischen Salven (s) = holdBase + holdSpan * (1 - skill)
    dodgeBase: 0.04, dodgeSpan: 0.5,  // Chance, Beschuss auszuweichen = dodgeBase + dodgeSpan * skill
    sdRespondSkill: 0.3               // Showdown: ab diesem Skill wehrt sich ein getroffener Bot sofort
  };

  KA.Matchmaking = {
    names: NAMES,
    classOf,
    TUNE,

    build(opt) {
      opt = opt || {};
      const rng = new KA.RNG(opt.seed == null ? undefined : opt.seed);
      const modeId = KA.Modes[opt.mode] ? opt.mode : 'gemgrab';
      const mode = KA.Modes[modeId];

      let map = opt.mapId && KA.MAPS[opt.mapId] && KA.MAPS[opt.mapId].mode === modeId ? KA.MAPS[opt.mapId] : null;
      if (!map) {
        const list = KA.MAP_LIST.filter(m => m.mode === modeId);
        map = list.length ? rng.pick(list) : KA.MAP_LIST[0];
      }

      const playerBrawler = KA.BRAWLERS[opt.brawlerId] ? opt.brawlerId : rng.pick(KA.BRAWLER_ORDER);
      const level = KA.util.clamp(opt.level | 0 || 1, 1, KA.MAX_LEVEL);
      const trophies = Math.max(0, opt.trophies | 0);

      /* Namen: gemischter Pool ohne Doppelte */
      const names = rng.shuffle(NAMES.slice());
      let ni = 0;
      const nextName = () => names[(ni++) % names.length];

      const players = [];
      for (let t = 0; t < mode.teams; t++) {
        const fixed = t === 0 ? [playerBrawler] : [];
        const team = pickTeam(rng, mode.teamSize, fixed);
        team.forEach((brawlerId, k) => {
          if (t === 0 && k === 0) {
            players.push({
              name: opt.playerName || 'Du', brawlerId, level, skinId: opt.skinId || 'default', team: t,
              isLocal: true, isBot: false, skill: 0.5, trophies
            });
            return;
          }
          const botLevel = KA.util.clamp(level + rng.int(-1, 1), 1, KA.MAX_LEVEL);
          players.push({
            name: nextName(), brawlerId, level: botLevel, skinId: skinFor(rng, brawlerId), team: t,
            isLocal: false, isBot: true, skill: botSkill(rng, trophies, opt.difficulty),
            trophies: Math.max(0, trophies + rng.int(-120, 120))
          });
        });
      }

      /* Schwierigkeit anwenden: Verbuendete (Team 0 ohne Spieler) staerker, Gegner schwaecher */
      const k = Math.max(0, 1 - trophies / TUNE.easeTrophies);
      const sd = modeId === 'showdown' ? TUNE.showdownCut : 0;
      if (k > 0 || sd > 0) {
        for (const p of players) {
          if (!p.isBot) continue;
          const ally = p.team === 0 && modeId !== 'showdown';
          if (ally) p.skill = KA.util.clamp(p.skill + TUNE.allyBoost * k, TUNE.minSkill, TUNE.maxSkill);
          else {
            p.skill = KA.util.clamp(p.skill - TUNE.enemyCut * k - sd, TUNE.minSkill, TUNE.maxSkill);
            if (k > TUNE.levelCutAt) p.level = Math.max(1, p.level - TUNE.enemyLevelCut);
          }
        }
      }

      return {
        mode: modeId,
        mapId: map.id,
        seed: opt.seed == null ? (Math.floor(Math.random() * 2147483646) + 1) : opt.seed,
        players
      };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
