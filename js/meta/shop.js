/* Krawall Arena - Shop (Besitzer: H5). Nur Spielwaehrung: Muenzen und Juwelen. KEIN Echtgeld.
 * Tagesangebote sind pro Kalendertag deterministisch. Krawallkisten zeigen ihre Chancen offen.
 * Skins kommen aus KA.SKINS (H4), Kaempfer aus KA.BRAWLER_ORDER. Fehlt etwas, gibt es einen Ersatz. */
(function () {
  'use strict';
  const KA = window.KA;

  const CRATE_PRICE = { coins: 150, gems: 25 };
  const OFFER_DISCOUNT = 0.8;     // Tagesangebote kosten 80 % des Preises
  const DRAWS_PER_CRATE = 3;      // jede Kiste hat drei Funde

  /* Chancen pro Fund in Prozent. Ist ein Fund nicht moeglich (z. B. alle Skins besitzt), wird er ersetzt. */
  const CHANCES = [
    { kind: 'coins', p: 40, label: 'Münzen 40–120' },
    { kind: 'pp', p: 30, label: 'Power-Punkte 6–15' },
    { kind: 'gems', p: 20, label: 'Juwelen 2–6' },
    { kind: 'skin', p: 8, label: 'Skin' },
    { kind: 'brawler', p: 2, label: 'Kämpfer frei' }
  ];

  const data = () => KA.Save.data;

  function unlockedIds() { return (KA.BRAWLER_ORDER || []).filter(id => data().brawlers[id] && data().brawlers[id].unlocked); }

  /* Alle Skins mit Preis (ohne Gratis-Skins), als Liste { brawlerId, skin } */
  function allSkins() {
    const out = [];
    Object.keys(KA.SKINS || {}).forEach(brawlerId => {
      (KA.SKINS[brawlerId] || []).forEach(s => { if (s && s.id !== 'default') out.push({ brawlerId, skin: s }); });
    });
    return out;
  }

  function skinInfo(brawlerId, skinId) {
    const list = (KA.SKINS && KA.SKINS[brawlerId]) || [];
    return list.find(s => s.id === skinId) || list[0] || { id: 'default', name: 'Standard', price: 0, palette: {} };
  }

  function owns(brawlerId, skinId) {
    const b = data().brawlers[brawlerId];
    return !!b && b.skins.includes(skinId);
  }

  /* Drei Tagesangebote, deterministisch pro Tag. Gibt Eintraege mit altem und neuem Preis zurueck. */
  function dailyOffers(day) {
    day = day || KA.Progress.dayKey();
    const rng = new KA.RNG(KA.Progress.seed('shop:' + day));
    const pool = allSkins(), picks = [];
    while (picks.length < 3 && pool.length) {
      const e = pool.splice(rng.int(0, pool.length - 1), 1)[0];
      const old = e.skin.price || 0;
      picks.push({ brawlerId: e.brawlerId, skinId: e.skin.id, name: e.skin.name, oldPrice: old, price: Math.max(1, Math.round(old * OFFER_DISCOUNT)) });
    }
    return picks;
  }

  /* Preis eines Skins: Tagesangebot, sonst regulaerer Preis */
  function priceOf(brawlerId, skinId) {
    const offer = dailyOffers().find(o => o.brawlerId === brawlerId && o.skinId === skinId);
    return offer ? offer.price : skinInfo(brawlerId, skinId).price || 0;
  }

  /* Skin kaufen und gleich anlegen. Gibt { ok, reason?, need? } zurueck. */
  function buySkin(brawlerId, skinId) {
    const d = data(), b = d.brawlers[brawlerId];
    if (!b || !b.unlocked) return { ok: false, reason: 'locked' };
    if (owns(brawlerId, skinId)) { b.skin = skinId; KA.Save.save(); return { ok: true, equipped: true }; }
    const price = priceOf(brawlerId, skinId);
    if (d.gems < price) return { ok: false, reason: 'gems', need: price - d.gems };
    d.gems -= price;
    b.skins.push(skinId);
    b.skin = skinId;
    KA.Save.save();
    return { ok: true, price };
  }

  /* Skin anlegen, den man besitzt */
  function equipSkin(brawlerId, skinId) {
    const b = data().brawlers[brawlerId];
    if (!b || !owns(brawlerId, skinId)) return false;
    b.skin = skinId;
    KA.Save.save();
    return true;
  }

  function rollKind(rng) {
    const x = rng.next() * 100;
    let acc = 0;
    for (const c of CHANCES) { acc += c.p; if (x < acc) return c.kind; }
    return 'coins';
  }

  /* Ein Fund. Ist die Art nicht mehr moeglich, kommt ein Ersatz (Juwelen oder Muenzen). */
  function makeDraw(kind, rng) {
    const d = data();
    if (kind === 'coins') return { kind, amount: rng.int(40, 120) };
    if (kind === 'gems') return { kind, amount: rng.int(2, 6) };
    if (kind === 'pp') {
      const ids = unlockedIds().filter(id => d.brawlers[id].level < (KA.MAX_LEVEL || 11));
      const id = ids.length ? rng.pick(ids) : d.selected;
      return { kind, amount: rng.int(6, 15), brawlerId: id };
    }
    if (kind === 'skin') {
      const opts = allSkins().filter(e => d.brawlers[e.brawlerId] && d.brawlers[e.brawlerId].unlocked && !owns(e.brawlerId, e.skin.id));
      if (!opts.length) return { kind: 'gems', amount: 10 };
      const e = rng.pick(opts);
      return { kind, brawlerId: e.brawlerId, skinId: e.skin.id, name: e.skin.name };
    }
    if (kind === 'brawler') {
      const locked = (KA.BRAWLER_ORDER || []).filter(id => d.brawlers[id] && !d.brawlers[id].unlocked);
      if (!locked.length) return { kind: 'coins', amount: 200 };
      return { kind, brawlerId: rng.pick(locked) };
    }
    return { kind: 'coins', amount: 40 };
  }

  function applyDraw(x) {
    const d = data();
    switch (x.kind) {
      case 'coins': d.coins += x.amount; break;
      case 'gems': d.gems += x.amount; break;
      case 'pp': d.brawlers[x.brawlerId].pp += x.amount; break;
      case 'skin': { const b = d.brawlers[x.brawlerId]; if (b && !b.skins.includes(x.skinId)) b.skins.push(x.skinId); break; }
      case 'brawler': d.brawlers[x.brawlerId].unlocked = true; break;
    }
  }

  /* Kiste oeffnen. payment: 'free' (aus dem Vorrat), 'coins' oder 'gems'. Gibt die Funde zurueck oder null. */
  function openCrate(payment) {
    const d = data();
    if (payment === 'coins') {
      if (d.coins < CRATE_PRICE.coins) return null;
      d.coins -= CRATE_PRICE.coins;
    } else if (payment === 'gems') {
      if (d.gems < CRATE_PRICE.gems) return null;
      d.gems -= CRATE_PRICE.gems;
    } else {
      if (d.shop.crates <= 0) return null;
      d.shop.crates -= 1;
    }
    const rng = new KA.RNG();
    const draws = [];
    for (let i = 0; i < DRAWS_PER_CRATE; i++) {
      const x = makeDraw(rollKind(rng), rng);
      applyDraw(x);
      draws.push(x);
    }
    d.stats.crates += 1;
    KA.Save.save();
    return draws;
  }

  /* Tagesgeschenk: eine Gratis-Kiste pro Kalendertag */
  function giftAvailable() { return data().shop.giftDay !== KA.Progress.dayKey(); }
  function claimGift() {
    if (!giftAvailable()) return false;
    data().shop.giftDay = KA.Progress.dayKey();
    data().shop.crates += 1;
    KA.Save.save();
    return true;
  }

  /* Kisten im Vorrat (Tagesgeschenk, Trophaenpfad) */
  function crateCount() { return data().shop.crates; }

  KA.Shop = {
    CRATE_PRICE, CHANCES, DRAWS_PER_CRATE, OFFER_DISCOUNT,
    allSkins, skinInfo, owns, dailyOffers, priceOf, buySkin, equipSkin,
    openCrate, giftAvailable, claimGift, crateCount
  };
})();
