/* Krawall Arena - Viewport: erzwingt Querformat (dreht die Buehne im Hochformat per CSS um 90 Grad),
 * rechnet Touch-Koordinaten um und liefert die UI-Einheit --u. */
(function () {
  'use strict';
  const KA = window.KA;
  const cbs = new Set();
  const V = KA.viewport = {
    w: 0, h: 0,             // Groesse der Buehne in CSS-Pixeln, immer Querformat (w >= h)
    rotated: false,         // true = Geraet steht hochkant, Buehne ist um 90 Grad gedreht
    dpr: 1,
    u: 1,                   // 1 UI-Einheit in px (CSS: var(--u)); Buehne ist immer >= 100u hoch und >= 165u breit
    safe: { l: 0, t: 0, r: 0, b: 0 },   // Notch-Abstaende im Buehnen-Koordinatensystem (CSS: --safe-l/t/r/b)
    onResize(fn) { cbs.add(fn); return () => cbs.delete(fn); },
    /* clientX/clientY eines Touch-/Pointer-Events -> Buehnen-Pixel */
    toStage(cx, cy) { return V.rotated ? { x: cy, y: V.h - cx } : { x: cx, y: cy }; },
    refresh
  };

  function readSafe() {
    const p = document.getElementById('safe-probe');
    if (!p) return { t: 0, r: 0, b: 0, l: 0 };
    const c = getComputedStyle(p);
    return { t: parseFloat(c.paddingTop) || 0, r: parseFloat(c.paddingRight) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0 };
  }

  /* Bildschirmtastatur offen: Groesse einfrieren, sonst schrumpft die ganze Oberflaeche */
  function typing() {
    const a = document.activeElement;
    return !!(a && (a.tagName === 'INPUT' && !/range|checkbox|radio|button/.test(a.type) || a.tagName === 'TEXTAREA'));
  }

  function refresh() {
    if (V.w && typing()) return;
    const iw = Math.max(1, window.innerWidth), ih = Math.max(1, window.innerHeight);
    const stage = document.getElementById('stage');
    V.rotated = ih > iw;
    V.w = V.rotated ? ih : iw;
    V.h = V.rotated ? iw : ih;
    V.dpr = window.devicePixelRatio || 1;
    V.u = Math.min(V.h / 100, V.w / 165);
    const s = readSafe();
    // Bei gedrehter Buehne liegt deren linke Seite am oberen Geraeterand
    V.safe = V.rotated ? { l: s.t, t: s.r, r: s.b, b: s.l } : { l: s.l, t: s.t, r: s.r, b: s.b };
    if (stage) {
      stage.style.width = V.w + 'px';
      stage.style.height = V.h + 'px';
      stage.style.transformOrigin = '0 0';
      stage.style.transform = V.rotated ? 'translateX(' + V.h + 'px) rotate(90deg)' : 'none';
    }
    document.documentElement.classList.toggle('rotated', V.rotated);
    const r = document.documentElement.style;
    r.setProperty('--u', V.u + 'px');
    r.setProperty('--sw', V.w + 'px');
    r.setProperty('--sh', V.h + 'px');
    ['l', 't', 'r', 'b'].forEach(k => r.setProperty('--safe-' + k, V.safe[k] + 'px'));
    cbs.forEach(fn => { try { fn(V); } catch (e) { console.error(e); } });
  }

  /* Flex-gap gibt es erst ab Chrome 84: Klasse no-flexgap schaltet Ersatz-Raender in der CSS frei */
  function checkFlexGap() {
    const f = document.createElement('div');
    f.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    f.appendChild(document.createElement('div')); f.appendChild(document.createElement('div'));
    document.body.appendChild(f);
    const ok = f.scrollHeight === 1;
    f.remove();
    document.documentElement.classList.toggle('no-flexgap', !ok);
  }
  if (document.body) checkFlexGap(); else document.addEventListener('DOMContentLoaded', checkFlexGap);

  let timer = 0;
  function later() { clearTimeout(timer); refresh(); timer = setTimeout(refresh, 250); }
  window.addEventListener('resize', later);
  document.addEventListener('focusout', () => setTimeout(later, 60));
  window.addEventListener('orientationchange', later);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', later);
})();
