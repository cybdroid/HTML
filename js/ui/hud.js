/* Krawall Arena - Spiel-HUD (Besitzer: H2).
 * DOM: Punktestand, Team-Status, Killfeed, Banner, Pause. Overlay-Canvas: Namen, Lebensbalken, Munition, Super,
 * Kristalle/Wuerfel, aufsteigende Schadenszahlen, Strukturen. Gegner im Gebuesch zeigen keine Anzeigen (sim.canSee).
 * Keine Emojis: Symbole kommen aus KA.Icons. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const U = KA.util;
  const OWN = KA.TEAM_COLORS[0], FOE = KA.TEAM_COLORS[1], ME = '#4be36a', INK = '#0b0624';
  const H = KA.HUD = {};

  let hudEl = null, cv = null, ctx = null, modalRoot = null, dpr = 1;
  let els = {};
  let sim = null, localId = null, local = null, mode = null, active = false;
  let queue = [], bannerT = 0;
  let feed = [], toastT = 0, resultShown = false;
  let bundles = [];
  let chips = [];
  let pauseOpen = false, muted = false, prevVol = null;
  let scoreT = 0, now = 0;
  const cache = new Map();     // Textzwischenspeicher fuer DOM (vermeidet unnoetige Schreibzugriffe)
  const hpShown = new Map();   // Lebensbalken mit verzoegertem Schadens-Anteil
  const FT = '"KA Text", Arial, sans-serif', FD = '"KA Display", "Arial Black", sans-serif';

  /* ---------- Hilfen ---------- */
  function icon(name) {
    if (KA.Icons && KA.Icons.svg) return KA.Icons.svg(name);
    return '<span class="hud-fallback" data-ico="' + name + '"></span>';
  }
  function setHTML(el, html) {
    if (cache.get(el) === html) return;
    cache.set(el, html); el.innerHTML = html;
  }
  function setText(el, text) {
    if (cache.get(el) === text) return;
    cache.set(el, text); el.textContent = text;
  }
  function uOf() { return KA.viewport.u || 1; }
  function modeObj() {
    if (!sim) return null;
    return typeof sim.mode === 'string' ? KA.Modes[sim.mode] : sim.mode;
  }
  function unitFor(id) { return sim && sim.unitById(id); }
  function colorOf(u) {
    if (!u || !local) return '#fff';
    if (u.id === localId) return ME;
    return u.team === local.team ? OWN : FOE;
  }

  /* ---------- DOM aufbauen ---------- */
  function buildDom() {
    hudEl.innerHTML =
      '<div class="hud-top">' +
        '<div class="hud-score">' +
          '<div class="hud-side hud-own"><span class="hud-ico" data-role="own-ico"></span><span class="hud-val" data-role="own-val">0</span><span class="hud-sub" data-role="own-sub"></span></div>' +
          '<div class="hud-mid"><div class="hud-mode" data-role="mode"></div><div class="hud-time" data-role="time">0:00</div></div>' +
          '<div class="hud-side hud-foe"><span class="hud-sub" data-role="foe-sub"></span><span class="hud-val" data-role="foe-val">0</span><span class="hud-ico" data-role="foe-ico"></span></div>' +
        '</div>' +
        '<div class="hud-center"><div class="hud-ctext" data-role="ctext"></div><div class="hud-csub" data-role="csub"></div></div>' +
        '<div class="hud-progress" data-role="progress"><i></i></div>' +
        '<div class="hud-team hud-team-own" data-role="team-own"></div>' +
        '<div class="hud-team hud-team-foe" data-role="team-foe"></div>' +
        '<div class="hud-feed" data-role="feed"></div>' +
        '<div class="hud-toast" data-role="toast"></div>' +
        '<div class="hud-respawn" data-role="respawn"></div>' +
      '</div>' +
      '<div class="hud-banner" data-role="banner"><div class="hud-btext" data-role="btext"></div><div class="hud-bsub" data-role="bsub"></div></div>';
    els = {};
    hudEl.querySelectorAll('[data-role]').forEach(e => { els[e.getAttribute('data-role')] = e; });
  }

  function buildPause() {
    const host = document.getElementById('modal');
    modalRoot = document.createElement('div');
    modalRoot.className = 'hud-pauseroot';
    modalRoot.innerHTML =
      '<button class="hud-pause" data-role="pause-btn" aria-label="Pause">' + icon('pause') + '</button>' +
      '<div class="hud-pmodal" data-role="pmodal"><div class="hud-pdialog">' +
        '<div class="hud-ptitle">Pause</div>' +
        '<button class="hud-btn primary" data-act="resume">Fortsetzen</button>' +
        '<button class="hud-btn" data-act="sound" data-role="sound">Ton aus</button>' +
        '<button class="hud-btn danger" data-act="quit">Aufgeben</button>' +
      '</div></div>';
    if (host) host.appendChild(modalRoot);
    els.pauseBtn = modalRoot.querySelector('[data-role="pause-btn"]');
    els.pmodal = modalRoot.querySelector('[data-role="pmodal"]');
    els.soundBtn = modalRoot.querySelector('[data-role="sound"]');
    els.pauseBtn.addEventListener('click', () => H.openPause());
    modalRoot.querySelector('[data-act="resume"]').addEventListener('click', () => H.closePause());
    modalRoot.querySelector('[data-act="sound"]').addEventListener('click', toggleSound);
    modalRoot.querySelector('[data-act="quit"]').addEventListener('click', () => {
      H.closePause();
      if (KA.App && KA.App.quitMatch) KA.App.quitMatch();
    });
  }

  function toggleSound() {
    const s = KA.Save && KA.Save.data ? KA.Save.data.settings : { music: 0.6, sfx: 0.8 };
    if (!muted) {
      prevVol = { music: s.music, sfx: s.sfx };
      if (KA.Audio) KA.Audio.setVolumes({ music: 0, sfx: 0 });
      muted = true;
    } else {
      if (KA.Audio) KA.Audio.setVolumes(prevVol || { music: 0.6, sfx: 0.8 });
      muted = false;
    }
    els.soundBtn.textContent = muted ? 'Ton an' : 'Ton aus';
  }

  /* ---------- Lebenszyklus ---------- */
  H.init = function (h, overlay) {
    hudEl = h; cv = overlay;
    ctx = cv.getContext('2d');
    buildDom();
    buildPause();
    H.resize();
  };

  H.resize = function () {
    if (!cv) return;
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = KA.viewport.w || 1, hh = KA.viewport.h || 1;
    cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  H.start = function (s, lid, match) {
    sim = s; localId = lid; local = sim.unitById(lid);
    mode = modeObj() || (match && KA.Modes[match.mode]) || KA.Modes.gemgrab;
    active = true;
    queue = []; bannerT = 0; feed = []; toastT = 0; bundles = []; resultShown = false;
    hpShown.clear(); cache.clear(); scoreT = 0;
    if (modalRoot && !document.body.contains(modalRoot)) {
      const host = document.getElementById('modal');
      if (host) host.appendChild(modalRoot);
    }
    els.pauseBtn.classList.remove('off');
    els.pmodal.classList.remove('on');
    pauseOpen = false;
    setText(els.mode, mode.name);
    els.banner.classList.remove('show', 'quick');
    els.feed.innerHTML = '';
    buildTeams();
    els.progress.classList.remove('on');
    banner(mode.name, mode.desc, '', false);
  };

  H.stop = function () {
    active = false;
    pauseOpen = false;
    if (els.pmodal) els.pmodal.classList.remove('on');
    if (els.pauseBtn) els.pauseBtn.classList.add('off');
    if (ctx) ctx.clearRect(0, 0, KA.viewport.w || 1, KA.viewport.h || 1);
    if (els.banner) els.banner.classList.remove('show', 'quick');
    if (els.feed) els.feed.innerHTML = '';
    if (els['team-own']) els['team-own'].innerHTML = '';
    if (els['team-foe']) els['team-foe'].innerHTML = '';
    chips = [];
    sim = null; local = null; mode = null;
  };

  H.openPause = function () {
    if (!active || pauseOpen) return;
    pauseOpen = true;
    els.pmodal.classList.add('on');
    els.pauseBtn.classList.add('off');
    if (KA.App && KA.App.setPaused) KA.App.setPaused(true);
  };
  H.closePause = function () {
    if (!pauseOpen) return;
    pauseOpen = false;
    els.pmodal.classList.remove('on');
    els.pauseBtn.classList.remove('off');
    if (KA.App && KA.App.setPaused) KA.App.setPaused(false);
  };

  /* ---------- Teams (Portraets) ---------- */
  function portraitFor(u) {
    if (!KA.Portraits || !KA.Portraits.get) return null;
    try { return KA.Portraits.get(u.brawlerId, u.skinId); } catch (e) { return null; }
  }

  function buildTeams() {
    chips = [];
    els['team-own'].innerHTML = '';
    els['team-foe'].innerHTML = '';
    if (!mode || mode.teams > 2 || !local) { els['team-own'].style.display = 'none'; els['team-foe'].style.display = 'none'; return; }
    els['team-own'].style.display = ''; els['team-foe'].style.display = '';
    for (const u of sim.units) {
      const own = u.team === local.team;
      const host = own ? els['team-own'] : els['team-foe'];
      const chip = document.createElement('div');
      chip.className = 'hud-chip' + (u.id === localId ? ' me' : '');
      chip.innerHTML = '<img class="hud-port" alt=""><div class="hud-hp"><i></i></div>';
      host.appendChild(chip);
      const img = chip.querySelector('img');
      const src = portraitFor(u);
      if (src) img.src = src; else img.style.background = u.def && u.def.color ? u.def.color : '#2a1a5e';
      chips.push({ id: u.id, el: chip, img, bar: chip.querySelector('.hud-hp i'), dead: false, tries: 0, nextTry: 0 });
    }
  }

  function updateChips() {
    for (const c of chips) {
      const u = unitFor(c.id);
      if (!u) continue;
      const f = U.clamp(u.hp / u.maxHp, 0, 1);
      c.bar.style.transform = 'scaleX(' + f.toFixed(3) + ')';
      if (!u.alive !== c.dead) { c.dead = !u.alive; c.el.classList.toggle('dead', c.dead); }
      if (!c.img.getAttribute('src') && c.tries < 40 && now >= c.nextTry) {
        const src = portraitFor(u);
        if (src) c.img.src = src;
        c.tries++; c.nextTry = now + 1;
      }
    }
  }

  /* ---------- Punktestand, Timer, Modus-Anzeige ---------- */
  function updateScore() {
    if (!sim || !mode) return;
    const h = mode.hud ? mode.hud(sim, local) : null;
    if (h) {
      if (h.left) {
        setHTML(els['own-ico'], icon(h.left.icon));
        setText(els['own-val'], String(h.left.value));
        setText(els['own-sub'], h.left.sub || '');
        els['own-val'].style.color = '#fff';
      } else { setText(els['own-val'], ''); setText(els['own-sub'], ''); }
      if (h.right) {
        setHTML(els['foe-ico'], icon(h.right.icon));
        setText(els['foe-val'], String(h.right.value));
        setText(els['foe-sub'], h.right.sub || '');
      } else { setText(els['foe-val'], ''); setText(els['foe-sub'], ''); }
      if (h.center) {
        setText(els.ctext, h.center.text || '');
        setText(els.csub, h.center.sub || '');
      } else { setText(els.ctext, ''); setText(els.csub, ''); }
      if (h.progress && typeof h.progress.value === 'number') {
        els.progress.classList.add('on');
        const fill = els.progress.querySelector('i');
        fill.style.transform = 'scaleX(' + U.clamp(h.progress.value, 0, 1).toFixed(3) + ')';
        fill.style.background = h.progress.team === local.team ? 'linear-gradient(#7fe39a,#2fb35a)' : 'linear-gradient(#ff9a9a,#c63a3a)';
      } else els.progress.classList.remove('on');
    }
    const t = sim.timeLeft || 0;
    setText(els.time, U.fmtTime(t));
    els.time.classList.toggle('low', t > 0 && t <= 10);
    // Respawn-Anzeige
    if (local) {
      let txt = '';
      if (!local.alive) txt = mode.respawn ? 'Wieder da in ' + Math.max(1, Math.ceil(local.respawnT || 0)) + ' s' : 'Ausgeschieden';
      setText(els.respawn, txt);
      els.respawn.classList.toggle('on', !!txt);
    }
  }

  /* ---------- Banner, Toast, Killfeed ---------- */
  function banner(text, sub, cls, quick) {
    queue.push({ text, sub, cls, quick });
    if (bannerT <= 0) nextBanner();
  }
  function nextBanner() {
    const b = queue.shift();
    if (!b) { bannerT = 0; return; }
    setText(els.btext, b.text);
    setText(els.bsub, b.sub || '');
    els.banner.className = 'hud-banner ' + (b.cls || '');
    void els.banner.offsetWidth;
    els.banner.classList.add(b.quick ? 'quick' : 'show');
    bannerT = b.quick ? 0.95 : 1.65;
  }
  function toast(text) {
    setText(els.toast, text);
    els.toast.classList.add('on');
    toastT = 2.2;
  }
  function addFeed(ev) {
    const v = unitFor(ev.unitId), k = unitFor(ev.killerId);
    if (!v) return;
    const line = document.createElement('div');
    line.className = 'hud-feed-line' + (k && k.team === (local && local.team) ? ' own' : '');
    const killer = k ? '<span class="k">' + U.esc(k.name) + '</span>' : '';
    line.innerHTML = killer + (killer ? ' <span class="hud-x">' + icon('sword') + '</span> ' : '') + '<span class="v">' + U.esc(v.name) + '</span>';
    els.feed.appendChild(line);
    feed.push({ el: line, t: 4.5 });
    while (feed.length > 4) { const old = feed.shift(); old.el.remove(); }
  }

  /* ---------- Ereignisse ---------- */
  function addBundle(targetId, x, y, amount, heal) {
    if (!(amount > 0)) return;
    for (const b of bundles) {
      if (b.target === targetId && b.heal === heal && now - b.t < 0.45) { b.amount += amount; b.t = now - 0.0; return; }
    }
    bundles.push({ target: targetId, x, y, amount, heal, t: now });
    if (bundles.length > 36) bundles.shift();
  }

  H.handleEvents = function (events) {
    if (!active || !events) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'announce': {
          const cls = ev.team === local.team ? 'blue' : ev.team == null ? '' : 'red';
          if (ev.big) banner(ev.text, '', cls, false); else toast(ev.text);
          break;
        }
        case 'countdown':
          banner(ev.n > 0 ? String(ev.n) : 'Krawall!', '', ev.n > 0 ? '' : 'green', true);
          break;
        case 'death':
          addFeed(ev);
          break;
        case 'damage':
          addBundle(ev.targetId, ev.x, ev.y, ev.amount, false);
          break;
        case 'heal':
          addBundle(ev.targetId, ev.x, ev.y, ev.amount, true);
          break;
        case 'superReady':
          if (ev.unitId === localId) toast('Super bereit!');
          break;
        case 'modeCountdown':
          break;
        default: break;
      }
    }
    if (sim && sim.result && !resultShown) showResult();
  };

  function showResult() {
    resultShown = true;
    const r = sim.result;
    const placed = r.placements ? r.placements[localId] : null;
    let text, cls;
    if (placed === 1 || (!r.placements && r.winnerTeam === local.team)) { text = 'SIEG!'; cls = 'green'; }
    else if (r.winnerTeam === -1 && !placed) { text = 'UNENTSCHIEDEN'; cls = ''; }
    else if (placed) { text = 'Platz ' + placed; cls = 'red'; }
    else { text = 'NIEDERLAGE'; cls = 'red'; }
    banner(text, '', cls, false);
  }

  /* ---------- Overlay-Zeichnung ---------- */
  function drawLabelBar(u, x, y, uu) {
    const w = uu * 11, hgt = uu * 1.5;
    const f = U.clamp(u.hp / u.maxHp, 0, 1);
    let shown = hpShown.get(u.id);
    if (shown == null) shown = f;
    shown = shown > f ? Math.max(f, shown - 0.012) : f;
    hpShown.set(u.id, shown);
    const bx = x - w / 2, by = y;
    ctx.fillStyle = INK;
    ctx.fillRect(bx - uu * 0.4, by - uu * 0.4, w + uu * 0.8, hgt + uu * 0.8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx, by, w * shown, hgt);
    ctx.fillStyle = colorOf(u);
    ctx.fillRect(bx, by, w * f, hgt);
    return { bx, by, w, hgt };
  }

  function drawOverlay(alpha) {
    if (!ctx || !sim || !local) return;
    const R = KA.Renderer;
    if (!R || !R.project) return;
    const W = KA.viewport.w || 1, Hh = KA.viewport.h || 1;
    ctx.clearRect(0, 0, W, Hh);
    const uu = uOf();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '900 ' + Math.round(uu * 2.5) + 'px ' + FT;

    for (const u of sim.units) {
      if (!u.alive) continue;
      const x = u.px + (u.x - u.px) * alpha, y = u.py + (u.y - u.py) * alpha;
      const p = R.project(x, y, 2.2);
      if (!p || !p.visible) continue;
      const seen = u.id === localId || u.team === local.team || sim.canSee(local.team, u);
      if (!seen) continue;
      const px = p.x, py = p.y;
      const own = u.id === localId;
      /* Lebensbalken mit Zahl (eigener Kaempfer: Munition und Name darueber) */
      const bar = drawLabelBar(u, px, py - uu * 3.6, uu);
      /* Name */
      ctx.lineWidth = uu * 0.8;
      ctx.strokeStyle = INK;
      ctx.fillStyle = colorOf(u);
      const ny = bar.by - uu * (own ? 5.4 : 2.4);
      ctx.strokeText(u.name, px, ny);
      ctx.fillText(u.name, px, ny);
      ctx.fillStyle = '#ffffff';
      ctx.lineWidth = uu * 0.5;
      ctx.strokeStyle = INK;
      ctx.strokeText(String(Math.ceil(u.hp)), px, bar.by + bar.hgt / 2);
      ctx.fillText(String(Math.ceil(u.hp)), px, bar.by + bar.hgt / 2);
      /* Munition: drei Segmente, nur bei eigenem Kaempfer */
      if (own) {
        for (let i = 0; i < 3; i++) {
          const fill = U.clamp((u.ammo || 0) - i, 0, 1);
          const sx = bar.bx + i * (bar.w / 3) + uu * 0.2, sw = bar.w / 3 - uu * 0.4;
          ctx.fillStyle = INK; ctx.fillRect(sx - uu * 0.2, bar.by - uu * 2.4, sw + uu * 0.4, uu * 1.4);
          ctx.fillStyle = '#7fe0ff'; ctx.fillRect(sx, bar.by - uu * 2.2, sw * fill, uu * 1);
        }
      }
      /* Super: Balken unter dem Lebensbalken (eigener Kaempfer) bzw. gelber Punkt (sichtbarer Gegner) */
      if (own) {
        const sc = U.clamp(u.superCharge || 0, 0, 1);
        ctx.fillStyle = INK; ctx.fillRect(bar.bx - uu * 0.3, bar.by + bar.hgt + uu * 0.8, bar.w + uu * 0.6, uu * 1.3);
        ctx.fillStyle = sc >= 1 ? '#ffe46b' : '#ffae1a';
        ctx.fillRect(bar.bx, bar.by + bar.hgt + uu * 1.1, bar.w * sc, uu * 0.8);
      } else if ((u.superCharge || 0) >= 1) {
        ctx.fillStyle = '#ffe46b'; ctx.strokeStyle = INK; ctx.lineWidth = uu * 0.4;
        ctx.beginPath(); ctx.arc(bar.bx + bar.w + uu * 1.2, bar.by + bar.hgt / 2, uu * 0.9, 0, U.TAU); ctx.fill(); ctx.stroke();
      }
      /* Kristalle (Kristalljagd) und Wuerfel (Showdown) ueber dem Kopf */
      const gems = u.gems || 0, cubes = u.cubes || 0;
      if (gems > 0 || cubes > 0) {
        const cy = py - uu * 9.6, n = gems > 0 ? gems : cubes;
        ctx.fillStyle = gems > 0 ? '#c35bff' : '#ffd23a';
        ctx.strokeStyle = INK; ctx.lineWidth = uu * 0.4;
        ctx.beginPath();
        if (gems > 0) { ctx.moveTo(px - uu * 1.6, cy); ctx.lineTo(px, cy - uu * 1.6); ctx.lineTo(px + uu * 1.6, cy); ctx.lineTo(px, cy + uu * 1.6); }
        else { ctx.rect(px - uu * 1.3, cy - uu * 1.3, uu * 2.6, uu * 2.6); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.strokeText(String(n), px + uu * 2.8, cy); ctx.fillText(String(n), px + uu * 2.8, cy);
      }
    }

    /* Strukturen: Tresor, Geschuetz, Kiste */
    for (const s of sim.structures) {
      if (!s.alive || s.maxHp == null) continue;
      const p = R.project(s.x, s.y, 1.6);
      if (!p || !p.visible) continue;
      if (s.kind === 'box') continue;
      const f = U.clamp(s.hp / s.maxHp, 0, 1);
      const w = uu * 12, hgt = uu * 1.4;
      ctx.fillStyle = INK; ctx.fillRect(p.x - w / 2 - uu * 0.4, p.y - uu * 0.4, w + uu * 0.8, hgt + uu * 0.8);
      ctx.fillStyle = s.team === local.team ? OWN : FOE;
      ctx.fillRect(p.x - w / 2, p.y, w * f, hgt);
      ctx.fillStyle = '#ffffff'; ctx.lineWidth = uu * 0.5; ctx.strokeStyle = INK;
      const label = s.kind === 'safe' ? 'Tresor' : s.kind === 'turret' ? 'Geschütz' : '';
      if (label) { ctx.strokeText(label, p.x, p.y - uu * 1.6); ctx.fillText(label, p.x, p.y - uu * 1.6); }
    }

    /* Schadens- und Heilzahlen: steigen auf und verblassen */
    ctx.font = '900 ' + Math.round(uu * 3.4) + 'px ' + FD;
    ctx.lineWidth = uu * 0.9;
    for (let i = bundles.length - 1; i >= 0; i--) {
      const b = bundles[i];
      const age = now - b.t;
      if (age > 1.1) { bundles.splice(i, 1); continue; }
      const tgt = unitFor(b.target);
      const bx = tgt ? tgt.px + (tgt.x - tgt.px) * alpha : b.x, by = tgt ? tgt.py + (tgt.y - tgt.py) * alpha : b.y;
      const p = R.project(bx, by, 2.6);
      if (!p || !p.visible) continue;
      const a = age > 0.66 ? Math.max(0, 1 - (age - 0.66) / 0.44) : 1;
      ctx.globalAlpha = a;
      ctx.fillStyle = b.heal ? '#7dff9e' : '#ffffff';
      ctx.strokeStyle = INK;
      const txt = (b.heal ? '+' : '') + Math.round(b.amount);
      const yy = p.y - uu * 4 - age * uu * 7;
      ctx.strokeText(txt, p.x, yy);
      ctx.fillText(txt, p.x, yy);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Hauptschleife ---------- */
  H.update = function (alpha, dt) {
    if (!active || !sim) return;
    now += dt;
    if (dt > 0) {
      if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) nextBanner(); }
      if (toastT > 0) { toastT -= dt; if (toastT <= 0) els.toast.classList.remove('on'); }
      for (let i = feed.length - 1; i >= 0; i--) {
        feed[i].t -= dt;
        if (feed[i].t <= 0) { feed[i].el.remove(); feed.splice(i, 1); }
      }
    }
    scoreT -= dt;
    if (scoreT <= 0) { scoreT = 0.1; updateScore(); }
    updateChips();
    drawOverlay(alpha);
  };

  H.isPaused = function () { return pauseOpen; };
})(typeof globalThis !== 'undefined' ? globalThis : window);
