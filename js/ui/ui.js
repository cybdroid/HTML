/* Krawall Arena - Menue-Geruest (Besitzer: H5).
 * Bildschirm-Stapel, Dialoge, Toasts, Bausteine fuer die Bildschirme (screens.js) und die Zurueck-Taste.
 * Zurueck-Taste (Android/Browser): per History-Eintrag abgefangen. Reihenfolge: Dialog schliessen, im Match
 * Pause oeffnen, einen Bildschirm zurueck, im Ergebnis ins Menue, in der Lobby Beenden-Rueckfrage.
 * Alles in try/catch, weil history.pushState unter file:// und in manchen WebViews wirft. */
(function () {
  'use strict';
  const KA = window.KA;
  const $ = id => document.getElementById(id);

  /* ---------- DOM-Helfer ---------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = String(v);
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') {
          for (const sk of Object.keys(v)) {
            if (sk.slice(0, 2) === '--') el.style.setProperty(sk, v[sk]);
            else el.style[sk] = v[sk];
          }
        }
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const UI = KA.UI = KA.UI || {};
  Object.assign(UI, {
    el: h,
    screens: {},          // id -> { title, render(root, params) }
    stack: [],            // zurueckliegende Bildschirme { id, params }
    current: null,        // { id, params, el }
    modalOpen: false,
    seq: 0,
    depth: 0,             // Eintraege vor dem aktuellen Verlaufseintrag (fuer Beenden)
    exiting: false,
    lastOpen: 0,          // Zeitpunkt des letzten Aufbaus
    guardMs: 420,         // so lange danach werden Klicks ignoriert
    keepScroll: false,
    root: null, modalRoot: null, toastRoot: null, fpsEl: null,

    /* Bildschirm registrieren (screens.js) */
    register(id, def) { UI.screens[id] = def; },

    /* ---------- Bausteine ---------- */
    icon(name, cls) { return h('span', { class: 'ico' + (cls ? ' ' + cls : ''), html: KA.Icons.svg(name) }); },

    sfx(name) {
      try { if (KA.Audio && KA.Audio.sfx) KA.Audio.sfx(name); } catch (e) { /* Ton ist optional */ }
    },

    vibrate(ms) {
      try {
        const s = KA.Save && KA.Save.data && KA.Save.data.settings;
        if (s && s.haptics && navigator.vibrate) navigator.vibrate(ms || 12);
      } catch (e) { /* egal */ }
    },

    /* Knopf mit 3D-Kante und Druckanimation. opts: { text, icon, cls, onTap, disabled, sound } */
    button(opts, ...extra) {
      let busy = 0;   // Doppeltipp: zweiter Tipp innerhalb 450 ms wird ignoriert (z. B. kein zweiter Kauf)
      return h('button', {
        class: 'kbtn' + (opts.cls ? ' ' + opts.cls : '') + (opts.disabled && !opts.soft ? ' off' : ''),
        disabled: opts.disabled ? true : null,
        'aria-label': opts.label || opts.text || null,
        onclick: () => {
          if (opts.disabled) return;
          const now = performance.now();
          if (now - busy < 450) return;
          busy = now;
          UI.sfx(opts.sound || 'uiTap');
          UI.vibrate(8);
          if (opts.onTap) opts.onTap();
        }
      }, opts.icon ? UI.icon(opts.icon, 'kbtn-ico') : null, opts.text != null ? h('span', { class: 'kbtn-txt', text: opts.text }) : null, extra);
    },

    /* Oben-Leiste mit Zurueck-Knopf, Titel und rechtem Bereich */
    frame(title, opts) {
      opts = opts || {};
      return h('header', { class: 'topbar' },
        opts.noBack ? h('span', { class: 'topbar-spacer' }) : UI.button({ cls: 'round grey back-btn', icon: 'back', label: 'Zurück', onTap: () => UI.back() }),
        h('h1', { class: 'topbar-title', text: title }),
        h('div', { class: 'topbar-right' }, opts.right || null));
    },

    /* Waehrungs-Chip: Symbol + Zahl */
    chip(icon, value, cls) {
      const txt = typeof value === 'number' ? KA.util.fmt(value) : String(value);
      return h('div', { class: 'chip' + (cls ? ' ' + cls : '') }, UI.icon(icon, 'chip-ico'), h('span', { class: 'chip-val', text: txt }));
    },

    /* Fortschrittsbalken; value/max 0..1 */
    bar(value, cls) {
      const v = KA.util.clamp(value, 0, 1);
      return h('div', { class: 'bar' + (cls ? ' ' + cls : '') }, h('i', { style: { width: (v * 100).toFixed(1) + '%' } }));
    },

    /* Roter Punkt mit Zahl an einem Element */
    badge(parent, n) {
      const old = parent.querySelector(':scope > .badge');
      if (old) old.remove();
      if (n > 0) parent.appendChild(h('span', { class: 'badge', text: n > 9 ? '9+' : String(n) }));
      return parent;
    },

    /* Menue-Figur (Lobby, Detail, Ergebnis) - Fehler hier duerfen die Oberflaeche nie stoppen */
    menuScene(fn, arg) {
      try { if (KA.MenuScene && KA.MenuScene[fn]) return KA.MenuScene[fn](arg); } catch (e) { console.warn('[KA] MenuScene.' + fn, e); }
      return undefined;
    },

    /* ---------- Dialoge und Toasts ---------- */
    /* opts: { title, body (Node oder Text), wide, buttons:[{ text, primary, cls, onTap, keep }], dismiss (Hintergrund), onClose } */
    modal(opts) {
      const box = h('div', { class: 'dialog' + (opts.wide ? ' wide' : '') },
        opts.title ? h('h2', { class: 'dialog-title', text: opts.title }) : null,
        opts.body instanceof Node ? opts.body : (opts.body ? h('p', { class: 'dialog-text', text: opts.body }) : null),
        opts.buttons && opts.buttons.length ? h('div', { class: 'dialog-btns' },
          opts.buttons.map(b => UI.button({
            text: b.text, icon: b.icon, cls: (b.primary ? 'primary ' : '') + (b.cls || 'blue'),
            onTap: () => { if (!b.keep) UI.closeModal(); if (b.onTap) b.onTap(); }
          }))) : null);
      const back = h('div', { class: 'dialog-back', onclick: e => { if (e.target === back && opts.dismiss !== false) UI.closeModal(); } }, box);
      UI.modalRoot.innerHTML = '';
      UI.modalRoot.appendChild(back);
      UI.modalRoot.classList.add('open');
      UI.modalOpen = true;
      UI.lastOpen = performance.now();
      UI.guardMs = 350;
      UI.modalOnClose = opts.onClose || null;
      return { el: box, close: () => UI.closeModal() };
    },

    closeModal() {
      if (!UI.modalOpen) return;
      UI.modalRoot.classList.remove('open');
      UI.modalRoot.innerHTML = '';
      UI.modalOpen = false;
      const cb = UI.modalOnClose; UI.modalOnClose = null;
      if (cb) cb();
    },

    /* Kurze Meldung unten */
    toast(text, ms) {
      if (!UI.toastRoot) return;
      const t = h('div', { class: 'toast', text });
      UI.toastRoot.appendChild(t);
      setTimeout(() => t.classList.add('out'), ms || 1900);
      setTimeout(() => t.remove(), (ms || 1900) + 350);
    },

    /* Bestaetigung mit Ja/Nein */
    confirm(title, text, yesText, onYes) {
      UI.modal({ title, body: text, buttons: [
        { text: 'Abbrechen', cls: 'grey' },
        { text: yesText || 'Ja', cls: 'red', primary: true, onTap: onYes }
      ] });
    },

    /* ---------- Bildschirm-Stapel ---------- */
    /* Oeffnet einen Bildschirm. opts.replace = true ersetzt den aktuellen (kein Zurueck dorthin). */
    show(id, params, opts) {
      opts = opts || {};
      if (!UI.screens[id]) { console.warn('[KA] Unbekannter Bildschirm: ' + id); return; }
      if (UI.modalOpen) UI.closeModal();
      if (id === 'lobby') UI.stack = [];
      else if (UI.current && !opts.replace && !opts.fromBack) UI.stack.push({ id: UI.current.id, params: UI.current.params });
      mount(id, params || {});
      if (!opts.fromBack) pushHistory();
    },

    /* Einen Bildschirm zurueck. Ohne Verlauf: Lobby. */
    back() {
      if (UI.modalOpen) { UI.closeModal(); return; }
      if (UI.current && UI.current.id === 'result' && KA.App && KA.App.toMenu) { KA.App.toMenu(); return; }
      const prev = UI.stack.pop();
      if (prev) UI.show(prev.id, prev.params, { fromBack: true });
      else if (!UI.current || UI.current.id !== 'lobby') UI.show('lobby', {}, { fromBack: true });
    },

    /* Alle Bildschirme weg (vor dem Match). */
    hideAll() {
      UI.stack = [];
      UI.current = null;
      UI.uiRoot.innerHTML = '';
      if (UI.modalOpen) UI.closeModal();
      setHud(true);
    },

    /* Ergebnis-Bildschirm nach einem Match */
    showResult(summary) {
      UI.stack = [];
      UI.show('result', summary);
    },

    /* Bildschirm neu zeichnen (z. B. nach Kauf) */
    refresh() {
      if (UI.current && !UI.modalOpen) mount(UI.current.id, UI.current.params, true);
    },

    /* Lobby zeigen */
    lobby() { UI.show('lobby', {}); },

    /* ---------- Zurueck-Taste ---------- */
    handleBack() {
      if (UI.modalOpen) { UI.closeModal(); return; }
      if (KA.App && KA.App.state === 'match') {
        /* Pause offen: Zurueck setzt fort. Sonst Pause oeffnen. */
        if (KA.App.paused) { if (KA.HUD && KA.HUD.closePause) KA.HUD.closePause(); }
        else if (KA.HUD && KA.HUD.openPause) KA.HUD.openPause();
        return;
      }
      if (UI.stack.length || (UI.current && UI.current.id !== 'lobby')) { UI.back(); return; }
      exitPrompt();
    }
  });

  /* ---------- intern ---------- */
  /* Scrollbehaelter, deren Position beim Neuzeichnen erhalten bleibt */
  const SCROLLERS = '.scroll-y, .scroll-x, .road-track, .mode-pane, .detail-info, .team';

  function mount(id, params, redraw) {
    const def = UI.screens[id];
    const old = UI.current;
    /* Neuzeichnen (refresh) oder gleicher Bildschirm mit gleichen Parametern: Scrollposition behalten */
    const keep = !!(old && (redraw || (old.id === id && JSON.stringify(old.params) === JSON.stringify(params))));
    const saved = keep && old && old.el ? Array.from(old.el.querySelectorAll(SCROLLERS)).map(e => [e.scrollTop, e.scrollLeft]) : null;
    const el = h('div', { class: 'screen screen-' + id + (redraw ? '' : ' enter') });
    UI.keepScroll = !!saved;
    try {
      def.render(el, params, UI);
    } catch (e) {
      console.error('[KA] Bildschirm ' + id, e);
      el.appendChild(h('div', { class: 'fallback', text: 'Dieser Bildschirm konnte nicht geladen werden.' }));
      el.appendChild(UI.button({ text: 'Zurück', cls: 'blue', onTap: () => UI.back() }));
    }
    UI.uiRoot.innerHTML = '';
    UI.uiRoot.appendChild(el);
    if (saved) {
      Array.from(el.querySelectorAll(SCROLLERS)).forEach((e, i) => {
        if (saved[i]) { e.scrollTop = saved[i][0]; e.scrollLeft = saved[i][1]; }
      });
    }
    UI.keepScroll = false;
    UI.current = { id, params, el };
    /* Klicksperre gegen Doppeltipps: Ergebnis am laengsten (man tippt noch auf Angriff), beim Neuzeichnen nur kurz */
    UI.lastOpen = performance.now();
    UI.guardMs = keep ? 260 : id === 'result' ? 900 : 420;
    setHud(false);
  }

  /* Die Match-Anzeige (H2) gehoert ins Spiel: im Menue ausblenden, vor dem Match wieder zeigen */
  function setHud(show) {
    const hud = document.getElementById('hud');
    if (hud) hud.style.display = show ? '' : 'none';
    document.querySelectorAll('.hud-pauseroot').forEach(e => { e.style.display = show ? '' : 'none'; });
  }

  function pushHistory() {
    try { history.pushState({ ka: UI.seq++ }, ''); UI.depth++; } catch (e) { /* file:// ohne History: egal */ }
  }

  function exitPrompt() {
    UI.modal({
      title: 'Krawall verlassen?',
      body: 'Dein Fortschritt ist gespeichert.',
      buttons: [
        { text: 'Bleiben', primary: true, cls: 'green' },
        { text: 'Beenden', cls: 'red', onTap: () => UI.exitApp() }
      ]
    });
  }

  /* Beenden: Verlauf bis zum Anfang zurueckspulen. Die naechste Zurueck-Taste verlaesst dann die Seite (WebView/Browser). */
  UI.exitApp = function () {
    UI.toast('Nochmal Zurück zum Schließen', 2600);
    const n = UI.depth;
    UI.exiting = true;
    setTimeout(() => { UI.exiting = false; }, 2500);
    if (n > 0) { try { history.go(-n); } catch (e) { UI.exiting = false; } }
    else UI.exiting = false;
  };

  function onPop() {
    if (UI.exiting) { UI.depth = 0; return; }
    UI.depth = Math.max(0, UI.depth - 1);
    try { UI.handleBack(); } catch (e) { console.error('[KA] Zurueck', e); }
    // Der Browser hat den Eintrag schon verbraucht: neuen Eintrag anlegen, damit die Seite nie verlaesst
    pushHistory();
  }

  function fpsTick() {
    const s = KA.Save && KA.Save.data && KA.Save.data.settings;
    if (!UI.fpsEl) return;
    const on = !!(s && s.showFps);
    UI.fpsEl.style.display = on ? 'block' : 'none';
    if (on && KA.App) UI.fpsEl.textContent = Math.round(KA.App.fps) + ' FPS';
  }

  /* Einmalig beim Boot: Ebenen verbinden, Zurueck-Taste, FPS-Anzeige */
  UI.init = function (uiEl, modalEl) {
    UI.uiRoot = uiEl;
    uiEl.innerHTML = '';
    /* In #modal liegt auch die Pause-Wurzel von H2 (HUD). Wir fassen nur eigene Knoten an. */
    UI.modalRoot = h('div', { class: 'ui-modal-layer' });
    modalEl.appendChild(UI.modalRoot);
    UI.toastRoot = h('div', { class: 'toasts' });
    UI.fpsEl = h('div', { class: 'fps-badge', text: '' });
    modalEl.appendChild(UI.toastRoot);
    modalEl.appendChild(UI.fpsEl);
    const guard = e => { if (performance.now() - UI.lastOpen < UI.guardMs) { e.stopPropagation(); e.preventDefault(); } };
    uiEl.addEventListener('click', guard, true);
    UI.modalRoot.addEventListener('click', guard, true);
    window.addEventListener('popstate', onPop);
    try { history.replaceState({ ka: 'root' }, ''); pushHistory(); } catch (e) { /* ohne History */ }
    UI.lastOpen = performance.now();
    setInterval(fpsTick, 500);
  };
})();
