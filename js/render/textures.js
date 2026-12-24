/* Krawall Arena - prozedurale Texturen (Besitzer: H3).
 * Alles entsteht zur Laufzeit auf Canvas: handgemalter Cartoon-Look, kraeftige Farben, seamless gekachelt.
 * Mipmaps, SRGB-Farbraum, Anisotropie aus KA.Gfx. Effekt-Atlas: 4x4 Zellen a 128 px, Index ueber KA.Textures.fx(name). */
(function () {
  'use strict';
  const KA = window.KA;
  const THREE = window.THREE;
  const TAU = Math.PI * 2;
  const THEMES = ['desert', 'forest', 'ice', 'city'];

  /* Zellen des Effekt-Atlas (Reihenfolge = Zellindex, zeilenweise von oben links) */
  const FX = {
    soft: 0, spark: 1, smoke: 2, star: 3, ring: 4, flash: 5, note: 6, leaf: 7,
    crescent: 8, shard: 9, glow: 10, bolt: 11, flame: 12, heart: 13, plus: 14, scorch: 15
  };

  /* Farben (RGB) je Thema */
  const FLOORS = {
    desert: { base: [240, 196, 116], tints: [[250, 222, 150], [218, 164, 84]], speck: [[168, 112, 48], [255, 240, 190]] },
    forest: { base: [116, 196, 84], tints: [[146, 218, 104], [84, 160, 62]], speck: [[48, 112, 40], [212, 244, 160]] },
    ice:    { base: [180, 228, 246], tints: [[222, 246, 255], [140, 200, 232]], speck: [[255, 255, 255], [110, 170, 214]] },
    city:   { base: [182, 178, 206], tints: [[202, 198, 222], [150, 146, 178]], speck: [[118, 114, 152], [236, 234, 250]] }
  };
  const WALLS = {
    desert: { base: [218, 126, 64], line: [120, 58, 28], hi: [250, 178, 110] },
    forest: { base: [150, 154, 122], line: [78, 82, 64], hi: [206, 210, 170] },
    ice:    { base: [172, 222, 248], line: [96, 160, 206], hi: [255, 255, 255] },
    city:   { base: [210, 98, 76], line: [246, 214, 200], hi: [255, 160, 130] }
  };
  const SOLIDS = {
    desert: [122, 74, 44], forest: [78, 62, 44], ice: [104, 140, 186], city: [62, 58, 90]
  };
  const OUTERS = {
    desert: [226, 182, 108], forest: [96, 164, 70], ice: [206, 236, 250], city: [150, 146, 176]
  };

  const canvases = {}, textures = {};
  let fallback = null;
  let ready = false;
  let restoreHooked = false;

  /* ---------- Malwerkzeuge ---------- */
  const rgba = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
  const shade = (c, k) => c.map(v => Math.max(0, Math.min(255, v * k)));
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /* Versatz-Punkte, damit Figuren am Kachelrand nahtlos auf der anderen Seite weiterlaufen */
  function offsets(w, h, x, y, r) {
    const out = [];
    for (let ox = -w; ox <= w; ox += w) for (let oy = -h; oy <= h; oy += h) {
      const cx = x + ox, cy = y + oy;
      if (cx + r < 0 || cy + r < 0 || cx - r > w || cy - r > h) continue;
      out.push(cx, cy);
    }
    return out;
  }

  function painter(w, h, seed) {
    const c = makeCanvas(w, h), g = c.getContext('2d'), r = new KA.RNG(seed);
    const P = {
      c, g, r, w, h,
      fill(col) { g.fillStyle = rgba(col, 1); g.fillRect(0, 0, w, h); },
      blob(x, y, rad, col, a) {
        const o = offsets(w, h, x, y, rad);
        for (let i = 0; i < o.length; i += 2) {
          const gr = g.createRadialGradient(o[i], o[i + 1], 0, o[i], o[i + 1], rad);
          gr.addColorStop(0, rgba(col, a));
          gr.addColorStop(1, rgba(col, 0));
          g.fillStyle = gr;
          g.beginPath(); g.arc(o[i], o[i + 1], rad, 0, TAU); g.fill();
        }
      },
      dot(x, y, rad, col, a) {
        const o = offsets(w, h, x, y, rad);
        g.fillStyle = rgba(col, a);
        for (let i = 0; i < o.length; i += 2) { g.beginPath(); g.arc(o[i], o[i + 1], rad, 0, TAU); g.fill(); }
      },
      ellipse(x, y, rx, ry, rot, col, a) {
        const o = offsets(w, h, x, y, Math.max(rx, ry));
        g.fillStyle = rgba(col, a);
        for (let i = 0; i < o.length; i += 2) { g.beginPath(); g.ellipse(o[i], o[i + 1], rx, ry, rot, 0, TAU); g.fill(); }
      },
      /* Pinselstrich, leicht gekruemmt */
      stroke(x, y, len, ang, wd, col, a, bend) {
        const o = offsets(w, h, x, y, len);
        g.strokeStyle = rgba(col, a); g.lineWidth = wd; g.lineCap = 'round';
        for (let i = 0; i < o.length; i += 2) {
          const x0 = o[i], y0 = o[i + 1], x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
          const mx = (x0 + x1) / 2 - Math.sin(ang) * len * (bend || 0), my = (y0 + y1) / 2 + Math.cos(ang) * len * (bend || 0);
          g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mx, my, x1, y1); g.stroke();
        }
      },
      /* Gezackter Linienzug (Risse, Blitze) */
      path(pts, col, a, wd) {
        const o = offsets(w, h, pts[0], pts[1], 200);
        g.strokeStyle = rgba(col, a); g.lineWidth = wd; g.lineJoin = 'round'; g.lineCap = 'round';
        for (let k = 0; k < o.length; k += 2) {
          const dx = o[k] - pts[0], dy = o[k + 1] - pts[1];
          g.beginPath();
          for (let i = 0; i < pts.length; i += 2) {
            const px = pts[i] + dx, py = pts[i + 1] + dy;
            if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.stroke();
        }
      },
      speckle(n, rmin, rmax, cols, a) {
        for (let i = 0; i < n; i++) {
          this.dot(r.range(0, w), r.range(0, h), r.range(rmin, rmax), r.pick(cols), a * r.range(0.5, 1));
        }
      },
      strokes(n, lenMin, lenMax, wdMin, wdMax, cols, a) {
        for (let i = 0; i < n; i++) {
          this.stroke(r.range(0, w), r.range(0, h), r.range(lenMin, lenMax), r.range(0, TAU), r.range(wdMin, wdMax), r.pick(cols), a * r.range(0.6, 1), r.range(-0.2, 0.2));
        }
      },
      /* Malerische Grundschicht: Grundfarbe, weiche Flecken, Pinselstriche, Spritzer */
      base(col, tints, speck) {
        this.fill(col);
        for (let i = 0; i < 9; i++) this.blob(r.range(0, w), r.range(0, h), r.range(w * 0.12, w * 0.3), r.pick(tints), 0.2);
        this.strokes(34, w * 0.05, w * 0.14, 2, 4.5, tints, 0.22);
        this.speckle(Math.round(w * 1.1), 0.5, 1.6, speck, 0.32);
      }
    };
    return P;
  }

  /* ---------- Boden ---------- */
  function genFloor(theme, v) {
    const S = 256, F = FLOORS[theme];
    const P = painter(S, S, 1000 + THEMES.indexOf(theme) * 97 + v * 13);
    const r = P.r, g = P.g;
    P.base(F.base, F.tints, F.speck);
    if (theme === 'desert') {
      for (let k = 0; k < 12; k++) P.ellipse(r.range(0, S), r.range(0, S), r.range(5, 10), r.range(3, 6), r.range(0, 3), shade(F.tints[1], 0.92), 0.55);
      for (let k = 0; k < 14; k++) {
        const x = r.range(0, S), y = r.range(0, S);
        P.path([x, y, x + r.range(-10, 10), y + r.range(8, 16), x + r.range(-14, 14), y + r.range(18, 30)], [168, 112, 52], 0.5, 1.4);
      }
    } else if (theme === 'forest') {
      for (let k = 0; k < 16; k++) {
        const x = r.range(0, S), y = r.range(0, S), ang = -Math.PI / 2 + r.range(-0.5, 0.5);
        P.stroke(x, y, r.range(9, 15), ang, 2.6, [46, 112, 40], 0.9, 0.1);
        P.stroke(x + 3, y, r.range(7, 12), ang + 0.3, 2.2, [190, 240, 140], 0.8, -0.1);
        P.stroke(x - 3, y, r.range(6, 11), ang - 0.3, 2.2, [70, 150, 60], 0.8, 0.1);
      }
      for (let k = 0; k < 6; k++) P.dot(r.range(0, S), r.range(0, S), r.range(2, 3.5), [250, 226, 120], 0.9);
    } else if (theme === 'ice') {
      for (let k = 0; k < 2 + v; k++) {
        const x = r.range(0, S), y = r.range(0, S);
        const pts = [x, y];
        for (let i = 0; i < 5; i++) pts.push(pts[pts.length - 2] + r.range(-8, 14), pts[pts.length - 1] + r.range(8, 18));
        P.path(pts, [120, 186, 222], 0.7, 3);
        P.path(pts, [255, 255, 255], 0.9, 1.4);
      }
      for (let k = 0; k < 9; k++) P.blob(r.range(0, S), r.range(0, S), r.range(10, 24), [255, 255, 255], 0.35);
    } else {
      /* Pflaster: Platten mit dunklen Fugen, Lage je Variante leicht versetzt */
      const off = (v * 37) % 128;
      for (let row = 0; row < 2; row++) {
        P.blob(64 + (row ? off : 0), row * 128 + 64, 60, F.tints[0], 0.18);
      }
      g.strokeStyle = rgba([110, 106, 146], 0.55); g.lineWidth = 3;
      for (let i = 0; i < 2; i++) {
        g.beginPath(); g.moveTo(0, i * 128 + 64 + off * 0.3); g.lineTo(S, i * 128 + 64 + off * 0.3); g.stroke();
        g.beginPath(); g.moveTo(i * 128 + 64 + off * 0.2, 0); g.lineTo(i * 128 + 64 + off * 0.2, S); g.stroke();
      }
      for (let k = 0; k < 8; k++) P.dot(r.range(0, S), r.range(0, S), r.range(1.2, 2.4), [255, 255, 255], 0.35);
    }
    return P.c;
  }

  /* Aussenbereich: groeberes Muster, dunkler, damit das Spielfeld sich absetzt */
  function genOuter(theme) {
    const S = 256, col = OUTERS[theme], P = painter(S, S, 5000 + THEMES.indexOf(theme) * 31);
    P.fill(col);
    for (let k = 0; k < 14; k++) P.blob(P.r.range(0, S), P.r.range(0, S), P.r.range(28, 60), shade(col, P.r.range(0.82, 1.1)), 0.35);
    P.strokes(40, 16, 40, 3, 6, [shade(col, 0.8), shade(col, 1.1)], 0.3);
    P.speckle(180, 0.8, 2, [shade(col, 0.7), [255, 255, 255]], 0.25);
    return P.c;
  }

  /* ---------- Mauern, Unzerstoerbares, Kiste, Gebuesch, Wasser, Ball ---------- */
  function genWall(theme) {
    const S = 256, W = WALLS[theme], P = painter(S, S, 7000 + THEMES.indexOf(theme) * 53), g = P.g, r = P.r;
    P.fill(W.base);
    P.blob(S * 0.3, S * 0.25, 90, W.hi, 0.3);
    P.blob(S * 0.8, S * 0.7, 80, shade(W.base, 0.8), 0.4);
    /* Steinreihen mit dunklen Fugen und heller Oberkante je Stein */
    const rows = 4, rh = S / rows;
    for (let row = 0; row < rows; row++) {
      let x = r.range(-40, 0);
      while (x < S) {
        const bw = r.range(70, 118), y = row * rh;
        const tone = mixc(W.base, W.hi, r.range(0, 0.25));
        g.fillStyle = rgba(tone, 1);
        g.fillRect(x + 4, y + 4, bw - 8, rh - 8);
        g.fillStyle = rgba(W.hi, 0.55);
        g.fillRect(x + 4, y + 4, bw - 8, 6);
        g.strokeStyle = rgba(W.line, 0.9); g.lineWidth = 6;
        g.strokeRect(x + 3, y + 3, bw - 6, rh - 6);
        x += bw;
      }
    }
    P.speckle(240, 0.6, 2.2, [W.line, W.hi], 0.35);
    if (theme === 'forest') {
      for (let k = 0; k < 9; k++) P.blob(r.range(0, S), r.range(S * 0.5, S), r.range(14, 28), [88, 160, 72], 0.7);
    } else if (theme === 'ice') {
      P.path([30, 40, 58, 92, 80, 150, 110, 210], [110, 178, 220], 0.8, 3);
      P.path([190, 20, 170, 80, 200, 120], [110, 178, 220], 0.7, 3);
    } else if (theme === 'desert') {
      P.strokes(18, 14, 30, 3, 5, [W.line], 0.35);
    } else {
      for (let k = 0; k < 6; k++) P.dot(r.range(0, S), r.range(0, S), r.range(3, 5), [255, 236, 214], 0.4);
    }
    /* dicker Rahmen, damit jeder Block wie gemalt wirkt */
    g.strokeStyle = rgba(W.line, 1); g.lineWidth = 8; g.strokeRect(4, 4, S - 8, S - 8);
    return P.c;
  }

  function genSolid(theme) {
    const S = 256, base = SOLIDS[theme], P = painter(S, S, 9000 + THEMES.indexOf(theme) * 71), g = P.g, r = P.r;
    P.base(base, [shade(base, 1.25), shade(base, 0.7)], [shade(base, 0.5), shade(base, 1.4)]);
    for (let k = 0; k < 4; k++) {
      const x = r.range(0, S), y = r.range(0, S), pts = [x, y];
      for (let i = 0; i < 4; i++) pts.push(pts[pts.length - 2] + r.range(-30, 30), pts[pts.length - 1] + r.range(-30, 30));
      P.path(pts, shade(base, 0.45), 0.85, 3);
    }
    g.strokeStyle = rgba(shade(base, 0.4), 1); g.lineWidth = 10; g.strokeRect(5, 5, S - 10, S - 10);
    return P.c;
  }

  function genCrate() {
    const S = 256, P = painter(S, S, 11000), g = P.g, r = P.r;
    const wood = [214, 150, 76], dark = [126, 72, 34];
    P.fill(wood);
    for (let i = 0; i < 4; i++) {
      const y = i * 64;
      g.fillStyle = rgba(mixc(wood, [255, 220, 150], r.range(0, 0.3)), 1);
      g.fillRect(0, y + 6, S, 52);
      g.fillStyle = rgba(dark, 1); g.fillRect(0, y, S, 6);
    }
    P.strokes(26, 16, 36, 2, 3.5, [dark, [240, 196, 130]], 0.3);
    g.strokeStyle = rgba(dark, 1); g.lineWidth = 16;
    g.strokeRect(10, 10, S - 20, S - 20);
    g.beginPath(); g.moveTo(16, 16); g.lineTo(S - 16, S - 16); g.moveTo(S - 16, 16); g.lineTo(16, S - 16); g.stroke();
    g.fillStyle = rgba([92, 56, 30], 1);
    [[22, 22], [S - 22, 22], [22, S - 22], [S - 22, S - 22]].forEach(p => { g.beginPath(); g.arc(p[0], p[1], 6, 0, TAU); g.fill(); });
    return P.c;
  }

  function genBush() {
    const S = 256, P = painter(S, S, 13000), g = P.g, r = P.r;
    P.fill([84, 196, 92]);
    for (let k = 0; k < 40; k++) {
      const x = r.range(0, S), y = r.range(0, S), rad = r.range(14, 30);
      P.blob(x, y, rad, r.pick([[130, 226, 120], [46, 150, 66], [96, 204, 100]]), 0.75);
    }
    for (let k = 0; k < 90; k++) {
      const x = r.range(0, S), y = r.range(0, S), a = r.range(-1.2, 1.2) - Math.PI / 2 * 0;
      P.stroke(x, y, r.range(8, 16), r.range(0, TAU), 2.2, r.pick([[168, 240, 150], [40, 120, 56]]), 0.65, 0.2);
    }
    P.speckle(120, 0.6, 1.8, [[30, 100, 44], [200, 255, 180]], 0.35);
    return P.c;
  }

  /* Gebuesch v2: Verlauf hell oben, dunkle Basis, gemalte Blatt-Tupfer */
  function genBush2() {
    const S = 256, P = painter(S, S, 13100), g = P.g, r = P.r;
    const gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, rgba([168, 240, 132], 1));
    gr.addColorStop(0.55, rgba([96, 190, 90], 1));
    gr.addColorStop(1, rgba([36, 112, 56], 1));
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    for (let k = 0; k < 70; k++) P.blob(r.range(0, S), r.range(0, S), r.range(12, 26), r.pick([[200, 252, 160], [44, 128, 60], [120, 214, 104]]), 0.5);
    for (let k = 0; k < 170; k++) P.dot(r.range(0, S), r.range(0, S), r.range(2.5, 6), r.pick([[226, 255, 190], [62, 154, 72], [28, 94, 44]]), 0.7);
    P.speckle(90, 0.6, 1.6, [[236, 255, 210]], 0.5);
    return P.c;
  }

  /* Eis-Gebuesch: tuerkis mit weissen Schneespitzen */
  function genBushIce() {
    const S = 256, P = painter(S, S, 13200), g = P.g, r = P.r;
    const gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, rgba([236, 255, 252], 1));
    gr.addColorStop(0.5, rgba([110, 226, 214], 1));
    gr.addColorStop(1, rgba([34, 128, 140], 1));
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    for (let k = 0; k < 60; k++) P.blob(r.range(0, S), r.range(0, S), r.range(12, 26), r.pick([[255, 255, 255], [60, 170, 170], [150, 240, 230]]), 0.5);
    for (let k = 0; k < 150; k++) P.dot(r.range(0, S), r.range(0, S), r.range(2.5, 6), r.pick([[255, 255, 255], [40, 140, 150], [200, 250, 245]]), 0.7);
    return P.c;
  }

  /* Netz fuer Tore: weisse Maschen auf transparentem Grund (Farbe kommt vom Material) */
  function genNet() {
    const S = 128, c = makeCanvas(S, S), g = c.getContext('2d');
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 5;
    for (let i = 0; i <= S; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
    }
    return c;
  }

  function genWater() {
    const S = 256, P = painter(S, S, 15000), g = P.g, r = P.r;
    P.fill([64, 186, 232]);
    for (let k = 0; k < 14; k++) P.blob(r.range(0, S), r.range(0, S), r.range(24, 60), [40, 150, 214], 0.4);
    for (let k = 0; k < 18; k++) {
      const x = r.range(0, S), y = r.range(0, S), a = r.range(0.5, 2.6);
      P.stroke(x, y, r.range(20, 40), a, 3, [196, 244, 255], 0.55, 0.25);
    }
    P.speckle(90, 0.6, 1.8, [[255, 255, 255]], 0.5);
    return P.c;
  }

  function genBall() {
    const S = 256, P = painter(S, S, 17000), g = P.g;
    P.fill([255, 178, 36]);
    /* Ball mit dunklen Bahnen und hellem Glanz */
    g.fillStyle = rgba([40, 30, 60], 1);
    for (let i = 0; i < 5; i++) {
      g.beginPath(); g.arc(S / 2, S / 2, 40 + i * 0.1, i * TAU / 5, i * TAU / 5 + 0.7); g.lineTo(S / 2, S / 2); g.fill();
    }
    g.strokeStyle = rgba([40, 30, 60], 1); g.lineWidth = 10;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(S / 2, S / 2, 98, i * TAU / 4 + 0.3, i * TAU / 4 + 1.1); g.stroke(); }
    P.blob(S * 0.35, S * 0.3, 40, [255, 255, 255], 0.7);
    return P.c;
  }

  /* ---------- Markierungen (werden im Boden-Bild eingeblendet) ---------- */
  function genMark(kind) {
    const S = 128, c = makeCanvas(S, S), g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    const stripes = (col, a) => {
      g.save(); g.beginPath(); g.rect(6, 6, S - 12, S - 12); g.clip();
      g.strokeStyle = rgba(col, a); g.lineWidth = 16;
      for (let i = -S; i < S * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke(); }
      g.restore();
    };
    const ring = (col, a, w, rad) => {
      g.strokeStyle = rgba(col, a); g.lineWidth = w;
      g.beginPath(); g.arc(S / 2, S / 2, rad, 0, TAU); g.stroke();
    };
    if (kind === 'goal0') { stripes([47, 155, 255], 0.75); g.strokeStyle = rgba([255, 255, 255], 0.9); g.lineWidth = 8; g.strokeRect(6, 6, S - 12, S - 12); }
    else if (kind === 'goal1') { stripes([255, 75, 75], 0.75); g.strokeStyle = rgba([255, 255, 255], 0.9); g.lineWidth = 8; g.strokeRect(6, 6, S - 12, S - 12); }
    else if (kind === 'safe') { ring([255, 210, 60], 0.9, 12, 46); ring([255, 240, 170], 0.5, 6, 30); }
    else if (kind === 'mine') { ring([192, 75, 255], 0.85, 10, 44); const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 40); gr.addColorStop(0, rgba([192, 75, 255], 0.6)); gr.addColorStop(1, rgba([192, 75, 255], 0)); g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, 40, 0, TAU); g.fill(); }
    else if (kind === 'spawn') { const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 56); gr.addColorStop(0, rgba([255, 255, 255], 0.55)); gr.addColorStop(1, rgba([255, 255, 255], 0)); g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, 56, 0, TAU); g.fill(); }
    else { ring([255, 255, 255], 0.7, 8, 46); }
    return c;
  }

  /* ---------- Effekt-Atlas (4x4 Zellen a 128 px) ---------- */
  function genFx() {
    const c = makeCanvas(512, 512), g = c.getContext('2d');
    g.clearRect(0, 0, 512, 512);
    const cellFn = {
      soft(gg) { const gr = gg.createRadialGradient(0, 0, 0, 0, 0, 56); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = gr; gg.beginPath(); gg.arc(0, 0, 56, 0, TAU); gg.fill(); },
      glow(gg) { const gr = gg.createRadialGradient(0, 0, 0, 0, 0, 58); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = gr; gg.beginPath(); gg.arc(0, 0, 58, 0, TAU); gg.fill(); },
      spark(gg) {
        const pts = [[0, -56], [10, -10], [56, 0], [10, 10], [0, 56], [-10, 10], [-56, 0], [-10, -10]];
        gg.fillStyle = '#ffffff'; gg.beginPath(); pts.forEach((p, i) => i ? gg.lineTo(p[0], p[1]) : gg.moveTo(p[0], p[1])); gg.closePath(); gg.fill();
        const gr = gg.createRadialGradient(0, 0, 0, 0, 0, 22); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = gr; gg.beginPath(); gg.arc(0, 0, 22, 0, TAU); gg.fill();
      },
      smoke(gg) {
        const rr = new KA.RNG(77);
        for (let i = 0; i < 8; i++) {
          const x = rr.range(-26, 26), y = rr.range(-26, 26), rad = rr.range(20, 30);
          const gr = gg.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          gg.fillStyle = gr; gg.beginPath(); gg.arc(x, y, rad, 0, TAU); gg.fill();
        }
      },
      star(gg) {
        gg.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? 22 : 52; gg.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
        gg.closePath(); gg.fillStyle = '#ffffff'; gg.fill();
        gg.strokeStyle = 'rgba(150,150,150,0.9)'; gg.lineWidth = 4; gg.lineJoin = 'round'; gg.stroke();
      },
      ring(gg) {
        gg.strokeStyle = 'rgba(255,255,255,0.35)'; gg.lineWidth = 22; gg.beginPath(); gg.arc(0, 0, 44, 0, TAU); gg.stroke();
        gg.strokeStyle = 'rgba(255,255,255,1)'; gg.lineWidth = 9; gg.beginPath(); gg.arc(0, 0, 44, 0, TAU); gg.stroke();
      },
      flash(gg) {
        gg.beginPath();
        for (let i = 0; i < 16; i++) { const a = i * TAU / 16, rr2 = i % 2 ? 20 : 56; gg.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
        gg.closePath(); gg.fillStyle = '#ffffff'; gg.fill();
      },
      note(gg) {
        gg.fillStyle = '#ffffff'; gg.strokeStyle = '#ffffff';
        gg.beginPath(); gg.ellipse(-14, 30, 20, 14, -0.4, 0, TAU); gg.fill();
        gg.lineWidth = 9; gg.beginPath(); gg.moveTo(5, 28); gg.lineTo(5, -30); gg.stroke();
        gg.lineWidth = 9; gg.beginPath(); gg.moveTo(5, -30); gg.quadraticCurveTo(30, -22, 30, 2); gg.stroke();
      },
      leaf(gg) {
        gg.fillStyle = '#ffffff'; gg.beginPath(); gg.ellipse(0, 0, 50, 26, -0.6, 0, TAU); gg.fill();
        gg.strokeStyle = 'rgba(60,60,60,0.35)'; gg.lineWidth = 3; gg.beginPath(); gg.moveTo(-40, 30); gg.lineTo(40, -26); gg.stroke();
      },
      crescent(gg) {
        gg.strokeStyle = '#ffffff'; gg.lineWidth = 18; gg.lineCap = 'round';
        gg.beginPath(); gg.arc(0, 0, 44, -1.2, 1.2); gg.stroke();
        gg.lineWidth = 8; gg.strokeStyle = 'rgba(255,255,255,0.6)'; gg.beginPath(); gg.arc(0, 0, 56, -1.3, 1.3); gg.stroke();
      },
      shard(gg) {
        gg.fillStyle = '#ffffff'; gg.beginPath(); gg.moveTo(0, -56); gg.lineTo(24, 0); gg.lineTo(0, 56); gg.lineTo(-24, 0); gg.closePath(); gg.fill();
        gg.fillStyle = 'rgba(255,255,255,0.55)'; gg.beginPath(); gg.moveTo(0, -56); gg.lineTo(8, 0); gg.lineTo(0, 20); gg.closePath(); gg.fill();
      },
      bolt(gg) {
        const pts = [[-12, -58], [6, -20], [-6, -18], [14, 20], [0, 22], [12, 58]];
        gg.strokeStyle = 'rgba(255,255,255,0.45)'; gg.lineWidth = 20; gg.lineJoin = 'miter';
        gg.beginPath(); pts.forEach((p, i) => i ? gg.lineTo(p[0], p[1]) : gg.moveTo(p[0], p[1])); gg.stroke();
        gg.strokeStyle = '#ffffff'; gg.lineWidth = 8; gg.stroke();
      },
      flame(gg) {
        gg.fillStyle = '#ffffff'; gg.beginPath(); gg.moveTo(0, -56);
        gg.bezierCurveTo(30, -20, 40, 20, 0, 50); gg.bezierCurveTo(-40, 20, -30, -20, 0, -56); gg.fill();
      },
      heart(gg) {
        gg.fillStyle = '#ffffff'; gg.beginPath(); gg.moveTo(0, 46);
        gg.bezierCurveTo(-64, 0, -40, -52, 0, -22); gg.bezierCurveTo(40, -52, 64, 0, 0, 46); gg.fill();
      },
      plus(gg) {
        gg.fillStyle = '#ffffff';
        gg.beginPath(); gg.roundRect ? gg.roundRect(-12, -50, 24, 100, 8) : gg.rect(-12, -50, 24, 100); gg.fill();
        gg.beginPath(); gg.roundRect ? gg.roundRect(-50, -12, 100, 24, 8) : gg.rect(-50, -12, 100, 24); gg.fill();
      },
      scorch(gg) {
        const gr = gg.createRadialGradient(0, 0, 4, 0, 0, 56); gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        gg.fillStyle = gr; gg.beginPath(); gg.arc(0, 0, 56, 0, TAU); gg.fill();
        gg.strokeStyle = 'rgba(0,0,0,0.7)'; gg.lineWidth = 3;
        for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3; gg.beginPath(); gg.moveTo(0, 0); gg.lineTo(Math.cos(a) * 46, Math.sin(a) * 46); gg.stroke(); }
      }
    };
    Object.keys(FX).forEach(name => {
      const idx = FX[name], col = idx % 4, row = Math.floor(idx / 4);
      g.save(); g.translate(col * 128 + 64, row * 128 + 64);
      cellFn[name](g);
      g.restore();
    });
    /* Farbe kommt aus der Instanzfarbe: RGB ueberall 255, nur die Alpha-Kante bleibt. Verhindert dunkle Saeume beim Filtern. */
    const id = g.getImageData(0, 0, 512, 512), d = id.data;
    for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; }
    g.putImageData(id, 0, 0);
    return c;
  }

  /* ---------- Texturobjekte ---------- */
  function toTexture(canvas) {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = KA.Gfx.anisotropy || 1;
    t.needsUpdate = true;
    return t;
  }

  function put(name, canvas) {
    canvases[name] = canvas;
    textures[name] = toTexture(canvas);
  }

  const tick = () => new Promise(res => setTimeout(res, 0));

  /* Erzeugt alle Texturen. onProgress(0..1). Gibt ein Promise zurueck. */
  async function generate(onProgress) {
    const steps = [];
    THEMES.forEach(t => {
      for (let v = 0; v < 3; v++) steps.push(() => put('floor_' + t + '_' + v, genFloor(t, v)));
      steps.push(() => put('outer_' + t, genOuter(t)));
      steps.push(() => put('wall_' + t, genWall(t)));
      steps.push(() => put('solid_' + t, genSolid(t)));
    });
    steps.push(() => put('crate', genCrate()));
    steps.push(() => put('bush', genBush2()));
    steps.push(() => put('net', genNet()));
    steps.push(() => put('bushIce', genBushIce()));
    steps.push(() => put('water', genWater()));
    steps.push(() => put('ball', genBall()));
    ['goal0', 'goal1', 'safe', 'mine', 'spawn', 'zone'].forEach(k => steps.push(() => put('mark_' + k, genMark(k))));
    steps.push(() => put('fx', genFx()));
    let i = 0;
    for (const fn of steps) {
      fn();
      i++;
      if (onProgress) onProgress(i / steps.length);
      if (i % 4 === 0) await tick();
    }
    fallback = toTexture(genMark('zone'));
    if (!restoreHooked) { KA.Gfx.onRestored(refresh); restoreHooked = true; }
    ready = true;
  }

  function get(name) {
    if (textures[name]) return textures[name];
    console.warn('[KA.Textures] unbekannte Textur: ' + name);
    return fallback;
  }

  /* Roh-Canvas, z. B. zum Einmalen in den Boden */
  function canvas(name) { return canvases[name] || null; }

  /* Zellindex im Effekt-Atlas */
  function fx(name) { return FX[name] == null ? 0 : FX[name]; }

  /* Nach Kontextverlust: GPU-Objekte neu hochladen lassen */
  function refresh() {
    Object.keys(textures).forEach(k => { const t = textures[k]; t.dispose(); t.needsUpdate = true; });
  }

  KA.Textures = {
    THEMES, FX, generate, get, canvas, fx, refresh,
    get ready() { return ready; }
  };
})();
