/* Krawall Arena - Bildschirme (Besitzer: H5).
 * Jeder Bildschirm ist eine render(root, params)-Funktion, die in ein leeres div zeichnet (ui.js verwaltet den Stapel).
 * Lobby: 3D-Figur liegt auf dem WebGL-Canvas darunter, die Mitte ist transparent und dreht per Ziehen.
 * Fehlt eine Abhaengigkeit anderer Module (Portraets, Karten, Figur), gibt es einen Ersatz statt eines Fehlers. */
(function () {
  'use strict';
  const KA = window.KA, UI = KA.UI;
  const h = UI.el;
  const S = () => KA.Save.data;
  const fmt = n => KA.util.fmt(n);
  const B = id => KA.BRAWLERS[id];
  const rarityOf = id => KA.RARITIES[B(id).rarity] || { color: '#8fd3ff', name: '' };
  const modeDef = id => (KA.Modes && KA.Modes[id]) || { id, name: id, desc: '', icon: 'play', color: '#3f8dff' };
  const maps = () => KA.MAP_LIST || [];
  const mapsFor = modeId => maps().filter(m => m.mode === modeId);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  /* ---------- gemeinsame Helfer ---------- */

  /* Portraet (H4) oder Ersatz mit Kaempferfarben */
  function portrait(id, cls, skin) {
    const b = B(id);
    const sk = skin || (S().brawlers[id] ? S().brawlers[id].skin : 'default');
    let src = null;
    try { src = KA.Portraits && KA.Portraits.get ? KA.Portraits.get(id, sk) : null; } catch (e) { src = null; }
    if (src) return h('img', { class: 'portrait ' + (cls || ''), src, alt: b.name, draggable: 'false' });
    return h('div', { class: 'portrait portrait-fallback ' + (cls || ''), style: { background: `radial-gradient(circle at 50% 30%, ${b.color2} 0%, ${b.color} 80%)` } },
      h('span', { class: 'pf-letter', text: b.name.charAt(0) }));
  }

  /* Figur auf dem Canvas darunter per Ziehen drehen */
  function dragRotate(el) {
    let id = null, last = null;
    el.addEventListener('pointerdown', e => {
      id = e.pointerId;
      last = KA.viewport.toStage(e.clientX, e.clientY);
      try { el.setPointerCapture(id); } catch (err) { /* egal */ }
    });
    el.addEventListener('pointermove', e => {
      if (id === null || e.pointerId !== id) return;
      const p = KA.viewport.toStage(e.clientX, e.clientY);
      const dx = p.x - last.x;
      last = p;
      /* MenuScene.rotate erwartet Radiant: die Geste in UI-Einheiten messen, damit das Drehen auf jedem Geraet gleich schnell ist */
      if (dx) UI.menuScene('rotate', dx / Math.max(1, KA.viewport.u) * 0.045);
    });
    const end = e => { if (e.pointerId === id) id = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /* Zahl hochzaehlen (Ergebnis). Stoppt, sobald das Element nicht mehr im Dokument ist. */
  function countUp(el, from, to, ms, render, tick) {
    const t0 = performance.now();
    let last = -1e9;
    const step = now => {
      if (!el.isConnected) return;
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      el.textContent = render(Math.round(from + (to - from) * e));
      if (tick && t < 1 && now - last > 90) { last = now; tick(); }
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* Kartenvorschau aus den Zeichen von KA.MAPS, gezeichnet auf ein Canvas, einmal pro Karte gecacht */
  const THEME = {
    desert: { floor: '#e9c77b', wall: '#a8643a', edge: '#6b3d22', bush: '#7fbf4a', water: '#3fb6e8', crate: '#c98b3e' },
    forest: { floor: '#6fbf5a', wall: '#5a4a2e', edge: '#2e2415', bush: '#2f8f3c', water: '#3fa0d8', crate: '#8a6a3a' },
    ice:    { floor: '#c9ecff', wall: '#7aa6c8', edge: '#4d7896', bush: '#8fd9b6', water: '#5fb8ff', crate: '#9fc4e0' },
    city:   { floor: '#9aa3ad', wall: '#5b6470', edge: '#353b44', bush: '#6fbf6a', water: '#4aa6d6', crate: '#b07d4a' }
  };
  const MARK = { G: '#33d6ff', K: '#d976ff', O: '#ffffff', S: '#f4f1ff', T: '#f4f1ff', P: '#ffd23a', a: '#3f8dff', b: '#ff4b4b', 1: '#3f8dff', 2: '#ff4b4b' };
  const previewCache = {};
  /* Karte quer gedreht (90 Grad): die hochkant gebauten Karten passen so in die Vorschau-Kacheln */
  function drawMap(map) {
    try {
      const rows = map.rows || [], H = rows.length;
      const W = rows.reduce((m, r) => Math.max(m, r.length), 0);
      if (!H || !W) return null;
      const t = 8, c = document.createElement('canvas');
      c.width = H * t; c.height = W * t;
      const g = c.getContext('2d');
      const th = THEME[map.theme] || THEME.desert;
      g.fillStyle = th.floor;
      g.fillRect(0, 0, c.width, c.height);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const ch = (rows[y] || '')[x] || '#';
          let col = null;
          if (ch === '#' || ch === 'C') col = ch === 'C' ? th.crate : th.wall;
          else if (ch === 'X') col = th.edge;
          else if (ch === 'B') col = th.bush;
          else if (ch === 'W') col = th.water;
          else if (MARK[ch]) col = MARK[ch];
          if (!col) continue;
          const px = (H - 1 - y) * t, py = x * t;
          g.fillStyle = col;
          if (MARK[ch] && ch !== '#') { g.beginPath(); g.arc(px + t / 2, py + t / 2, t * 0.42, 0, Math.PI * 2); g.fill(); }
          else g.fillRect(px, py, t, t);
        }
      }
      return c.toDataURL('image/png');
    } catch (e) { return null; }
  }
  function mapPreview(map, cls) {
    const wrap = h('div', { class: 'map-prev ' + (cls || ''), 'data-theme': map ? map.theme : null });
    if (!map) { wrap.appendChild(h('div', { class: 'map-rand', text: '?' })); return wrap; }
    if (!(map.id in previewCache)) previewCache[map.id] = drawMap(map);
    const url = previewCache[map.id];
    if (url) wrap.appendChild(h('img', { src: url, alt: map.name, draggable: 'false' }));
    return wrap;
  }

  /* Belohnungs-Chips fuer Quests und Pfad */
  function rewardChips(r) {
    const out = [];
    if (r.coins) out.push(UI.chip('coin', r.coins, 'chip-sm'));
    if (r.gems) out.push(UI.chip('juwel', r.gems, 'chip-sm'));
    if (r.pp) out.push(UI.chip('powerpoint', r.pp, 'chip-sm'));
    if (r.crates) out.push(UI.chip('box', r.crates, 'chip-sm'));
    return h('div', { class: 'rewards' }, out);
  }

  function timeToMidnight() {
    const end = new Date(); end.setHours(24, 0, 0, 0);
    const ms = Math.max(0, end - Date.now());
    const hh = Math.floor(ms / 3600000), mm = Math.floor((ms % 3600000) / 60000);
    return hh + ' h ' + String(mm).padStart(2, '0') + ' min';
  }

  function notEnough(need, what) { return 'Dir fehlen noch ' + fmt(need) + ' ' + what; }

  /* Kompakte Zahlen fuer enge Stellen: 5200 -> "5,2 K", 400000 -> "400 K" */
  const short1 = x => (x >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10).replace('.', ','));
  const compact = n => n >= 1e6 ? short1(n / 1e6) + ' Mio' : n >= 1e3 ? short1(n / 1e3) + ' K' : fmt(n);
  const dec = x => x.toFixed(x % 1 ? 1 : 0).replace('.', ',');

  /* Belohnung als Liste aus Symbol, Menge und Name (Pfad, Ergebnis, Lobby) */
  function rewardParts(r, short) {
    const out = [];
    if (r.coins) out.push({ icon: 'coin', amount: '+' + fmt(r.coins), name: 'Münzen' });
    if (r.gems) out.push({ icon: 'juwel', amount: '+' + r.gems, name: r.gems === 1 ? 'Juwel' : 'Juwelen' });
    if (r.pp) out.push({ icon: 'powerpoint', amount: '+' + r.pp, name: short ? 'PP' : 'Power-Punkte' });
    if (r.crates) out.push({ icon: 'box', amount: r.crates + 'x', name: r.crates === 1 ? 'Kiste' : 'Kisten' });
    return out;
  }
  const rewardIcon = r => (r.crates ? 'box' : r.gems ? 'juwel' : r.pp ? 'powerpoint' : 'coin');
  const rewardText = r => rewardParts(r).map(p => p.amount + ' ' + p.name).join(', ');

  /* ---------- Lobby ---------- */
  function cycleBrawler(dir) {
    const d = S();
    const ids = KA.BRAWLER_ORDER.filter(id => d.brawlers[id].unlocked);
    const i = Math.max(0, ids.indexOf(d.selected));
    d.selected = ids[(i + dir + ids.length) % ids.length];
    KA.Save.save();
    UI.sfx('uiTap');
    UI.refresh();
  }

  UI.register('lobby', {
    title: 'Lobby',
    render(root) {
      const d = S(), sel = d.selected, bd = d.brawlers[sel], def = B(sel);
      root.classList.add('lobby');
      KA.Quests.refresh();
      const mapObj = maps().find(m => m.id === d.selectedMap) || null;
      const modeObj = modeDef(d.selectedMode);
      const total = KA.Save.totalTrophies();
      UI.menuScene('show', { brawlerId: sel, skinId: bd.skin, view: 'lobby' });

      const profile = UI.button({ cls: 'profile-btn', label: 'Profil', onTap: () => UI.show('profile') },
        portrait(sel, 'mini'), h('span', { class: 'profile-name', text: d.name }));
      const chips = h('div', { class: 'top-chips' },
        h('button', { class: 'chip-btn', onclick: () => UI.show('road') }, UI.chip('trophy', total, 'chip-trophy')),
        h('button', { class: 'chip-btn', onclick: () => UI.show('shop') }, UI.chip('coin', d.coins, 'chip-coin')),
        h('button', { class: 'chip-btn', onclick: () => UI.show('shop') }, UI.chip('juwel', d.gems, 'chip-gem')));
      const settingsBtn = UI.button({ cls: 'round grey', icon: 'settings', label: 'Einstellungen', onTap: () => UI.show('settings') });
      const top = h('div', { class: 'lobby-top' }, profile, chips, settingsBtn);

      const navBtn = (icon, text, screen, n) => {
        const b = UI.button({ cls: 'nav-btn', icon, text, onTap: () => UI.show(screen) });
        UI.badge(b, n || 0);
        return b;
      };


      /* Naechste Pfadbelohnung als Balken: zieht ins naechste Match. Liegt unter der Navigation, nicht ueber der Figur. */
      const road = KA.Progress.roadState();
      const next = road.find(s => !s.reached);
      const ready = KA.Progress.roadClaimable();
      const prevAt = road.filter(s => s.reached).slice(-1)[0];
      const from = prevAt ? prevAt.at : 0;
      /* Ein Element: Pfad-Knopf und Fortschritt zusammen, mit Abzeichen fuer abholbare Stufen */
      const roadBar = h('button', { class: 'lobby-road' + (ready ? ' ready' : ''), onclick: () => UI.show('road') },
        h('span', { class: 'lr-top' }, UI.icon('road', 'lr-ico'),
          h('span', { class: 'lr-l', text: ready ? 'Abholen!' : 'Pfad' })),
        UI.bar(next ? (total - from) / (next.at - from) : 1, 'lr-bar'),
        h('span', { class: 'lr-reward', text: next ? 'bei ' + fmt(next.at) + ' · ' + rewardText(next.reward) : 'Pfad geschafft!' }));

      UI.badge(roadBar, KA.Progress.roadClaimable());
      const nav = h('div', { class: 'lobby-nav' },
        navBtn('shop', 'Shop', 'shop', (KA.Shop.giftAvailable() ? 1 : 0) + (d.shop.crates > 0 ? 1 : 0)),
        navBtn('shield', 'Kämpfer', 'brawlers', 0),
        navBtn('quest', 'Quests', 'quests', KA.Quests.claimable()),
        roadBar);

      const center = h('div', { class: 'lobby-center drag-area' });
      dragRotate(center);
      const plate = h('div', { class: 'brawler-plate' },
        UI.button({ cls: 'round small flip', icon: 'chevron', label: 'Vorheriger Kämpfer', onTap: () => cycleBrawler(-1) }),
        h('div', { class: 'plate-info', onclick: () => UI.show('brawler', { id: sel }) },
          h('div', { class: 'plate-name', text: def.name }),
          h('div', { class: 'plate-sub', text: 'Stufe ' + bd.level + ' · ' + fmt(bd.trophies) + ' Trophäen' })),
        UI.button({ cls: 'round small', icon: 'chevron', label: 'Nächster Kämpfer', onTap: () => cycleBrawler(1) }));
      const hint = h('div', { class: 'lobby-hint', text: 'Ziehen zum Drehen · Namen antippen für Details' });
      center.append(plate, hint);

      const modeCard = h('button', { class: 'mode-card', onclick: () => UI.show('modes') },
        mapPreview(mapObj, 'mode-map'),
        h('div', { class: 'mode-info' },
          h('div', { class: 'mode-kicker', text: 'Modus wählen' }),
          h('div', { class: 'mode-name', text: modeObj.name }),
          h('div', { class: 'mode-map-name', text: mapObj ? mapObj.name : 'Zufallskarte' })));
      const play = UI.button({ cls: 'krawall', text: 'KRAWALL!', sound: 'go', onTap: () => {
        if (KA.App && KA.App.startMatch) KA.App.startMatch({ mode: d.selectedMode, mapId: d.selectedMap, brawlerId: sel });
      } });
      const right = h('div', { class: 'lobby-right' }, modeCard, play);

      root.append(top, nav, center, right);
      if (!d.tutorial.done) setTimeout(() => { if (UI.current && UI.current.id === 'lobby' && !d.tutorial.done) tutorial(0); }, 400);
    }
  });

  /* ---------- Steuerungs-Erklaerung beim ersten Start ---------- */
  function tutorial(step) {
    const steps = [
      { icon: 'hand', title: 'Bewegen', text: 'Links auf den Bildschirm tippen und ziehen: Dein Kämpfer läuft in die Richtung.' },
      { icon: 'attack', title: 'Schießen', text: 'Rechts tippen schießt automatisch auf den nächsten Gegner. Ziehen zielt genauer, loslassen feuert.' },
      { icon: 'super', title: 'Super und Krawall', text: 'Angriffe laden das Super auf. Am PC: WASD bewegt, Leertaste schießt, E ist das Super, Q das Gadget.' }
    ];
    const s = steps[step];
    let advancing = false;
    const done = () => { S().tutorial.done = true; KA.Save.save(); };
    const actions = h('div', { class: 'dialog-btns' });
    const body = h('div', { class: 'tut' },
      h('div', { class: 'tut-ico', html: KA.Icons.svg(s.icon) }),
      h('h3', { class: 'tut-title', text: s.title }),
      h('p', { class: 'dialog-text', text: s.text }),
      h('div', { class: 'tut-dots' }, steps.map((_, i) => h('i', { class: i === step ? 'on' : '' }))),
      actions);
    /* Zurueck-Taste beendet die Erklaerung wie Ueberspringen; nur das Weiterblaettern zaehlt nicht als erledigt */
    UI.modal({ body, wide: true, dismiss: false, onClose: () => { if (!advancing) done(); } });
    actions.append(
      UI.button({ text: 'Überspringen', cls: 'grey', onTap: () => { done(); UI.closeModal(); } }),
      UI.button({ text: step < steps.length - 1 ? 'Weiter' : 'Los geht\'s!', cls: 'green primary', onTap: () => {
        if (step < steps.length - 1) { advancing = true; UI.closeModal(); tutorial(step + 1); }
        else { done(); UI.closeModal(); }
      } }));
  }

  /* ---------- Kaempfer-Raster ---------- */
  UI.register('brawlers', {
    title: 'Kämpfer',
    render(root) {
      const d = S(), ids = KA.BRAWLER_ORDER;
      const owned = ids.filter(id => d.brawlers[id].unlocked).length;
      root.appendChild(UI.frame('Kämpfer', { right: [UI.chip('user', owned + ' / ' + ids.length, 'chip-sm')] }));
      root.appendChild(h('div', { class: 'scroll-y brawler-grid' }, ids.map(id => {
        const bd = d.brawlers[id], def = B(id), rar = rarityOf(id), lock = !bd.unlocked;
        const at = KA.Progress.unlockAt(id);
        const left = Math.max(0, at - d.stats.matches);
        return h('button', {
          class: 'bcard' + (lock ? ' locked' : '') + (id === d.selected ? ' sel' : ''),
          style: { '--rar': rar.color },
          onclick: () => UI.show('brawler', { id })
        },
          h('span', { class: 'bcard-rar', text: rar.name }),
          portrait(id, 'bcard-img' + (lock ? ' gray' : '')),
          h('span', { class: 'bcard-name', text: def.name }),
          lock
            ? h('span', { class: 'bcard-req', text: 'Frei nach ' + plural(at, 'Match', 'Matches') })
            : h('span', { class: 'bcard-meta' },
              h('span', { class: 'lvl', text: 'Stufe ' + bd.level }),
              h('span', { class: 'tro' }, UI.icon('trophy', 'mini-ico'), h('span', { text: fmt(bd.trophies) }))),
          lock ? h('div', { class: 'bcard-prog' }, UI.bar(d.stats.matches / Math.max(1, at), 'bcard-bar'),
            h('span', { class: 'bcard-left', text: 'noch ' + left }))
            : null);
      })));
    }
  });

  /* ---------- Kaempfer-Detail ---------- */
  UI.register('brawler', {
    title: 'Kämpfer',
    render(root, p) {
      const d = S(), id = p.id || d.selected, bd = d.brawlers[id], def = B(id), rar = rarityOf(id);
      const mul = KA.levelMul(bd.level), cost = KA.Progress.upgradeCost(bd.level);
      root.classList.add('detail');
      UI.menuScene('show', { brawlerId: id, skinId: bd.skin, view: 'detail' });
      const isSel = d.selected === id;
      root.appendChild(UI.frame(def.name, {
        right: [UI.button({ text: isSel ? 'Gewählt' : 'Wählen', icon: isSel ? 'check' : null, cls: 'green', soft: isSel, disabled: isSel || !bd.unlocked, onTap: () => {
          d.selected = id; KA.Save.save(); UI.sfx('reward'); UI.toast(def.name + ' ist dein Kämpfer'); UI.refresh();
        } })]
      }));

      const figure = h('div', { class: 'detail-figure drag-area' });
      dragRotate(figure);
      figure.appendChild(h('div', { class: 'detail-tag' },
        h('span', { class: 'tag light', style: { background: rar.color }, text: rar.name }),
        h('span', { class: 'tag dark', text: def.role })));

      /* Werte: Multi-Treffer als "N x Schaden", Summe fuer die Balken */
      const dmg = v => Math.round(v * mul);
      const hits = a => (a.count && a.count > 1 ? a.count + ' x ' + fmt(dmg(a.damage)) : fmt(dmg(a.damage)));
      const total = a => (a.count || 1) * dmg(a.damage);
      const reload = def.attack.reload || 1.5;
      const stat = (label, ratio, txt) => h('div', { class: 'stat' },
        h('span', { class: 'stat-l', text: label }), UI.bar(ratio, 'stat-bar'), h('span', { class: 'stat-v', text: txt }));
      /* Super-Zeile je nach Art: Schaden, Heilung oder Dauer (Knolle heilt, Zack tarnt) */
      const sp = def.super;
      const superRow = sp.damage != null ? stat('Super-Schaden', total(sp) / 4200, hits(sp))
        : sp.heal != null ? stat('Super-Heilung', dmg(sp.heal) / 4000, fmt(dmg(sp.heal)))
          : sp.time != null ? stat(sp.kind === 'cloak' ? 'Super-Tarnung' : 'Super-Dauer', sp.time / 6, dec(sp.time) + ' s')
            : null;
      const stats = h('div', { class: 'panel stats' },
        stat('Leben', def.hp * mul / 7000, fmt(dmg(def.hp))),
        stat('Schaden', total(def.attack) / 2200, hits(def.attack)),
        superRow,
        stat('Reichweite', def.attack.range / 12, dec(def.attack.range) + ' Felder'),
        stat('Nachladen', KA.util.clamp((3 - reload) / 2.4, 0.05, 1), dec(reload) + ' s'),
        stat('Tempo', def.speed / 3.2, dec(def.speed)));

      const ability = (title, a, lockLevel, cls) => {
        const locked = lockLevel && bd.level < lockLevel;
        return h('div', { class: 'ability ' + cls + (locked ? ' locked' : '') },
          h('div', { class: 'ability-head' }, h('span', { class: 'ability-kind', text: title }), h('span', { class: 'ability-name', text: a.name })),
          h('p', { class: 'ability-desc', text: locked ? 'Ab Stufe ' + lockLevel + ' freigeschaltet.' : a.desc }));
      };
      const abilities = h('div', { class: 'abilities' },
        ability('Angriff', def.attack, 0, 'att'),
        ability('Super', def.super, 0, 'sup'),
        ability('Gadget', def.gadget, KA.GADGET_LEVEL, 'gad'),
        ability('Sternkraft', def.star, KA.STAR_LEVEL, 'star'));

      /* Kinder als Liste, damit kein leerer Eintrag als Text "null" im Panel landet */
      let upgKids;
      if (!bd.unlocked) {
        upgKids = [h('p', { class: 'dialog-text', text: 'Wird frei nach ' + plural(Math.max(1, KA.Progress.unlockAt(id) - d.stats.matches), 'Match', 'Matches') + '.' })];
      } else if (!cost) {
        upgKids = [h('p', { class: 'dialog-text', text: 'Maximale Stufe erreicht.' })];
      } else {
        const short = bd.pp < cost.pp ? notEnough(cost.pp - bd.pp, 'Power-Punkte') : d.coins < cost.coins ? notEnough(cost.coins - d.coins, 'Münzen') : null;
        upgKids = [
          h('div', { class: 'upg-head' }, h('span', { text: 'Stufe ' + bd.level + ' / ' + KA.MAX_LEVEL }), h('span', { text: 'Power-Punkte ' + fmt(bd.pp) + ' / ' + fmt(cost.pp) })),
          UI.bar(bd.pp / cost.pp, 'upg-bar'),
          UI.button({ cls: 'green' + (short ? ' off' : ''), text: 'Stufe ' + (bd.level + 1) + ' · ' + cost.coins + ' Münzen', onTap: () => {
            if (short) { UI.sfx('uiError'); UI.toast(short); return; }
            const r = KA.Progress.upgrade(id);
            if (r.ok) { UI.sfx('levelUp'); UI.toast(def.name + ' ist jetzt Stufe ' + r.level); UI.refresh(); }
          } }),
          short ? h('p', { class: 'upg-note', text: short }) : null
        ];
      }
      const upg = h('div', { class: 'panel upg' }, upgKids);

      const skinList = h('div', { class: 'scroll-x skins' }, (KA.SKINS && KA.SKINS[id] || []).map(s => {
        const owned = bd.skins.includes(s.id), on = bd.skin === s.id;
        return h('button', { class: 'skin-card' + (on ? ' on' : '') + (owned ? '' : ' locked'), onclick: () => {
          if (!bd.unlocked) { UI.sfx('uiError'); UI.toast(def.name + ' ist noch gesperrt'); return; }
          if (owned) {
            KA.Shop.equipSkin(id, s.id); UI.sfx('uiTap'); UI.menuScene('show', { brawlerId: id, skinId: s.id, view: 'detail' }); UI.refresh();
          } else {
            UI.confirm('Skin kaufen?', s.name + ' für ' + fmt(KA.Shop.priceOf(id, s.id)) + ' Juwelen', 'Kaufen', () => {
              const r = KA.Shop.buySkin(id, s.id);
              if (r.ok) { UI.sfx('uiBuy'); UI.toast(s.name + ' gekauft'); UI.menuScene('show', { brawlerId: id, skinId: s.id, view: 'detail' }); UI.refresh(); }
              else if (r.reason === 'gems') { UI.sfx('uiError'); UI.toast(notEnough(r.need, 'Juwelen')); }
            });
          }
        } },
          portrait(id, 'skin-img', s.id),
          h('span', { class: 'skin-name', text: s.name }),
          on ? h('span', { class: 'skin-state', text: 'Aktiv' })
            : owned ? h('span', { class: 'skin-state', text: 'Besitz' })
            : h('span', { class: 'skin-state price' }, UI.icon('juwel', 'mini-ico'), h('span', { text: fmt(KA.Shop.priceOf(id, s.id)) })));
      }));

      const info = h('div', { class: 'detail-info scroll-y' },
        h('div', { class: 'detail-title' }, h('h2', { text: def.name }), h('span', { class: 'detail-sub', text: def.title })),
        h('p', { class: 'detail-desc', text: def.desc }),
        stats, upg,
        h('h3', { class: 'sec', text: 'Fähigkeiten' }), abilities,
        h('h3', { class: 'sec', text: 'Skins' }), skinList);
      root.appendChild(h('div', { class: 'detail-body' }, figure, info));
    }
  });

  /* ---------- Modi und Karten ---------- */
  UI.register('modes', {
    title: 'Modus',
    render(root, p) {
      const d = S(), modes = KA.MODE_ORDER || ['gemgrab'];
      let cur = modeDef(p.mode || d.selectedMode).id;
      root.appendChild(UI.frame('Modus wählen'));
      const list = h('div', { class: 'scroll-y mode-list' });
      const pane = h('div', { class: 'mode-pane' });
      root.appendChild(h('div', { class: 'modes-body' }, list, pane));

      const draw = () => {
        list.innerHTML = '';
        modes.forEach(id => {
          const m = modeDef(id);
          list.appendChild(h('button', { class: 'mode-item' + (id === cur ? ' on' : ''), style: { '--mc': m.color || '#3f8dff' }, onclick: () => {
            cur = id; d.selectedMode = id; d.selectedMap = null; KA.Save.save(); UI.sfx('uiTap'); draw();
          } },
            h('span', { class: 'mode-item-ico', html: KA.Icons.svg(m.icon || 'play') }),
            h('span', { class: 'mode-item-name', text: m.name })));
        });
        const m = modeDef(cur), ms = mapsFor(cur);
        pane.innerHTML = '';
        pane.append(
          h('div', { class: 'mode-head' }, h('span', { class: 'mode-head-ico', html: KA.Icons.svg(m.icon || 'play') }),
            h('div', {}, h('h2', { text: m.name }), h('p', { class: 'dialog-text', text: m.desc || '' }))),
          h('h3', { class: 'sec', text: 'Karte' }));
        const grid = h('div', { class: 'scroll-x map-row' });
        const opts = [{ id: null, name: 'Zufällig', theme: null }].concat(ms);
        if (!ms.length) grid.appendChild(h('p', { class: 'dialog-text', text: 'Für diesen Modus sind noch keine Karten geladen.' }));
        opts.forEach(map => {
          const on = (map.id || null) === (d.selectedMap || null) && (!map.id || d.selectedMode === cur);
          grid.appendChild(h('button', { class: 'map-card' + (on ? ' on' : ''), onclick: () => {
            d.selectedMode = cur; d.selectedMap = map.id; KA.Save.save(); UI.sfx('uiTap'); draw();
          } }, mapPreview(map.id ? map : null, 'map-card-img'), h('span', { class: 'map-card-name', text: map.name })));
        });
        pane.appendChild(grid);
      };
      draw();
    }
  });

  /* ---------- Shop ---------- */
  function drawText(x) {
    switch (x.kind) {
      case 'coins': return { icon: 'coin', title: '+' + fmt(x.amount) + ' Münzen' };
      case 'gems': return { icon: 'juwel', title: '+' + fmt(x.amount) + ' Juwelen' };
      case 'pp': return { icon: 'powerpoint', title: '+' + x.amount + ' PP für ' + B(x.brawlerId).name };
      case 'skin': return { icon: 'sparkle', title: 'Skin: ' + x.name, sub: B(x.brawlerId).name };
      case 'brawler': return { icon: 'crown', title: B(x.brawlerId).name + ' ist frei!' };
      default: return { icon: 'coin', title: 'Überraschung' };
    }
  }

  /* Kiste oeffnen: Schuettel-Animation, dann die drei Funde nacheinander */
  function openCrateModal(payment) {
    const d = S();
    if (payment === 'coins' && d.coins < KA.Shop.CRATE_PRICE.coins) { UI.sfx('uiError'); return UI.toast(notEnough(KA.Shop.CRATE_PRICE.coins - d.coins, 'Münzen')); }
    if (payment === 'gems' && d.gems < KA.Shop.CRATE_PRICE.gems) { UI.sfx('uiError'); return UI.toast(notEnough(KA.Shop.CRATE_PRICE.gems - d.gems, 'Juwelen')); }
    const draws = KA.Shop.openCrate(payment);
    if (!draws) { UI.sfx('uiError'); return UI.toast('Keine Kiste im Vorrat'); }
    UI.sfx('boxOpen');
    const chest = h('div', { class: 'crate-chest shake', html: KA.Icons.svg('box') });
    const cards = h('div', { class: 'crate-cards' });
    const actions = h('div', { class: 'dialog-btns' });
    UI.modal({
      title: 'Krawallkiste', wide: true, dismiss: false,
      body: h('div', { class: 'crate-wrap' }, chest, cards, actions),
      onClose: () => UI.refresh()
    });
    draws.forEach((x, i) => {
      setTimeout(() => {
        if (!chest.isConnected) return;
        chest.classList.remove('shake');
        chest.classList.add('open');
        const t = drawText(x);
        cards.appendChild(h('div', { class: 'draw kind-' + x.kind }, UI.icon(t.icon, 'draw-ico'),
          h('div', { class: 'draw-txt' }, h('b', { text: t.title }), t.sub ? h('span', { text: t.sub }) : null)));
        UI.sfx('reward');
        UI.vibrate(10);
      }, 900 + i * 420);
    });
    setTimeout(() => {
      if (actions.isConnected) actions.appendChild(UI.button({ text: 'Super!', cls: 'green primary', onTap: () => UI.closeModal() }));
    }, 900 + draws.length * 420 + 200);
  }

  UI.register('shop', {
    title: 'Shop',
    render(root, p) {
      const d = S(), tab = p.tab || 'offers';
      root.appendChild(UI.frame('Shop', { right: [UI.chip('coin', d.coins, 'chip-sm'), UI.chip('juwel', d.gems, 'chip-sm')] }));
      const tabs = h('div', { class: 'tabs' },
        UI.button({ text: 'Angebote', cls: 'tab' + (tab === 'offers' ? ' on' : ''), onTap: () => UI.show('shop', { tab: 'offers' }, { replace: true }) }),
        UI.button({ text: 'Skins', cls: 'tab' + (tab === 'skins' ? ' on' : ''), onTap: () => UI.show('shop', { tab: 'skins' }, { replace: true }) }));
      root.appendChild(tabs);
      const body = h('div', { class: 'scroll-y shop-body' });
      root.appendChild(body);
      if (tab === 'skins') return skinsTab(body);

      /* Tagesgeschenk */
      const gift = KA.Shop.giftAvailable();
      body.appendChild(h('div', { class: 'panel gift' + (gift ? ' ready' : '') },
        h('div', { class: 'gift-ico', html: KA.Icons.svg('gift') }),
        h('div', { class: 'gift-txt' }, h('b', { text: 'Tagesgeschenk' }),
          h('span', { text: gift ? 'Eine Krawallkiste gratis.' : 'Morgen gibt es das nächste. Noch ' + timeToMidnight() + '.' })),
        UI.button({ text: gift ? 'Abholen' : 'Abgeholt', cls: gift ? 'green' : 'grey off', disabled: !gift, onTap: () => {
          if (KA.Shop.claimGift()) { UI.sfx('reward'); UI.toast('Kiste im Vorrat'); UI.refresh(); }
        } })));

      /* Krawallkiste */
      const crates = d.shop.crates;
      body.appendChild(h('div', { class: 'panel crate-card' },
        h('div', { class: 'crate-ico', html: KA.Icons.svg('box') }),
        h('div', { class: 'crate-info' },
          h('b', { text: 'Krawallkiste' }),
          h('span', { text: 'Drei Funde pro Kiste. Die Chancen stehen unten.' }),
          h('div', { class: 'crate-btns' },
            UI.button({ text: 'Mit Münzen ' + KA.Shop.CRATE_PRICE.coins, icon: 'coin', cls: 'blue', onTap: () => openCrateModal('coins') }),
            UI.button({ text: 'Mit Juwelen ' + KA.Shop.CRATE_PRICE.gems, icon: 'juwel', cls: 'purple', onTap: () => openCrateModal('gems') }),
            crates > 0 ? UI.button({ text: 'Öffnen (' + crates + ')', cls: 'green primary', onTap: () => openCrateModal('free') }) : null))));
      body.appendChild(h('div', { class: 'odds' }, h('h3', { class: 'sec', text: 'Chancen pro Fund' }),
        h('div', { class: 'odds-grid' }, KA.Shop.CHANCES.map(c => h('div', { class: 'odd' }, h('b', { text: c.p + ' %' }), h('span', { text: c.label }))))));

      /* Tagesangebote */
      body.appendChild(h('h3', { class: 'sec', text: 'Tagesangebote · heute 20 % günstiger' }));
      const offers = KA.Shop.dailyOffers();
      body.appendChild(h('div', { class: 'offers' }, offers.map(o => {
        const owned = KA.Shop.owns(o.brawlerId, o.skinId), locked = !d.brawlers[o.brawlerId].unlocked;
        return h('div', { class: 'offer' + (owned ? ' owned' : '') },
          portrait(o.brawlerId, 'offer-img', o.skinId),
          h('div', { class: 'offer-txt' }, h('b', { text: o.name }), h('span', { text: B(o.brawlerId).name })),
          owned ? h('span', { class: 'tag dark', text: 'Besitzt du' })
            : UI.button({ cls: 'purple' + (locked ? ' off' : ''), disabled: locked, onTap: () => buyOffer(o) },
              h('span', { class: 'old-price', text: fmt(o.oldPrice) }), UI.icon('juwel', 'mini-ico'), h('span', { text: fmt(o.price) })));
      })));
      if (!offers.length) body.appendChild(h('p', { class: 'dialog-text', text: 'Heute gibt es keine Skin-Angebote.' }));
    }
  });

  function buyOffer(o) {
    if (!S().brawlers[o.brawlerId].unlocked) return UI.toast(B(o.brawlerId).name + ' ist noch gesperrt');
    UI.confirm('Skin kaufen?', o.name + ' für ' + fmt(o.price) + ' Juwelen', 'Kaufen', () => {
      const r = KA.Shop.buySkin(o.brawlerId, o.skinId);
      if (r.ok) { UI.sfx('uiBuy'); UI.toast(o.name + ' gekauft'); UI.refresh(); }
      else if (r.reason === 'gems') { UI.sfx('uiError'); UI.toast(notEnough(r.need, 'Juwelen')); }
    });
  }

  function skinsTab(body) {
    const d = S();
    const list = [];
    (KA.BRAWLER_ORDER || []).forEach(id => {
      if (!d.brawlers[id] || !d.brawlers[id].unlocked) return;
      ((KA.SKINS && KA.SKINS[id]) || []).forEach(sk => list.push({ brawlerId: id, skin: sk }));
    });
    if (!list.length) { body.appendChild(h('p', { class: 'dialog-text', text: 'Noch keine Skins verfügbar.' })); return; }
    body.appendChild(h('div', { class: 'skin-grid' }, list.map(e => {
      const owned = KA.Shop.owns(e.brawlerId, e.skin.id), on = d.brawlers[e.brawlerId].skin === e.skin.id;
      return h('button', { class: 'skin-tile' + (on ? ' on' : ''), onclick: () => {
        if (owned) { KA.Shop.equipSkin(e.brawlerId, e.skin.id); UI.sfx('uiTap'); UI.refresh(); }
        else buyOffer({ brawlerId: e.brawlerId, skinId: e.skin.id, name: e.skin.name, price: KA.Shop.priceOf(e.brawlerId, e.skin.id), oldPrice: e.skin.price });
      } },
        portrait(e.brawlerId, 'tile-img', e.skin.id),
        h('b', { text: e.skin.name }),
        h('span', { text: B(e.brawlerId).name }),
        owned ? h('span', { class: 'tag green', text: on ? 'Aktiv' : 'Besitz' })
          : h('span', { class: 'tag purple' }, UI.icon('juwel', 'mini-ico'), h('span', { text: fmt(KA.Shop.priceOf(e.brawlerId, e.skin.id)) })));
    })));
  }

  /* ---------- Trophaenpfad ---------- */
  /* Alle abholbaren Stufen auf einmal. Die Summe steht in der Meldung. */
  function claimRoadList(list) {
    const sum = { coins: 0, gems: 0, pp: 0, crates: 0 };
    list.forEach(s => {
      const r = KA.Progress.claimRoad(s.n);
      if (r) Object.keys(sum).forEach(k => { sum[k] += r[k] || 0; });
    });
    UI.sfx('reward');
    UI.toast('Abgeholt: ' + rewardText(sum));
    UI.refresh();
  }

  UI.register('road', {
    title: 'Pfad',
    render(root) {
      const st = KA.Progress.roadState(), total = KA.Save.totalTrophies();
      const next = st.find(s => !s.reached);
      const ready = st.filter(s => s.reached && !s.claimed);
      const cur = ready[0] || next || st[st.length - 1];
      const prev = st.filter(s => s.reached).slice(-1)[0];
      const from = prev ? prev.at : 0;
      root.appendChild(UI.frame('Trophäenpfad', {
        right: [
          ready.length ? UI.button({ text: 'Alles abholen (' + ready.length + ')', cls: 'green primary', onTap: () => claimRoadList(ready) }) : null,
          UI.chip('trophy', total, 'chip-sm')]
      }));
      root.appendChild(h('div', { class: 'road-info' },
        h('span', { class: 'road-info-t', text: next ? 'Nächste Stufe bei ' + fmt(next.at) + ' · noch ' + fmt(next.at - total) : 'Alle Stufen erreicht!' }),
        UI.bar(next ? (total - from) / (next.at - from) : 1, 'road-bar')));

      /* Pfad oben, Belohnungskarten unten: jede Stufe zeigt Menge und Name */
      const spacing = 17, n = st.length, W = n * spacing + 14, H = 76, CARD_Y = 42;
      const x = i => 10 + i * spacing;
      const y = i => 20 + 9 * Math.sin(i * 0.8);
      const track = h('div', { class: 'scroll-x road-track' });
      const inner = h('div', { class: 'road-inner', style: { width: `calc(var(--u) * ${W})`, height: `calc(var(--u) * ${H})` } });
      const d = st.map((_, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(i).toFixed(2)).join(' ');
      inner.innerHTML = `<svg class="road-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" class="road-line-d"/><path d="${d}" class="road-line"/></svg>`;

      st.forEach((s, i) => {
        const px = x(i), py = y(i);
        const icon = rewardIcon(s.reward);
        const claim = () => {
          if (!s.reached) return UI.toast('Noch ' + fmt(s.at - total) + ' Trophäen bis zu dieser Stufe');
          claimRoadList([s]);
        };
        const node = h('button', {
          class: 'road-node ' + (s.claimed ? 'claimed' : s.reached ? 'reached' : 'locked') + (s === cur ? ' cur' : ''),
          style: { left: `calc(var(--u) * ${(px - 4.5).toFixed(2)})`, top: `calc(var(--u) * ${(py - 4.5).toFixed(2)})` },
          onclick: () => (s.claimed ? UI.toast('Stufe ' + s.n + ' ist schon abgeholt') : claim())
        }, UI.icon(s.claimed ? 'check' : icon, 'node-ico'));
        const label = h('span', { class: 'road-label', style: { left: `calc(var(--u) * ${(px - 6).toFixed(2)})`, top: `calc(var(--u) * ${(py - 10).toFixed(2)})` }, text: fmt(s.at) });
        const card = h('div', {
          class: 'rcard ' + (s.claimed ? 'claimed' : s.reached ? 'reached' : 'locked') + (s === cur ? ' cur' : ''),
          style: { left: `calc(var(--u) * ${(px - 7).toFixed(2)})`, top: `calc(var(--u) * ${CARD_Y})` }
        },
          h('span', { class: 'rc-step', text: 'Stufe ' + s.n }),
          UI.icon(icon, 'rc-ico'),
          h('div', { class: 'rc-lines' }, rewardParts(s.reward, true).map(p => h('div', { class: 'rc-line' }, h('b', { text: p.amount }), h('span', { text: p.name })))),
          s.claimed ? UI.icon('check', 'rc-check')
            : s.reached ? UI.button({ text: 'Abholen', cls: 'green primary rc-btn', onTap: claim })
              : h('span', { class: 'rc-need', text: 'ab ' + fmt(s.at) }));
        inner.append(node, label, card);
      });
      track.appendChild(inner);
      root.appendChild(track);
      /* Beim Neuzeichnen (z. B. nach Abholen) bleibt die Position stehen */
      if (!UI.keepScroll) requestAnimationFrame(() => {
        const idx = cur ? cur.n - 1 : 0;
        track.scrollLeft = Math.max(0, (x(idx) - 22) * KA.viewport.u);
      });
    }
  });

  /* ---------- Quests ---------- */
  function questCard(q) {
    const done = q.progress >= q.target;
    return h('div', { class: 'qcard' + (done ? ' done' : '') + (q.claimed ? ' claimed' : '') },
      h('div', { class: 'qcard-title', text: q.title }),
      UI.bar(q.progress / q.target, 'qcard-bar'),
      h('div', { class: 'qcard-foot' },
        h('span', { class: 'qcard-prog', text: fmt(q.progress) + ' / ' + fmt(q.target) }),
        rewardChips(q.reward),
        q.claimed ? h('span', { class: 'tag green', text: 'Abgeholt' })
          : done ? UI.button({ text: 'Abholen', cls: 'green primary', onTap: () => {
            const r = KA.Quests.claim(q.uid);
            if (r) { UI.sfx('reward'); UI.toast('Belohnung abgeholt'); UI.refresh(); }
          } })
            : null));
  }

  UI.register('quests', {
    title: 'Quests',
    render(root) {
      const list = KA.Quests.refresh();
      root.appendChild(UI.frame('Quests', { right: [h('span', { class: 'tag dark', text: 'Neue Tagesquests in ' + timeToMidnight() })] }));
      root.appendChild(h('div', { class: 'quests-body' },
        h('div', { class: 'qcol' }, h('h3', { class: 'sec', text: 'Heute' }), h('div', { class: 'qlist' }, list.filter(q => q.kind === 'daily').map(questCard))),
        h('div', { class: 'qcol' }, h('h3', { class: 'sec', text: 'Langzeit' }), h('div', { class: 'qlist' }, list.filter(q => q.kind === 'long').map(questCard)))));
    }
  });

  /* ---------- Profil ---------- */
  UI.register('profile', {
    title: 'Profil',
    render(root) {
      const d = S(), s = d.stats;
      const winRate = s.matches ? Math.round(s.wins / s.matches * 100) : 0;
      const best = KA.BRAWLER_ORDER.reduce((a, id) => (d.brawlers[id].highest > (d.brawlers[a] ? d.brawlers[a].highest : 0) ? id : a), null);
      const input = h('input', { class: 'text-in', type: 'text', maxlength: 14, value: d.name, 'aria-label': 'Name' });
      root.appendChild(UI.frame('Profil'));
      const stat = (label, val) => h('div', { class: 'pstat' }, h('span', { text: label }), h('b', { text: val }));
      root.appendChild(h('div', { class: 'scroll-y profile-body' },
        h('div', { class: 'panel name-box' },
          portrait(d.selected, 'profile-img'),
          h('div', { class: 'name-edit' },
            h('label', { class: 'sec', text: 'Dein Name' }),
            h('div', { class: 'name-row' }, input,
              UI.button({ text: 'Speichern', cls: 'green', onTap: () => {
                d.name = (input.value || '').trim().slice(0, 14) || 'Spieler';
                KA.Save.save(); UI.sfx('reward'); UI.toast('Name gespeichert'); UI.refresh();
              } })))),
        h('div', { class: 'panel pstats' },
          stat('Gesamt-Trophäen', fmt(KA.Save.totalTrophies())),
          stat('Matches', fmt(s.matches)),
          stat('Siege', fmt(s.wins) + ' (' + winRate + ' %)'),
          stat('Niederlagen', fmt(s.losses)),
          stat('Besiegt', fmt(s.kills)),
          stat('Schaden', fmt(s.damage)),
          stat('Heilung', fmt(s.healing)),
          stat('MVP', fmt(s.mvp)),
          stat('Top 3 im Krawall', fmt(s.top3)),
          stat('Kisten geöffnet', fmt(s.crates)),
          stat('Kämpfer frei', KA.BRAWLER_ORDER.filter(id => d.brawlers[id].unlocked).length + ' / ' + KA.BRAWLER_ORDER.length),
          stat('Bester Kämpfer', best ? B(best).name + ' (' + fmt(d.brawlers[best].highest) + ')' : '–'))));
      input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
    }
  });

  /* ---------- Einstellungen ---------- */
  function applyAudio() {
    const st = S().settings;
    try { if (KA.Audio && KA.Audio.setVolumes) KA.Audio.setVolumes({ music: st.music, sfx: st.sfx }); } catch (e) { /* egal */ }
  }

  UI.register('settings', {
    title: 'Einstellungen',
    render(root) {
      const st = S().settings;
      const save = () => KA.Save.save();
      root.appendChild(UI.frame('Einstellungen'));

      const toggle = (label, key, onChange) => h('div', { class: 'row' },
        h('span', { class: 'row-l', text: label }),
        h('button', { class: 'toggle' + (st[key] ? ' on' : ''), role: 'switch', 'aria-checked': st[key] ? 'true' : 'false', onclick: () => {
          st[key] = !st[key]; save(); UI.sfx('uiTap'); if (onChange) onChange(st[key]); UI.refresh();
        } }, h('i')));
      /* Eigener Regler mit Zeigerereignissen: der eingebaute range-Regler laesst sich im gedrehten Hochformat nicht ziehen */
      const slider = (label, key) => {
        const sl = h('div', { class: 'slider', role: 'slider', 'aria-label': label });
        const track = h('div', { class: 'slider-track' });
        const knob = h('div', { class: 'slider-knob' });
        const val = h('span', { class: 'slider-val' });
        sl.append(track, knob);
        const show = () => { knob.style.left = (st[key] * 100).toFixed(1) + '%'; val.textContent = Math.round(st[key] * 100) + ' %'; };
        /* Bruchteil entlang der Reglerachse, auch wenn die Buehne gedreht ist */
        const fracOf = e => {
          const r = sl.getBoundingClientRect();
          const p = KA.viewport.toStage(e.clientX, e.clientY);
          const q = KA.viewport.toStage(r.left, r.top);
          const len = KA.viewport.rotated ? r.height : r.width;
          return len > 0 ? (p.x - q.x) / len : 0;
        };
        const setTo = f => { st[key] = Math.round(KA.util.clamp(f, 0, 1) * 20) / 20; save(); applyAudio(); show(); };
        let id = null;
        sl.addEventListener('pointerdown', e => { id = e.pointerId; try { sl.setPointerCapture(id); } catch (err) { /* egal */ } setTo(fracOf(e)); });
        sl.addEventListener('pointermove', e => { if (id !== null && e.pointerId === id) setTo(fracOf(e)); });
        const end = e => { if (id !== null && e.pointerId === id) { id = null; UI.sfx('uiTap'); } };
        sl.addEventListener('pointerup', end);
        sl.addEventListener('pointercancel', end);
        show();
        return h('div', { class: 'row' }, h('span', { class: 'row-l', text: label }), h('div', { class: 'slider-wrap' }, sl, val));
      };
      const quality = h('div', { class: 'row' },
        h('span', { class: 'row-l', text: 'Grafik' }),
        h('div', { class: 'seg' }, [['auto', 'Auto'], ['low', 'Niedrig'], ['mid', 'Mittel'], ['high', 'Hoch']].map(([v, t]) =>
          h('button', { class: st.quality === v ? 'on' : '', onclick: () => {
            st.quality = v; save();
            try { if (KA.Gfx && KA.Gfx.setQuality) KA.Gfx.setQuality(v); } catch (e) { /* egal */ }
            UI.sfx('uiTap'); UI.refresh();
          } }, t))));

      const panel = h('div', { class: 'panel settings' },
        slider('Musik', 'music'), slider('Effekte', 'sfx'), quality,
        toggle('Vibration', 'haptics'),
        toggle('Linkshänder', 'leftHanded', on => { try { if (KA.Input && KA.Input.setLeftHanded) KA.Input.setLeftHanded(on); } catch (e) { /* egal */ } }),
        toggle('Vollbild beim Start', 'fullscreen'),
        toggle('FPS anzeigen', 'showFps'));

      const storage = KA.Save.persistent ? null
        : h('p', { class: 'warn', text: 'Speicher nicht verfügbar: Der Fortschritt bleibt nur bis zum Schließen der App.' });
      const reset = UI.button({ text: 'Spielstand löschen', icon: 'trash', cls: 'red', onTap: () => {
        UI.confirm('Alles löschen?', 'Kämpfer, Trophäen, Münzen und Skins sind dann weg. Das lässt sich nicht rückgängig machen.', 'Löschen', () => {
          KA.Save.reset(); applyAudio(); UI.toast('Spielstand gelöscht'); UI.show('lobby', {}, { replace: true });
        });
      } });
      root.appendChild(h('div', { class: 'scroll-y settings-body' }, panel, storage, h('div', { class: 'settings-foot' }, reset)));
    }
  });

  /* ---------- Ergebnis ---------- */
  UI.register('result', {
    title: 'Ergebnis',
    render(root, s) {
      if (!s || !s.outcome) { UI.show('lobby', {}, { replace: true }); return; }
      const d = S();
      const win = s.outcome === 'win', draw = s.outcome === 'draw';
      const place = s.showdown ? (s.rank === 1 ? 'Sieger!' : 'Platz ' + s.rank) : null;
      const title = place || (win ? 'Sieg!' : draw ? 'Unentschieden' : 'Niederlage');
      const tone = win || (s.showdown && s.rank <= 3) ? 'win' : draw ? 'draw' : 'lose';
      root.classList.add('result', 'tone-' + tone);
      const skin = d.brawlers[s.brawlerId] ? d.brawlers[s.brawlerId].skin : 'default';
      const showOwn = () => { UI.menuScene('show', { brawlerId: s.brawlerId, skinId: skin, view: 'detail' }); if (win) UI.menuScene('celebrate'); };
      showOwn();
      /* Zeitversetzte Schritte laufen nur, solange dieser Bildschirm offen ist */
      const later = (ms, fn) => setTimeout(() => { if (root.isConnected) fn(); }, ms);

      const figure = h('div', { class: 'result-figure drag-area' });
      dragRotate(figure);

      /* Belohnungen erscheinen nacheinander: Pop-in, Zaehlen, Zaehlton bei Muenzen */
      const delta = s.trophiesDelta;
      const trophyV = h('b', { class: 'rw-v', text: '0' });
      const coinV = h('b', { class: 'rw-v', text: '0' });
      const ppV = h('b', { class: 'rw-v', text: '0' });
      const gemV = h('b', { class: 'rw-v', text: '0' });
      const cell = (ico, v, label, cls) => h('div', { class: 'rw ' + (cls || '') }, UI.icon(ico, 'rw-ico'), v, h('span', { class: 'rw-l', text: label }));
      const cells = [
        { el: cell('trophy', trophyV, 'Trophäen ' + B(s.brawlerId).name, delta >= 0 ? 'good' : 'bad'), v: trophyV, to: Math.abs(delta), render: x => (delta < 0 ? '-' : '+') + x },
        { el: cell('coin', coinV, 'Münzen'), v: coinV, to: s.coins, render: x => '+' + fmt(x), tick: true },
        { el: cell('powerpoint', ppV, 'Power-Punkte'), v: ppV, to: s.powerPoints, render: x => '+' + fmt(x) }
      ];
      if (s.gems) cells.push({ el: cell('juwel', gemV, 'Juwelen'), v: gemV, to: s.gems, render: x => '+' + x });
      const rewards = h('div', { class: 'rewards-grid' }, cells.map(c => c.el));
      cells.forEach((c, i) => {
        later(260 + i * 340, () => {
          c.el.classList.add('in');
          UI.sfx('reward');
          countUp(c.v, 0, c.to, 620, c.render, c.tick ? () => UI.sfx('coin') : null);
        });
      });

      /* Quests: Balken waechst, Werte kompakt */
      const qStart = 260 + cells.length * 340 + 200;
      const qRows = (s.quests || []).map((q, i) => {
        const bar = UI.bar(q.before / q.target, 'rq-bar');
        const val = h('span', { class: 'rq-p', text: compact(q.before) + ' / ' + compact(q.target) });
        const row = h('div', { class: 'rq' + (q.done ? ' done' : '') }, h('span', { class: 'rq-t', text: q.title }), bar, val);
        later(qStart + i * 280, () => {
          row.classList.add('in');
          later(90, () => { bar.firstChild.style.width = Math.min(100, q.after / q.target * 100).toFixed(1) + '%'; val.textContent = compact(q.after) + ' / ' + compact(q.target); });
        });
        return row;
      });
      const quests = qRows.length ? h('div', { class: 'rquests' }, qRows) : null;

      const players = h('div', { class: 'scroll-y team' }, (s.players || []).map(p => h('div', { class: 'trow' + (p.isLocal ? ' me' : '') + (p.team === 1 ? ' foe' : '') },
        s.showdown ? h('span', { class: 'trank', text: '#' + (p.rank || '–') }) : h('span', { class: 'tdot', style: { background: KA.TEAM_COLORS[p.team === 1 ? 1 : 0] } }),
        h('span', { class: 'tname', text: p.name }),
        p.isMvp ? h('span', { class: 'tag gold', text: 'MVP' }) : null,
        h('span', { class: 'tbr', text: B(p.brawlerId) ? B(p.brawlerId).name : '' }),
        h('span', { class: 'tk', text: fmt(p.stats.kills) + ' KO' }),
        h('span', { class: 'tdmg', text: compact(p.stats.damage) }))));

      const notes = [];
      if (s.isMvp) notes.push(h('div', { class: 'note gold' }, UI.icon('star', 'mini-ico'), h('span', { text: 'MVP dieses Matches' })));

      const again = UI.button({ text: 'Nochmal', icon: 'refresh', cls: 'green', onTap: () => {
        if (KA.App && KA.App.startMatch) KA.App.startMatch({ mode: s.mode, mapId: S().selectedMode === s.mode ? S().selectedMap : null, brawlerId: s.brawlerId });
      } });
      const next = UI.button({ text: 'Weiter', icon: 'home', cls: 'yellow primary', onTap: () => { if (KA.App && KA.App.toMenu) KA.App.toMenu(); } });

      const panel = h('div', { class: 'result-panel' },
        h('div', { class: 'result-title', text: title }),
        rewards, notes, quests,
        h('h3', { class: 'sec', text: s.showdown ? 'Platzierungen' : 'Teams' }), players,
        h('div', { class: 'result-btns' }, again, next));
      root.appendChild(h('div', { class: 'result-body' }, figure, panel));

      /* Grosse Momente: neuer Kaempfer mit eigener Figur, neue Pfadstufe. Nacheinander, antippbar. */
      const moments = [];
      (s.unlocked || []).forEach(id => moments.push({ kind: 'brawler', id }));
      (s.roadNew || []).forEach(n => moments.push({ kind: 'road', n }));
      const showMoment = idx => {
        if (idx >= moments.length) { showOwn(); return; }
        const m = moments[idx];
        let box;
        let closed = false;
        const close = () => { if (closed) return; closed = true; if (box && box.isConnected) box.remove(); later(260, () => showMoment(idx + 1)); };
        if (m.kind === 'brawler') {
          const b = B(m.id), rar = rarityOf(m.id);
          UI.menuScene('show', { brawlerId: m.id, skinId: 'default', view: 'detail' });
          UI.menuScene('celebrate');
          UI.sfx('levelUp');
          box = h('div', { class: 'moment', onclick: close },
            h('div', { class: 'moment-card', style: { '--rar': rar.color } },
              h('div', { class: 'moment-kicker', text: 'Neuer Kämpfer!' }),
              h('div', { class: 'moment-name', text: b.name }),
              h('div', { class: 'moment-sub', text: b.title + ' · ' + rar.name }),
              h('p', { class: 'moment-desc', text: b.desc }),
              UI.button({ text: 'Super!', cls: 'green primary', onTap: close })));
        } else {
          const st = KA.Progress.ROAD.find(r => r.n === m.n);
          UI.menuScene('celebrate');
          UI.sfx('levelUp');
          box = h('div', { class: 'moment', onclick: close },
            h('div', { class: 'moment-card road' },
              h('div', { class: 'moment-kicker', text: 'Trophäenpfad' }),
              h('div', { class: 'moment-name', text: 'Stufe ' + m.n }),
              h('div', { class: 'moment-sub', text: 'Belohnung zum Abholen: ' + rewardText(st.reward) }),
              UI.button({ text: 'Super!', cls: 'green primary', onTap: close })));
        }
        root.appendChild(box);
        later(3800, close);
      };
      if (moments.length) later(qStart + qRows.length * 280 + 500, () => showMoment(0));
    }
  });
})();
