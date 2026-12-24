/* Krawall Arena - Eigene Icons als SVG (Besitzer: H5).
 * Cartoon-Stil: kraeftige flache Farben, dicke dunkle Kontur, weisses Glanzlicht. Alle Icons in einer 64er Viewbox.
 * Bewusst KEINE Verlaeufe mit IDs: gleiche IDs in vielen Instanzen koennen in verstecken Bildschirmen nicht rendern. */
(function () {
  'use strict';
  const KA = window.KA;
  const K = '#1b0c3f';            // Konturfarbe
  const W = 3.2;                  // Konturdicke
  const TAU = Math.PI * 2;

  /* ---------- Bausteine ---------- */
  const poly = arr => 'M' + arr.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + ' Z';
  const f = (d, fill, sw) => `<path d="${d}" fill="${fill}" stroke="${K}" stroke-width="${sw || W}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const circ = (cx, cy, r, fill, sw) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${K}" stroke-width="${sw === undefined ? W : sw}"/>`;
  const rect = (x, y, w, h, rx, fill, sw) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx || 0}" fill="${fill}" stroke="${K}" stroke-width="${sw === undefined ? W : sw}"/>`;
  const line = (d, col, w) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  /* Umrandete Linie: erst dunkle Kontur, dann Farbe darueber */
  const ol = (d, col, w) => line(d, K, w + 5) + line(d, col, w);
  const shine = (cx, cy, rx, ry, rot) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fff" opacity=".72" transform="rotate(${rot || 0} ${cx} ${cy})"/>`;
  const glint = d => line(d, '#fff', 2.6);

  function star(cx, cy, R, rr, n) {
    const a = [];
    for (let i = 0; i < n * 2; i++) {
      const rad = i % 2 ? rr : R, t = -Math.PI / 2 + i * Math.PI / n;
      a.push([cx + rad * Math.cos(t), cy + rad * Math.sin(t)]);
    }
    return poly(a);
  }
  function ngon(cx, cy, R, n) {
    const a = [];
    for (let i = 0; i < n; i++) { const t = -Math.PI / 2 + i * TAU / n; a.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); }
    return poly(a);
  }
  /* Zahnrad: n Zaehne, Kopf bei ro, Fuss bei ri */
  function gear(cx, cy, ro, ri, n) {
    const s = TAU / n, a = [];
    for (let k = 0; k < n; k++) {
      const b = k * s;
      const at = (r, off) => [cx + r * Math.cos(b + off * s), cy + r * Math.sin(b + off * s)];
      a.push(at(ri, 0), at(ro, 0.15), at(ro, 0.4), at(ri, 0.55));
    }
    return poly(a);
  }
  /* Kreisbogen in Grad (SVG-Richtung, 0 = rechts) */
  function arc(cx, cy, R, a0, a1) {
    const p = a => [cx + R * Math.cos(a * Math.PI / 180), cy + R * Math.sin(a * Math.PI / 180)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0, sweep = a1 > a0 ? 1 : 0;
    return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  const BOLT = 'M36 4 L14 36 H30 L26 60 L50 26 H34 Z';
  const HAND = () => f('M25 8 C29 4 35 8 35 14 V32 C38 30 44 31 44 37 V46 C44 56 38 60 31 60 C24 60 20 56 17 50 L11 40 C9 37 12 34 15 36 L23 42 V14 C23 10 24 9 25 8 Z', '#ffd9b0')
    + line('M46 10 C53 14 56 20 56 26', '#3f8dff', 3) + line('M50 20 C52 22 53 24 53 26', '#3f8dff', 2.6);

  const ICONS = {
    /* Waehrungen und Werte */
    gem: () => f('M22 8 H42 L54 22 L32 58 L10 22 Z', '#33d6ff') + line('M10 22 H54', K, 2.4)
      + line('M22 8 L28 22 L32 58 L36 22 L42 8', K, 1.8) + shine(24, 16, 4, 2.4, -35),
    juwel: () => circ(32, 34, 22, '#ff4fa0') + circ(32, 34, 12, '#ffb3d6', 2.4)
      + line('M24 28 L32 22 L40 28', '#fff', 2) + shine(22, 22, 4, 2.4, -40) + f(star(50, 12, 8, 3, 4), '#fff', 2),
    trophy: () => ol('M16 14 C6 14 6 30 18 32', '#ffc83a', 2.6) + ol('M48 14 C58 14 58 30 46 32', '#ffc83a', 2.6)
      + f('M16 10 H48 V24 C48 36 41 42 32 42 C23 42 16 36 16 24 Z', '#ffc83a') + f('M28 41 H36 V50 H28 Z', '#ffb020', 2.6)
      + f('M19 49 H45 V58 H19 Z', '#7a4dff', 3) + glint('M23 16 V26'),
    coin: () => circ(32, 32, 24, '#ffd23a') + `<circle cx="32" cy="32" r="16" fill="none" stroke="#c98700" stroke-width="3"/>`
      + f(star(32, 32, 9, 4, 5), '#ffb020', 2) + shine(20, 20, 5, 3, -40),
    powerpoint: () => `<path d="${BOLT}" fill="#ff7a1a" transform="translate(3 3)"/>` + f(BOLT, '#ffe03a') + glint('M34 14 L22 32'),
    star: () => f(star(32, 33, 26, 11, 5), '#ffd23a') + shine(22, 22, 4, 2.5, -30),
    cube: () => f('M32 6 L54 18 L32 30 L10 18 Z', '#d976ff') + f('M10 18 L32 30 V58 L10 46 Z', '#8a2fd6')
      + f('M54 18 L32 30 V58 L54 46 Z', '#6a1fb0') + glint('M20 12 L28 16'),
    heart: () => f('M32 56 C10 40 6 30 6 22 C6 13 13 7 21 7 C26 7 30 10 32 14 C34 10 38 7 43 7 C51 7 58 13 58 22 C58 30 54 40 32 56 Z', '#ff3d5e')
      + shine(18, 19, 5, 3, -35),
    skull: () => f('M32 7 C18 7 11 17 11 28 C11 36 15 40 18 42 V52 H46 V42 C49 40 53 36 53 28 C53 17 46 7 32 7 Z', '#f4f1ff')
      + `<circle cx="23" cy="30" r="5.5" fill="${K}"/><circle cx="41" cy="30" r="5.5" fill="${K}"/>`
      + f('M32 36 L28.5 42 H35.5 Z', K, 1) + line('M24 46 V52 M32 46 V52 M40 46 V52', K, 2.4),

    /* Spielbegriffe */
    ball: () => {
      const P = ngon(32, 32, 8, 5);
      let seams = '';
      for (let i = 0; i < 5; i++) {
        const t = -Math.PI / 2 + i * TAU / 5;
        seams += `M${(32 + 8 * Math.cos(t)).toFixed(2)} ${(32 + 8 * Math.sin(t)).toFixed(2)} L${(32 + 22 * Math.cos(t)).toFixed(2)} ${(32 + 22 * Math.sin(t)).toFixed(2)} `;
      }
      return circ(32, 32, 24, '#ffffff') + line(seams, K, 2.2) + `<path d="${P}" fill="${K}"/>`
        + line('M14 24 A20 20 0 0 1 24 12', '#9fd8ff', 3);
    },
    safe: () => rect(8, 12, 48, 42, 6, '#8aa0b8') + rect(14, 18, 36, 30, 4, '#6b8099', 2.4)
      + circ(32, 33, 9, '#ffd23a', 2.6) + line('M32 27 V39 M26 33 H38', K, 2) + circ(50, 33, 2.6, '#ffe46b', 2) + glint('M13 16 H26'),
    sword: () => `<g transform="rotate(45 32 32)">` + f('M32 3 L35 10 V40 L32 44 L29 40 V10 Z', '#d9e6f5')
      + rect(15, 42, 34, 6, 3, '#ffd23a') + rect(28, 47, 8, 10, 2, '#8a4b1f') + circ(32, 59, 4, '#ffd23a', 2.4)
      + line('M32 12 V36', '#fff', 1.8) + `</g>`,
    shield: () => f('M32 6 L54 14 V30 C54 44 44 54 32 58 C20 54 10 44 10 30 V14 Z', '#3f8dff')
      + f('M32 14 L46 19 V30 C46 40 40 47 32 50 C24 47 18 40 18 30 V19 Z', '#8fd3ff', 2.4)
      + f(star(32, 32, 7, 3, 5), '#ffd23a', 2) + shine(19, 16, 3.5, 2, -30),
    gadget: () => rect(18, 22, 28, 34, 9, '#27c9b5') + rect(22, 12, 20, 12, 4, '#ffcf3a')
      + circ(32, 40, 6, '#ff4b4b', 2.6) + glint('M24 28 V32') + shine(24, 26, 2.4, 1.6, -20),
    super: () => f(star(32, 33, 30, 19, 12), '#ff9a1f') + circ(32, 33, 11, '#fff3a0', 2.6),
    attack: () => `<circle cx="32" cy="32" r="20" fill="#fff" stroke="${K}" stroke-width="${W}"/>`
      + `<circle cx="32" cy="32" r="12" fill="#ff4b4b" stroke="${K}" stroke-width="2.6"/>`
      + `<path d="M32 2 V12 M32 52 V62 M2 32 H12 M52 32 H62" stroke="${K}" stroke-width="5" stroke-linecap="round"/>`
      + `<circle cx="32" cy="32" r="3.4" fill="#fff"/>`,
    bot: () => line('M32 12 V5', K, 3.6) + circ(32, 4, 3.6, '#ff4b4b', 2.4)
      + rect(18, 46, 28, 12, 4, '#8fa0b8') + rect(6, 22, 6, 12, 2, '#8fa0b8') + rect(52, 22, 6, 12, 2, '#8fa0b8')
      + rect(12, 12, 40, 32, 9, '#b8c4d6') + circ(24, 27, 6, '#27f5a4', 2.6) + circ(40, 27, 6, '#27f5a4', 2.6)
      + rect(24, 37, 16, 4, 2, K, 0) + shine(16, 18, 4, 2, -30),
    box: () => rect(8, 28, 48, 28, 4, '#a5673f') + f('M8 28 V20 C8 14 12 12 16 12 H48 C52 12 56 14 56 20 V28 Z', '#bf7d4d')
      + rect(26, 12, 12, 44, 2, '#ffd23a', 2.4) + rect(28, 32, 8, 10, 2, '#ffe46b', 2) + glint('M14 20 H20'),
    crown: () => f('M8 46 L4 18 L22 32 L32 12 L42 32 L60 18 L56 46 Z', '#ffd23a') + rect(8, 42, 48, 10, 3, '#ffb020')
      + circ(20, 47, 2.4, '#ff4fa0', 1.8) + circ(32, 47, 2.4, '#27c9b5', 1.8) + circ(44, 47, 2.4, '#3f8dff', 1.8) + shine(18, 30, 2.6, 1.6, -40),

    /* Ausruestung und Status */
    lock: () => ol('M20 30 V20 C20 8 44 8 44 20 V30', '#c7d1e0', 2.4) + rect(12, 28, 40, 28, 6, '#ffb020')
      + circ(32, 40, 4.2, K, 1) + `<rect x="30" y="41" width="4" height="8" rx="2" fill="${K}"/>`,
    info: () => circ(32, 32, 24, '#3f8dff') + `<circle cx="32" cy="20" r="3.8" fill="#fff"/>` + `<rect x="28.5" y="28" width="7" height="18" rx="3.5" fill="#fff"/>`,
    sound: () => f('M9 24 H20 L35 11 V53 L20 40 H9 Z', '#8fd3ff') + line('M42 22 C46 28 46 36 42 42', K, 4) + line('M49 15 C57 24 57 40 49 49', K, 4),
    music: () => line('M30 46 V14 L51 9 V42', K, 8) + line('M30 46 V14 L51 9 V42', '#ff4fa0', 3.2)
      + `<ellipse cx="22" cy="47" rx="9" ry="7" fill="#ff4fa0" stroke="${K}" stroke-width="${W}" transform="rotate(-20 22 47)"/>`
      + `<ellipse cx="44" cy="42" rx="9" ry="7" fill="#ff4fa0" stroke="${K}" stroke-width="${W}" transform="rotate(-20 44 42)"/>`,
    clock: () => circ(32, 32, 24, '#fff') + `<circle cx="32" cy="32" r="18" fill="none" stroke="#3f8dff" stroke-width="3"/>`
      + line('M32 32 V19', K, 4) + line('M32 32 L41 38', K, 4) + circ(32, 32, 3.4, '#ff4b4b', 2),
    user: () => circ(32, 22, 11, '#ffd9b0') + f('M12 58 C12 42 20 36 32 36 C44 36 52 42 52 58 Z', '#3f8dff') + shine(28, 16, 3, 2, -30),
    pause: () => circ(32, 32, 26, '#ffd23a') + rect(22, 18, 7, 28, 2.5, K, 0) + rect(35, 18, 7, 28, 2.5, K, 0),
    home: () => f('M8 32 L32 10 L56 32 Z', '#ff5a2a') + rect(14, 30, 36, 26, 3, '#fff3d6') + rect(27, 40, 10, 16, 2, '#7a4dff')
      + rect(18, 34, 7, 7, 1, '#8fd3ff', 2),
    road: () => ol('M8 56 L28 40 L44 30', '#ffd23a', 4) + circ(8, 56, 5.5, '#4be36a', 2.4) + circ(28, 40, 5.5, '#4be36a', 2.4)
      + line('M44 30 V8', K, 3.2) + f('M44 8 L58 13 L44 18 Z', '#ff4b5e', 2.6),
    refresh: () => line(arc(32, 32, 20, 200, 330), K, 9) + line(arc(32, 32, 20, 20, 150), K, 9)
      + line(arc(32, 32, 20, 200, 330), '#27f5a4', 4.5) + line(arc(32, 32, 20, 20, 150), '#27f5a4', 4.5)
      + f('M44 14 L56 24 L42 28 Z', '#27f5a4', 2.6) + f('M20 50 L8 40 L22 36 Z', '#27f5a4', 2.6),
    hand: HAND,
    lefthand: () => `<g transform="translate(64 0) scale(-1 1)">${HAND()}</g>`,
    vibration: () => rect(18, 8, 24, 46, 5, '#3a4560') + rect(22, 14, 16, 30, 2, '#8fd3ff', 2)
      + line('M12 22 C8 28 8 34 12 40', K, 3.5) + line('M52 22 C56 28 56 34 52 40', K, 3.5)
      + line('M7 16 C0 26 0 36 7 46', K, 2.6) + line('M57 16 C64 26 64 36 57 46', K, 2.6),
    speed: () => circ(32, 32, 26, '#3a4560') + line(arc(32, 32, 19, 180, 270), '#27f5a4', 5)
      + line(arc(32, 32, 19, 270, 330), '#ffd23a', 5) + line(arc(32, 32, 19, 330, 360), '#ff4b4b', 5)
      + line('M32 32 L44 20', K, 4.4) + line('M32 32 L44 20', '#ff4b4b', 2) + circ(32, 32, 4, '#fff', 2),

    /* Menue und Navigation */
    settings: () => f(gear(32, 32, 27, 20, 8), '#b8c4d6') + circ(32, 32, 9, '#3a4560', 2.6) + shine(22, 20, 3, 2, -40),
    back: () => f('M34 12 L16 30 L34 48 V38 H50 V22 H34 Z', '#fff') + glint('M22 30 H30') + shine(44, 26, 3, 1.6, -10),
    play: () => f('M20 10 L54 32 L20 54 Z', '#4be36a') + glint('M27 22 L36 28'),
    shop: () => ol('M22 24 V16 C22 6 42 6 42 16 V24', '#ff5a2a', 2.6) + f('M10 24 H54 L50 58 H14 Z', '#ff5a2a')
      + glint('M18 34 V48') + f(star(32, 42, 6, 2.6, 5), '#ffd23a', 1.6),
    quest: () => f('M14 12 H50 V52 H14 Z', '#fff3d6') + rect(10, 8, 44, 7, 3.5, '#ffcf3a') + rect(10, 49, 44, 7, 3.5, '#ffcf3a')
      + line('M22 22 H42 M22 30 H42 M22 38 H36', '#7a4dff', 3.2),
    check: () => ol('M10 34 L26 50 L54 16', '#4be36a', 7),
    cross: () => ol('M14 14 L50 50 M50 14 L14 50', '#ff4b4b', 7),
    chevron: () => ol('M24 14 L42 32 L24 50', '#fff', 5),
    plus: () => ol('M32 12 V52 M12 32 H52', '#fff', 6),
    pencil: () => f('M14 50 L18 36 L42 12 L52 22 L28 46 Z', '#ffcf3a') + f('M42 12 L46 8 L56 18 L52 22 Z', '#ff4fa0')
      + f('M14 50 L18 36 L28 46 Z', '#ffe7b0', 2.4),
    trash: () => rect(16, 20, 32, 36, 4, '#9aa8bd') + rect(12, 13, 40, 7, 3, '#b8c4d6')
      + line('M26 13 V9 H38 V13', K, 3) + line('M26 30 V48 M32 30 V48 M38 30 V48', K, 2.6),
    gift: () => rect(10, 26, 44, 28, 3, '#ff4fa0') + rect(8, 18, 48, 10, 3, '#ff7ac0') + rect(28, 18, 8, 36, 0, '#ffd23a', 2.4)
      + f('M32 18 C26 6 14 8 18 16 C20 19 26 18 32 18 Z', '#ffd23a') + f('M32 18 C38 6 50 8 46 16 C44 19 38 18 32 18 Z', '#ffd23a'),
    sparkle: () => f(star(32, 32, 26, 8, 4), '#fff3a0', 2.6),
    chart: () => rect(10, 34, 12, 22, 2, '#27c9b5') + rect(26, 22, 12, 34, 2, '#3f8dff') + rect(42, 12, 12, 44, 2, '#ffd23a'),
    fullscreen: () => ol('M8 22 V8 H22 M42 8 H56 V22 M56 42 V56 H42 M22 56 H8 V42', '#fff', 4.5)
  };

  const cache = {};
  const wrap = inner => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" class="ico-svg" aria-hidden="true">${inner}</svg>`;
  const UNKNOWN = () => circ(32, 32, 24, '#8fa0b8') + `<text x="32" y="44" font-size="34" text-anchor="middle" font-family="Arial Black,sans-serif" fill="#fff" stroke="${K}" stroke-width="2">?</text>`;

  const Icons = KA.Icons = {
    names: Object.keys(ICONS),
    has: name => Object.prototype.hasOwnProperty.call(ICONS, name),
    /* SVG-String mit viewBox 0 0 64 64. Unbekannte Namen bekommen ein neutrales Fragezeichen. */
    svg(name) {
      if (cache[name]) return cache[name];
      const fn = Icons.has(name) ? ICONS[name] : UNKNOWN;
      return (cache[name] = wrap(fn()));
    },
    /* Fertiges Element als HTML-String: <span class="ico cls">...</span> */
    html(name, cls) { return `<span class="ico${cls ? ' ' + cls : ''}">${Icons.svg(name)}</span>`; }
  };
})();
