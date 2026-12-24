/* Krawall Arena - Spielstand (Besitzer: H5).
 * KA.Save.data ist der einzige Speicher des Fortschritts. localStorage ist optional: faellt es aus
 * (privates Fenster, volle Quote, WebView ohne DOM-Storage), bleibt der Stand im Speicher bis zum Schliessen
 * und KA.Save.persistent ist false. Der Lade-Pfad repariert kaputte oder alte Daten, statt zu werfen. */
(function () {
  'use strict';
  const KA = window.KA;
  const KEY = 'krawall-arena.save';
  const VERSION = 2;
  /* Zaehler, die im Spielstand unter stats liegen */
  const STAT_KEYS = ['matches', 'wins', 'losses', 'draws', 'kills', 'deaths', 'damage', 'healing', 'gemsPicked', 'goals', 'mvp', 'top3', 'crates'];

  let memText = null;   // letzter geschriebener Stand (Fallback, falls localStorage ausfaellt)

  const num = (v, def, min, max) => { v = Number(v); return isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : def; };
  const flt = (v, def, min, max) => { v = Number(v); return isFinite(v) ? Math.min(max, Math.max(min, v)) : def; };
  const bool = (v, def) => typeof v === 'boolean' ? v : def;
  const str = (v, def, max) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : def;
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};

  /* Gueltige Skin-IDs eines Kaempfers aus KA.SKINS (H4). Ohne Daten bleibt nur 'default'. */
  function skinIds(brawlerId) {
    const list = KA.SKINS && KA.SKINS[brawlerId];
    const ids = Array.isArray(list) ? list.map(s => s && s.id).filter(Boolean) : [];
    return ids.length ? ids : ['default'];
  }

  function cleanBrawler(id, raw) {
    raw = obj(raw);
    const valid = skinIds(id);
    const skins = (Array.isArray(raw.skins) ? raw.skins : []).filter(s => valid.includes(s));
    if (!skins.includes('default')) skins.unshift('default');
    const skin = valid.includes(raw.skin) && skins.includes(raw.skin) ? raw.skin : 'default';
    const b = {
      unlocked: bool(raw.unlocked, id === 'vega'),
      level: num(raw.level, 1, 1, KA.MAX_LEVEL || 11),
      pp: num(raw.pp, 0, 0, 999999),
      trophies: num(raw.trophies, 0, 0, 999999),
      highest: num(raw.highest, 0, 0, 999999),
      skin,
      skins: [...new Set(skins)]
    };
    b.highest = Math.max(b.highest, b.trophies);
    if (id === 'vega') b.unlocked = true;   // Vega ist immer frei
    return b;
  }

  function cleanSettings(raw) {
    raw = obj(raw);
    return {
      music: flt(raw.music, 0.6, 0, 1),
      sfx: flt(raw.sfx, 0.8, 0, 1),
      quality: ['auto', 'low', 'mid', 'high'].includes(raw.quality) ? raw.quality : 'auto',
      haptics: bool(raw.haptics, true),
      leftHanded: bool(raw.leftHanded, false),
      fullscreen: bool(raw.fullscreen, true),
      showFps: bool(raw.showFps, false)
    };
  }

  function cleanStats(raw) {
    raw = obj(raw);
    const s = {};
    STAT_KEYS.forEach(k => { s[k] = num(raw[k], 0, 0, 1e9); });
    return s;
  }

  function defaults() {
    const brawlers = {};
    (KA.BRAWLER_ORDER || ['vega']).forEach(id => { brawlers[id] = cleanBrawler(id, null); });
    return {
      v: VERSION,
      name: 'Spieler',
      coins: 0,
      gems: 0,
      selected: 'vega',
      selectedMode: 'gemgrab',
      selectedMap: null,
      brawlers,
      settings: cleanSettings(null),
      road: { claimed: [] },
      quests: [],
      shop: { giftDay: '', crates: 0 },
      stats: cleanStats(null),
      tutorial: { done: false, step: 0 },
      created: Date.now()
    };
  }

  /* Repariert jeden Stand. Alte Versionen (v fehlt oder < 2) werden hier auf den aktuellen Aufbau gebracht:
   * fehlende Felder bekommen Grundwerte, falsche Typen werden verworfen, unbekannte Felder fallen weg. */
  function sanitize(raw) {
    raw = obj(raw);
    const brawlers = {};
    const rawBrawlers = obj(raw.brawlers);
    (KA.BRAWLER_ORDER || ['vega']).forEach(id => { brawlers[id] = cleanBrawler(id, rawBrawlers[id]); });
    let selectedMode = str(raw.selectedMode, 'gemgrab', 20);
    if (KA.MODE_ORDER && !KA.MODE_ORDER.includes(selectedMode)) selectedMode = KA.MODE_ORDER[0];
    const selected = brawlers[raw.selected] && brawlers[raw.selected].unlocked ? raw.selected : 'vega';
    const road = obj(raw.road);
    const claimed = Array.isArray(road.claimed) ? road.claimed.map(n => num(n, -1, -1, 999)).filter(n => n >= 0) : [];
    const shop = obj(raw.shop);
    const tut = obj(raw.tutorial);
    return {
      v: VERSION,
      name: str(raw.name, 'Spieler', 14),
      coins: num(raw.coins, 0, 0, 1e9),
      gems: num(raw.gems, 0, 0, 1e9),
      selected,
      selectedMode,
      selectedMap: typeof raw.selectedMap === 'string' ? raw.selectedMap.slice(0, 40) : null,
      brawlers,
      settings: cleanSettings(raw.settings),
      road: { claimed: [...new Set(claimed)] },
      quests: Array.isArray(raw.quests) ? raw.quests.filter(q => q && typeof q === 'object').slice(0, 12) : [],
      shop: { giftDay: str(shop.giftDay, '', 12), crates: num(shop.crates, 0, 0, 99) },
      stats: cleanStats(raw.stats),
      tutorial: { done: bool(tut.done, false), step: num(tut.step, 0, 0, 9) },
      created: num(raw.created, Date.now(), 0, 9e15)
    };
  }

  /* Prueft, ob localStorage schreibbar ist (WebView ohne DOM-Storage wirft hier) */
  function probeStorage() {
    try {
      localStorage.setItem(KEY + '.probe', '1');
      localStorage.removeItem(KEY + '.probe');
      return true;
    } catch (e) { return false; }
  }

  const Save = KA.Save = {
    data: null,
    persistent: true,
    broken: false,                 // true, wenn beim Laden ein defekter Stand gefunden und gesichert wurde
    STAT_KEYS,
    VERSION,

    defaults,

    /* Liest den Stand und schreibt ihn bereinigt zurueck */
    load() {
      let src = null, raw = null;
      try { src = localStorage.getItem(KEY); } catch (e) { src = null; }
      if (src == null) src = memText;
      if (src) {
        try { raw = JSON.parse(src); }
        catch (e) {
          // Defekten Stand sichern, damit nichts verloren geht, dann mit Grundwerten starten
          try { localStorage.setItem(KEY + '.defekt', src); } catch (e2) { /* egal */ }
          Save.broken = true;
          raw = null;
          console.warn('[KA] Spielstand war defekt, Neustart mit Grundwerten');
        }
      }
      Save.data = sanitize(raw);
      Save.persistent = probeStorage();
      Save.save();
      return Save.data;
    },

    save() {
      if (!Save.data) return false;
      const out = JSON.stringify(Save.data);
      memText = out;
      try { localStorage.setItem(KEY, out); return true; }
      catch (e) { Save.persistent = false; return false; }
    },

    /* Alles zuruecksetzen (Einstellungen-Dialog, nach Rueckfrage) */
    reset() {
      Save.data = defaults();
      Save.save();
      KA.emit('save:reset');
      return Save.data;
    },

    /* Summe aller Kaempfer-Trophaeen = Gesamt-Trophaeen fuer den Trophaenpfad */
    totalTrophies() {
      const b = Save.data && Save.data.brawlers || {};
      return Object.values(b).reduce((s, x) => s + (x.trophies || 0), 0);
    },

    brawler(id) { return Save.data.brawlers[id] || Save.data.brawlers.vega; }
  };
})();
