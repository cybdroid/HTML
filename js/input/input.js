/* Krawall Arena - Eingabe (Besitzer: H1 Engine).
 * Schwebender Bewegungsstick (linke Haelfte), Angriffsstick (rechte Haelfte), Super- und Gadget-Knopf.
 * Tippen = Auto-Zielen, Ziehen ueber die Deadzone = Zielen mit Vorschau, Loslassen = Feuern,
 * zurueck in die Mitte = Abbruch. Echtes Multitouch ueber Pointer Events. Koordinaten immer ueber KA.viewport.toStage.
 * Desktop: WASD/Pfeile bewegen, Leertaste = Angriff (auto), E = Super (auto), Q = Gadget. Linkshaender spiegelt alles. */
(function () {
  'use strict';
  const KA = window.KA;
  const V = KA.viewport;

  const DZ_MOVE = 0.12;          // Deadzone Bewegung (Anteil des Radius), danach linear neu skaliert
  const DZ_AIM = 0.36;           // ab hier (Anteil des Radius) beginnt das Zielen, darunter bleibt es ein Tippen
  const DZ_CANCEL = 0.22;        // nach dem Zielen: naeher an der Mitte = Abbruch (Hysterese gegen Zittern)
  const TAP_MS = 180, TAP_R = 0.6;   // schneller Wischer unter dieser Zeit und Strecke zaehlt als Tippen
  const R_MOVE = 9, R_AIM = 11, R_SUPER = 9;   // Stickradius in Einheiten
  const RING = { attack: 12, super: 7.5, gadget: 6 };

  const S = {
    el: null, plane: null, ready: false, enabled: false, sim: null, localId: null, lefty: false,
    keys: {}, ptr: new Map(), queue: [], out: { mx: 0, my: 0, aim: null, actions: [] },
    sticks: {}, rest: {}, dom: {}, prev: {}, listening: false
  };

  const mkStick = role => ({ role, active: false, pid: -1, ax: 0, ay: 0, x: 0, y: 0, R: 1, aiming: false, cancelled: false, dx: 0, dy: 0, mag: 0, t0: 0, maxD: 0 });
  S.sticks = { move: mkStick('move'), attack: mkStick('attack'), super: mkStick('super') };

  function buzz(ms) {
    try {
      const st = KA.Save && KA.Save.data && KA.Save.data.settings;
      if (st && st.haptics && navigator.vibrate) navigator.vibrate(ms);
    } catch (e) { /* Haptik ist optional */ }
  }

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html) n.innerHTML = html;
    return n;
  }

  function setPos(node, x, y, r) {
    node.style.left = (x - r) + 'px';
    node.style.top = (y - r) + 'px';
    node.style.width = node.style.height = (2 * r) + 'px';
  }

  /* ---------- DOM aufbauen (einmal) ---------- */
  function build(root) {
    S.el = root;
    root.innerHTML = '';
    const plane = el('div', 'ka-plane');   // Touch-Flaeche unterhalb der HUD-Leiste (oben per CSS)
    S.plane = plane;
    root.appendChild(plane);

    const rest = {
      move: el('div', 'ka-rest ka-move', KA.Icons ? KA.Icons.svg('hand') : ''),
      attack: el('div', 'ka-rest ka-attack', KA.Icons ? KA.Icons.svg('attack') : ''),
      super: el('div', 'ka-rest ka-super', KA.Icons ? KA.Icons.svg('super') : ''),
      gadget: el('div', 'ka-rest ka-gadget', KA.Icons ? KA.Icons.svg('gadget') : '')
    };
    S.rest = rest;
    rest.super.dataset.role = 'super';
    rest.gadget.dataset.role = 'gadget';
    S.dom.pips = el('div', 'ka-pips');
    S.dom.pipBars = [0, 1, 2].map(() => { const p = el('div', 'ka-pip'); const i = el('i'); p.appendChild(i); S.dom.pips.appendChild(p); return i; });
    S.dom.gadgetDots = el('div', 'ka-dots');
    S.dom.dots = [0, 1, 2].map(() => { const d = el('i'); S.dom.gadgetDots.appendChild(d); return d; });
    S.dom.lock = el('div', 'ka-lock', KA.Icons ? KA.Icons.svg('lock') : '');
    rest.gadget.appendChild(S.dom.lock);
    S.dom.stickBase = {};
    S.dom.stickKnob = {};
    root.appendChild(rest.move); root.appendChild(rest.attack); root.appendChild(rest.super); root.appendChild(rest.gadget);
    root.appendChild(S.dom.pips);
    root.appendChild(S.dom.gadgetDots);
    // Schwebende Sticks liegen ueber den Ruhe-Knoepfen, damit man Richtung und Vorschau sieht
    for (const role of ['move', 'attack', 'super']) {
      const b = el('div', 'ka-base ka-base-' + role), k = el('div', 'ka-knob ka-knob-' + role);
      S.dom.stickBase[role] = b; S.dom.stickKnob[role] = k;
      root.appendChild(b); root.appendChild(k);
    }
    S.ready = true;
  }

  /* Rest-Positionen in Buehnen-Pixeln. Linkshaender: alles gespiegelt. */
  function layout() {
    if (!S.ready) return;
    const u = V.u, W = V.w, H = V.h, sl = V.safe.l, sr = V.safe.r, sb = V.safe.b;
    const mx = x => S.lefty ? W - x : x;
    const att = { x: mx(W - sr - 16 * u), y: H - sb - 19 * u };
    const sup = { x: mx(W - sr - 30 * u), y: H - sb - 45 * u };
    const gad = { x: mx(W - sr - 40 * u), y: H - sb - 19 * u };
    const mov = { x: mx(sl + 17 * u), y: H - sb - 19 * u };
    setPos(S.rest.move, mov.x, mov.y, 12 * u);
    setPos(S.rest.attack, att.x, att.y, RING.attack * u);
    setPos(S.rest.super, sup.x, sup.y, RING.super * u);
    setPos(S.rest.gadget, gad.x, gad.y, RING.gadget * u);
    S.restC = { move: mov, attack: att, super: sup, gadget: gad };
    S.dom.pips.style.left = (att.x - 9 * u) + 'px';
    S.dom.pips.style.top = (att.y + 13.5 * u) + 'px';
    S.dom.gadgetDots.style.left = (gad.x - 4 * u) + 'px';
    S.dom.gadgetDots.style.top = (gad.y - 9 * u) + 'px';
    S.prev = {};
  }

  /* ---------- Stick-Logik ---------- */
  /* Der Ziehweg zaehlt immer ab dem Aufsetzpunkt: Tippen irgendwo auf dem Knopf = Auto-Zielen (S2-01) */
  function startStick(role, pid, x, y) {
    const st = S.sticks[role];
    if (st.active) return false;
    st.active = true; st.pid = pid;
    st.ax = x; st.ay = y; st.x = x; st.y = y;
    st.t0 = performance.now(); st.maxD = 0;
    st.R = role === 'move' ? R_MOVE * V.u : role === 'attack' ? R_AIM * V.u : R_SUPER * V.u;
    st.aiming = false; st.cancelled = false; st.dx = 0; st.dy = 0; st.mag = 0;
    if (role !== 'move') S.rest[role].classList.add('press');
    return true;
  }

  function moveStick(st, x, y) {
    st.x = x; st.y = y;
    const dx = x - st.ax, dy = y - st.ay, d = Math.hypot(dx, dy);
    if (st.role === 'move') return;
    st.maxD = Math.max(st.maxD, d);
    if (d >= DZ_AIM * st.R) { st.aiming = true; st.cancelled = false; }
    else if (st.aiming && d < DZ_CANCEL * st.R) { st.aiming = false; st.cancelled = true; }   // zurueck in die Mitte = Abbruch
    st.dx = d > 0 ? dx / d : 0; st.dy = d > 0 ? dy / d : 0;
    st.mag = Math.min(1, d / st.R);
  }

  function endStick(st, cancel) {
    const role = st.role;
    if (role !== 'move') S.rest[role].classList.remove('press');
    const tap = performance.now() - st.t0 < TAP_MS && st.maxD < TAP_R * st.R;   // hastiger Tipp mit Rutscher (S2-02)
    if (role !== 'move' && !cancel && (tap || !st.cancelled)) {
      if (!tap && st.aiming && st.mag > 0.05) S.queue.push({ type: role, aim: { dx: st.dx, dy: st.dy, mag: st.mag } });
      else S.queue.push({ type: role, aim: null });              // Tippen = Auto-Zielen
      buzz(8);
    }
    st.active = false; st.pid = -1; st.aiming = false; st.cancelled = false; st.mag = 0;
  }

  function releasePointer(pid, cancel) {
    const role = S.ptr.get(pid);
    if (!role) return;
    S.ptr.delete(pid);
    const st = S.sticks[role];
    if (st && st.active && st.pid === pid) endStick(st, cancel);
  }

  function releaseAll(cancel) {
    for (const pid of Array.from(S.ptr.keys())) releasePointer(pid, cancel);
    for (const role of Object.keys(S.sticks)) { const st = S.sticks[role]; if (st.active) endStick(st, cancel); }
    S.keys = {};
  }

  /* Zone fuer Bewegung/Angriff: normal links Bewegung, rechts Angriff. Linkshaender getauscht. */
  function zoneRole(x) {
    const left = x < V.w / 2;
    return (left !== S.lefty) ? 'move' : 'attack';
  }

  function onDown(e) {
    if (!S.enabled) return;
    const p = V.toStage(e.clientX, e.clientY);
    const btn = e.target && e.target.closest ? e.target.closest('[data-role]') : null;
    let role = btn ? btn.dataset.role : zoneRole(p.x);
    if (e.target && e.target.closest && e.target.closest('.ka-pips, .ka-dots')) role = 'attack';
    if (S.ptr.has(e.pointerId)) return;
    e.preventDefault();
    if (role === 'gadget') {
      S.queue.push({ type: 'gadget', aim: null });
      S.rest.gadget.classList.add('press');
      setTimeout(() => S.rest.gadget.classList.remove('press'), 120);
      buzz(10);
      return;
    }
    let ok = false;
    if (role === 'move') ok = startStick('move', e.pointerId, p.x, p.y);
    else if (role === 'attack') ok = startStick('attack', e.pointerId, p.x, p.y);
    else if (role === 'super') ok = startStick('super', e.pointerId, p.x, p.y);
    if (!ok) return;
    S.ptr.set(e.pointerId, role);
    try { S.plane.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
  }

  function onMove(e) {
    const role = S.ptr.get(e.pointerId);
    if (!role) return;
    const p = V.toStage(e.clientX, e.clientY);
    moveStick(S.sticks[role], p.x, p.y);
  }

  function onUp(e) { releasePointer(e.pointerId, false); }
  function onCancel(e) { releasePointer(e.pointerId, true); }

  /* ---------- Tastatur (Desktop-Test) ---------- */
  const KEYDIR = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  function onKeyDown(e) {
    if (!S.enabled) return;
    if (KEYDIR[e.code]) { S.keys[KEYDIR[e.code]] = true; e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.code === 'Space') { S.queue.push({ type: 'attack', aim: null }); e.preventDefault(); }
    else if (e.code === 'KeyE') S.queue.push({ type: 'super', aim: null });
    else if (e.code === 'KeyQ') S.queue.push({ type: 'gadget', aim: null });
  }
  function onKeyUp(e) { if (KEYDIR[e.code]) S.keys[KEYDIR[e.code]] = false; }
  function onBlur() { releaseAll(true); }

  /* ---------- Anzeige (Munition, Super, Gadget) ---------- */
  function updateHud() {
    const sim = S.sim, u = sim && S.localId != null ? sim.unitById(S.localId) : null;
    if (!u) return;
    const d = u.def;
    const ammo = Math.max(0, Math.min(3, u.ammo));
    for (let i = 0; i < 3; i++) {
      const f = Math.max(0, Math.min(1, ammo - i)).toFixed(2);
      if (S.prev['pip' + i] !== f) { S.prev['pip' + i] = f; S.dom.pipBars[i].style.transform = 'scaleX(' + f + ')'; }
    }
    const sc = Math.round(u.superCharge * 100);
    if (S.prev.sc !== sc) {
      S.prev.sc = sc;
      S.rest.super.style.setProperty('--p', (u.superCharge).toFixed(3));
      S.rest.super.classList.toggle('ready', u.superCharge >= 1);
      if (u.superCharge >= 1 && !S.prev.superReady) buzz(25);
      S.prev.superReady = u.superCharge >= 1;
    }
    const gadgetOn = u.level >= KA.GADGET_LEVEL;
    S.rest.gadget.classList.toggle('locked', !gadgetOn);
    S.dom.lock.style.display = gadgetOn ? 'none' : '';
    const cdFrac = d.gadget && d.gadget.cd ? Math.max(0, Math.min(1, u.gadgetCd / d.gadget.cd)) : 0;
    const gk = cdFrac.toFixed(2) + '|' + u.gadgetUses;
    if (S.prev.gk !== gk) {
      S.prev.gk = gk;
      S.rest.gadget.style.setProperty('--cd', cdFrac.toFixed(3));
      S.dom.dots.forEach((dot, i) => dot.classList.toggle('on', i < u.gadgetUses));
    }
  }

  function updateSticks() {
    for (const role of ['move', 'attack', 'super']) {
      const st = S.sticks[role], base = S.dom.stickBase[role], knob = S.dom.stickKnob[role];
      if (!st.active) { base.style.display = 'none'; knob.style.display = 'none'; continue; }
      if (role === 'super') { base.style.display = 'none'; }
      else { base.style.display = ''; setPos(base, st.ax, st.ay, st.R); }
      const dx = st.x - st.ax, dy = st.y - st.ay, d = Math.hypot(dx, dy) || 1;
      const k = Math.min(d, st.R);
      setPos(knob, st.ax + dx / d * k, st.ay + dy / d * k, 0.55 * st.R);
      knob.style.display = '';
      base.classList.toggle('aim', role !== 'move' && st.aiming);
      base.classList.toggle('cancel', role !== 'move' && st.cancelled);
    }
  }

  /* ---------- Schnittstelle ---------- */
  const Input = KA.Input = {
    init(root) {
      if (!root) return;
      build(root);
      layout();
      V.onResize(layout);
      root.style.display = 'none';
      root.addEventListener('pointerdown', onDown);
      root.addEventListener('pointermove', onMove);
      root.addEventListener('pointerup', onUp);
      root.addEventListener('pointercancel', onCancel);
      root.addEventListener('lostpointercapture', onCancel);
      root.addEventListener('contextmenu', e => e.preventDefault());
    },

    enable(sim, localId) {
      if (!S.ready) return;
      S.sim = sim; S.localId = localId; S.enabled = true;
      S.lefty = !!(KA.Save && KA.Save.data && KA.Save.data.settings && KA.Save.data.settings.leftHanded);
      S.prev = {};
      layout();
      releaseAll(true);
      S.queue.length = 0;
      S.el.style.display = '';
      if (!S.listening) {
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onBlur);
        S.listening = true;
      }
    },

    disable() {
      S.enabled = false;
      releaseAll(true);
      S.queue.length = 0;
      if (S.el) S.el.style.display = 'none';
      if (S.listening) {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        S.listening = false;
      }
      S.sim = null; S.localId = null;
    },

    reset() { releaseAll(true); S.queue.length = 0; },

    /* Vibration, beachtet die Einstellung "Vibration" */
    vibrate(ms) { buzz(ms); },

    setLeftHanded(on) { S.lefty = !!on; layout(); },

    /* Einmal pro Bild: Bewegung, Zielvorschau und die Aktionen seit dem letzten Aufruf */
    poll(dt) {
      const out = S.out;
      out.actions.length = 0;
      if (!S.enabled) { out.mx = 0; out.my = 0; out.aim = null; return out; }
      let mx = 0, my = 0;
      const m = S.sticks.move;
      if (m.active) {
        const dx = m.x - m.ax, dy = m.y - m.ay, d = Math.hypot(dx, dy);
        const r = d / m.R;
        if (r > DZ_MOVE && d > 0) {
          const k = Math.min(1, (r - DZ_MOVE) / (1 - DZ_MOVE)) / r;
          mx = dx * k; my = dy * k;
        }
      }
      const K = S.keys;
      let kx = (K.r ? 1 : 0) - (K.l ? 1 : 0), ky = (K.d ? 1 : 0) - (K.u ? 1 : 0);
      if (kx || ky) { const kl = Math.hypot(kx, ky); kx /= kl; ky /= kl; mx += kx; my += ky; }
      const ml = Math.hypot(mx, my);
      if (ml > 1) { mx /= ml; my /= ml; }
      out.mx = mx; out.my = my;
      out.aim = null;
      for (const role of ['attack', 'super']) {
        const st = S.sticks[role];
        if (st.active && st.aiming && st.mag > 0.05) { out.aim = { type: role, dx: st.dx, dy: st.dy, mag: st.mag }; break; }
      }
      for (let i = 0; i < S.queue.length; i++) out.actions.push(S.queue[i]);
      S.queue.length = 0;
      updateSticks();
      updateHud();
      return out;
    }
  };
})();
