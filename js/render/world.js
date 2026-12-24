/* Krawall Arena - 3D-Welt (Besitzer: H3).
 * KA.World.build(sim, localTeam) baut die Match-Welt aus sim.map:
 * Boden als gebackenes Canvas-Bild (Kachelraster, Dekor, Kontaktschatten, Markierungen eingemalt; bei tileBreak
 * wird der betroffene Bereich neu gemalt), Mauern/Kisten/Gebuesch in 11x11-Kachel-Bloecken (InstancedMeshes, mit Culling),
 * Tore mit Rahmen und Netz, Deko ausserhalb des Feldes, Wasser als Shader, Pickups, Gemine (Modus gemgrab),
 * Strukturen und Ball (jeden Frame durch W.update synchronisiert). W.dispose gibt alles Matchbezogene frei. */
(function () {
  'use strict';
  const KA = window.KA;
  const THREE = window.THREE;
  const T = KA.T;
  const TAU = Math.PI * 2;
  const CH = 11;                                                    // Kantenlaenge eines Instanz-Blocks in Kacheln
  const clamp = KA.util.clamp, lerp = KA.util.lerp, smooth = KA.util.smooth;

  /* ---------- Hilfen ---------- */
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), SV = new THREE.Vector3(), E = new THREE.Euler();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const lin = hex => new THREE.Color(hex).toArray();

  /* deterministischer Pseudozufall je Kachel, 0..1 */
  function hash2(x, y, s) {
    let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul((s | 0) + 7, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function setM(mesh, i, x, y, z, sx, sy, sz, ry) {
    P.set(x, y, z); SV.set(sx, sy, sz); E.set(0, ry || 0, 0);
    Q.setFromEuler(E);
    M.compose(P, Q, SV);
    mesh.setMatrixAt(i, M);
  }

  function instMesh(geo, mat, count, name, culled) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    m.count = count;
    m.name = name || 'inst';
    m.frustumCulled = !!culled;
    return m;
  }

  /* Gerundeter Quader, Normalen analytisch. Oberseite hell, Vorderseite deutlich dunkler (lesbare Kanten). */
  function roundedBox(sx, sy, sz, rad, seg) {
    const g = new THREE.BoxGeometry(sx, sy, sz, seg, seg, seg);
    const pos = g.attributes.position, nor = g.attributes.normal;
    const ix = sx / 2 - rad, iy = sy / 2 - rad, iz = sz / 2 - rad;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const cx = clamp(vx, -ix, ix), cy = clamp(vy, -iy, iy), cz = clamp(vz, -iz, iz);
      let dx = vx - cx, dy = vy - cy, dz = vz - cz;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len; dy /= len; dz /= len;
      pos.setXYZ(i, cx + dx * rad, cy + dy * rad, cz + dz * rad);
      nor.setXYZ(i, dx, dy, dz);
      const k = clamp(0.72 + 0.46 * Math.max(0, dy) + 0.04 * Math.max(0, dz) - 0.14 * Math.max(0, -dy), 0.5, 1.2);
      col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    pos.needsUpdate = true; nor.needsUpdate = true;
    g.computeBoundingSphere();
    return g;
  }

  /* Verschmilzt Teile (Geometrie, Matrix, Grundfarbe) zu einer Geometrie mit Vertex-Farben */
  function mergeParts(parts) {
    let total = 0;
    const flat = parts.map(p => {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      total += g.attributes.position.count;
      return { g, m: p.m, col: p.col, temp: g !== p.geo };
    });
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
    let o = 0;
    flat.forEach(f => {
      const A = f.g.attributes.position, N = f.g.attributes.normal, U = f.g.attributes.uv;
      nm.getNormalMatrix(f.m);
      for (let i = 0; i < A.count; i++, o++) {
        v.fromBufferAttribute(A, i).applyMatrix4(f.m);
        pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
        n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nor[o * 3] = n.x; nor[o * 3 + 1] = n.y; nor[o * 3 + 2] = n.z;
        const k = clamp(0.8 + 0.3 * Math.max(0, n.y) + 0.06 * n.z, 0.55, 1.15);
        col[o * 3] = f.col[0] * k; col[o * 3 + 1] = f.col[1] * k; col[o * 3 + 2] = f.col[2] * k;
        if (U) { uv[o * 2] = U.getX(i); uv[o * 2 + 1] = U.getY(i); }
      }
      if (f.temp) f.g.dispose();
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    return geo;
  }

  function xform(px, py, pz, sx, sy, sz, rx, ry) {
    P.set(px, py, pz); SV.set(sx || 1, sy || 1, sz || 1); E.set(rx || 0, ry || 0, 0);
    Q.setFromEuler(E);
    return new THREE.Matrix4().compose(P.clone(), Q.clone(), SV.clone());
  }

  /* ---------- Geteilte Geometrien (einmal erzeugt, bleiben bestehen) ---------- */
  const shared = {};
  function sg(name, make) { if (!shared[name]) shared[name] = make(); return shared[name]; }
  /* Polyeder sind bereits nicht indiziert: Normalen pro Flaeche ergibt facettierte Kristalle */
  const flatFaces = g => { g.computeVertexNormals(); return g; };
  const geoWall = () => sg('wall', () => roundedBox(0.98, 1, 0.98, 0.07, 3));
  const geoSolid = () => sg('solid', () => roundedBox(0.98, 1, 0.98, 0.08, 2));
  const geoCrate = () => sg('crate', () => roundedBox(0.9, 0.9, 0.9, 0.08, 2));
  const geoGem = () => sg('gem', () => flatFaces(new THREE.OctahedronGeometry(0.2, 0)).scale(0.72, 1.25, 0.72));
  const geoPower = () => sg('power', () => roundedBox(0.46, 0.46, 0.46, 0.12, 2));
  const geoBall = () => sg('ball', () => new THREE.SphereGeometry(0.34, 16, 12));
  const geoCrystal = () => sg('crystal', () => flatFaces(new THREE.OctahedronGeometry(0.3, 0)).scale(0.8, 1.7, 0.8));
  const geoBox = () => sg('box1', () => new THREE.BoxGeometry(1, 1, 1));

  /* Gebuesch v2: sechs Kugel-Lappen pro Kachel, Normalen radial (glatt, auch bei niedrigem Polygon-Netz) */
  function bushGeometry() {
    const lobes = [[0, 0.42, 0, 0.5], [0.3, 0.32, 0.18, 0.4], [-0.28, 0.3, -0.2, 0.4], [0.2, 0.3, -0.32, 0.36], [-0.22, 0.3, 0.3, 0.36], [0.02, 0.78, -0.06, 0.34]];
    const cols = [[0.46, 0.8, 0.38], [0.4, 0.78, 0.36], [0.36, 0.7, 0.32], [0.42, 0.8, 0.4], [0.38, 0.74, 0.34], [0.5, 0.9, 0.46]];
    const parts = lobes.map((b, i) => {
      const g = new THREE.IcosahedronGeometry(b[3], 0);
      const pa = g.attributes.position, na = g.attributes.normal;
      for (let k = 0; k < pa.count; k++) {
        const x = pa.getX(k), y = pa.getY(k), z = pa.getZ(k), l = Math.hypot(x, y, z) || 1;
        na.setXYZ(k, x / l, y / l, z / l);
      }
      na.needsUpdate = true;
      return { geo: g, m: xform(b[0], b[1], b[2], 1, 0.9, 1, 0, i * 0.9), col: cols[i] };
    });
    return mergeParts(parts);
  }

  /* Deko ausserhalb des Feldes je Thema: zwei Typen */
  const propCache = {};
  function propGeometries(theme) {
    if (propCache[theme]) return propCache[theme];
    const A = [], B = [];
    if (theme === 'desert') {
      A.push({ geo: new THREE.CylinderGeometry(0.16, 0.18, 1.2, 7), m: xform(0, 0.6, 0), col: [0.27, 0.62, 0.32] });
      A.push({ geo: new THREE.CylinderGeometry(0.1, 0.11, 0.5, 6), m: xform(0.2, 0.7, 0, 1, 1, 1, 0, 0), col: [0.27, 0.62, 0.32] });
      A.push({ geo: new THREE.CylinderGeometry(0.1, 0.11, 0.42, 6), m: xform(-0.2, 0.55, 0.05), col: [0.27, 0.62, 0.32] });
      B.push({ geo: new THREE.DodecahedronGeometry(0.5, 0).scale(1, 0.7, 1), m: xform(0, 0.25, 0), col: [0.86, 0.56, 0.36] });
    } else if (theme === 'forest') {
      A.push({ geo: new THREE.CylinderGeometry(0.08, 0.1, 0.5, 6), m: xform(0, 0.25, 0), col: [0.46, 0.3, 0.18] });
      A.push({ geo: new THREE.ConeGeometry(0.6, 1.0, 7), m: xform(0, 1.0, 0), col: [0.16, 0.46, 0.26] });
      A.push({ geo: new THREE.ConeGeometry(0.46, 0.9, 7), m: xform(0, 1.55, 0), col: [0.2, 0.54, 0.3] });
      B.push({ geo: new THREE.IcosahedronGeometry(0.6, 0).scale(1, 0.7, 1), m: xform(0, 0.25, 0), col: [0.56, 0.58, 0.52] });
    } else if (theme === 'ice') {
      A.push({ geo: new THREE.ConeGeometry(0.3, 1.5, 5), m: xform(0, 0.75, 0), col: [0.74, 0.92, 1.0] });
      A.push({ geo: new THREE.ConeGeometry(0.2, 0.9, 5), m: xform(0.3, 0.45, 0.1, 1, 1, 1, 0, -0.5), col: [0.84, 0.95, 1.0] });
      B.push({ geo: new THREE.DodecahedronGeometry(0.6, 0).scale(1, 0.5, 1), m: xform(0, 0.2, 0), col: [0.96, 0.99, 1.0] });
    } else {
      A.push({ geo: new THREE.BoxGeometry(1, 1, 1), m: xform(0, 0.5, 0, 0.9, 1, 0.9), col: [0.5, 0.48, 0.66] });
      B.push({ geo: new THREE.BoxGeometry(0.9, 0.5, 0.9), m: xform(0, 0.25, 0), col: [0.42, 0.74, 0.5] });
    }
    propCache[theme] = { a: mergeParts(A), b: mergeParts(B) };
    return propCache[theme];
  }

  /* Ersatz fuer KA.Characters.createTurret, solange H4 das nicht liefert */
  function fallbackTurret(color) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(sg('tbase', () => new THREE.CylinderGeometry(0.34, 0.4, 0.5, 8).translate(0, 0.25, 0)), KA.Gfx.toon(color));
    const head = new THREE.Mesh(sg('thead', () => new THREE.BoxGeometry(0.46, 0.36, 0.5).translate(0, 0.66, 0)), KA.Gfx.toon('#ffffff'));
    const barrel = new THREE.Mesh(sg('tbar', () => new THREE.CylinderGeometry(0.08, 0.08, 0.5, 6).rotateX(Math.PI / 2).translate(0, 0.66, 0.42)), KA.Gfx.toon('#3a3350'));
    g.add(base, head, barrel);
    return { object3D: g, update(dt, o) { g.rotation.y = Math.PI / 2 - (o && o.facing != null ? o.facing : 0); }, dispose() {} };
  }

  /* Themen-Farben: Dekor, Gebuesch-Toenung, Grossflaechen-Tonung */
  const DECOR = {
    desert: { tuft: [168, 160, 78], flower: [[255, 150, 200], [255, 242, 160]], stone: [176, 138, 92], bush: '#e2e46a' },
    forest: { tuft: [46, 138, 60], flower: [[255, 255, 255], [255, 224, 102], [255, 138, 216]], stone: [122, 127, 106], bush: '#ffffff' },
    ice: { tuft: [214, 242, 255], flower: [[255, 255, 255]], stone: [170, 226, 245], bush: '#8ef0e0' },
    city: { tuft: [96, 178, 122], flower: [[255, 210, 58]], stone: [143, 138, 168], bush: '#9fdc86' }
  };

  /* ---------- Welt bauen ---------- */
  function build(sim, localTeam) {
    const map = sim.map;
    const w = map.w, h = map.h;
    const theme = KA.Textures.THEMES.includes(map.theme) ? map.theme : 'desert';
    const dec = DECOR[theme];
    const level = KA.Gfx.level;
    const S = level === 'high' ? 40 : level === 'mid' ? 32 : 24;     // Pixel je Kachel im Bodenbild
    const lt = localTeam | 0;
    const group = new THREE.Group();
    group.name = 'world';
    const ownTex = [], ownMat = [], ownGeo = [], ownInst = [];
    const colorFor = team => KA.TEAM_COLORS[(team | 0) === lt ? 0 : 1];
    const broken = new Set();                                       // zerstoerte Kacheln (Schluessel ty*w+tx)
    const key = (tx, ty) => ty * w + tx;

    /* Kachelgruppen */
    const tiles = { wall: [], solid: [], crate: [], bush: [], water: [], goal0: [], goal1: [] };
    for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
      const t = map.get(tx, ty);
      if (t === T.WALL) tiles.wall.push([tx, ty]);
      else if (t === T.SOLID) tiles.solid.push([tx, ty]);
      else if (t === T.CRATE) tiles.crate.push([tx, ty]);
      else if (t === T.BUSH) tiles.bush.push([tx, ty]);
      else if (t === T.WATER) tiles.water.push([tx, ty]);
      else if (t === T.GOAL0) tiles.goal0.push([tx, ty]);
      else if (t === T.GOAL1) tiles.goal1.push([tx, ty]);
    }

    /* ---- Boden: Bake ---- */
    const bc = document.createElement('canvas');
    bc.width = w * S; bc.height = h * S;
    const bg = bc.getContext('2d');
    bg.imageSmoothingEnabled = true;
    bg.imageSmoothingQuality = 'high';
    const tileType = (tx, ty) => (broken.has(key(tx, ty)) ? T.FLOOR : map.get(tx, ty));
    const isBlock = (tx, ty) => { if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false; const t = tileType(tx, ty); return t === T.WALL || t === T.SOLID || t === T.CRATE; };
    const isBushT = (tx, ty) => { if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false; return tileType(tx, ty) === T.BUSH; };
    /* Grossflaechige Helligkeitsflecken (fest pro Karte, damit Neuzeichnen passt) */
    const mr = new KA.RNG(777 + w * 31 + h);
    const MOT = [];
    for (let k = 0; k < 16; k++) MOT.push([mr.range(0, w * S), mr.range(0, h * S), mr.range(S * 2, S * 5), k % 2]);
    const marks = map.markers || {};
    const markList = [['S', 'safe'], ['T', 'safe'], ['O', 'zone'], ['K', 'spawn']];
    const markPts = [];
    markList.forEach(([ch, name]) => (marks[ch] || []).forEach(p => markPts.push([Math.floor(p.x), Math.floor(p.y), name, 0.85])));
    ((map.spawns || {}).P || []).forEach(p => markPts.push([Math.floor(p.x), Math.floor(p.y), 'spawn', 0.8]));

    /* Malt den Bereich x0..x1, y0..y1 (Kacheln) komplett neu */
    function paintRegion(x0, y0, x1, y1) {
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w - 1, x1); y1 = Math.min(h - 1, y1);
      if (x0 > x1 || y0 > y1) return;
      bg.save();
      bg.beginPath(); bg.rect(x0 * S, y0 * S, (x1 - x0 + 1) * S, (y1 - y0 + 1) * S); bg.clip();
      /* 1. Boden je Kachel: Variante, Drehung, Wasser, Tor */
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const v = Math.floor(hash2(tx, ty, 3) * 3) % 3, rot = Math.floor(hash2(tx, ty, 9) * 4) * Math.PI / 2;
        bg.save();
        bg.translate(tx * S + S / 2, ty * S + S / 2);
        bg.rotate(rot);
        bg.drawImage(KA.Textures.canvas('floor_' + theme + '_' + v), -S / 2, -S / 2, S, S);
        bg.restore();
        const t = tileType(tx, ty);
        if (t === T.WATER) { bg.fillStyle = 'rgba(16,86,160,0.5)'; bg.fillRect(tx * S, ty * S, S, S); }
        if (t === T.GOAL0 || t === T.GOAL1) bg.drawImage(KA.Textures.canvas((t === T.GOAL0) === (lt === 0) ? 'mark_goal0' : 'mark_goal1'), tx * S, ty * S, S, S);
      }
      /* 2. Grossflaechige Tonung */
      MOT.forEach(m => {
        const gr = bg.createRadialGradient(m[0], m[1], 0, m[0], m[1], m[2]);
        const c = m[3] ? '0,0,0' : '255,255,255';
        gr.addColorStop(0, 'rgba(' + c + ',' + (m[3] ? 0.07 : 0.1) + ')');
        gr.addColorStop(1, 'rgba(' + c + ',0)');
        bg.fillStyle = gr;
        bg.fillRect(m[0] - m[2], m[1] - m[2], m[2] * 2, m[2] * 2);
      });
      /* 3. Kachelraster (dezent) und Dekor auf freien Boden-Kacheln */
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const t = tileType(tx, ty);
        if (t !== T.FLOOR) continue;
        if ((tx + ty) & 1) { bg.fillStyle = 'rgba(40,30,70,0.05)'; bg.fillRect(tx * S, ty * S, S, S); }
        bg.strokeStyle = 'rgba(40,30,70,0.09)'; bg.lineWidth = Math.max(1, S * 0.04);
        bg.strokeRect(tx * S + 0.5, ty * S + 0.5, S - 1, S - 1);
        const h1 = hash2(tx, ty, 61), h2 = hash2(tx, ty, 62), h3 = hash2(tx, ty, 63), h4 = hash2(tx, ty, 64);
        if (h1 < 0.38) {                                          // Grasbueschel
          for (let k = 0; k < 3; k++) {
            const bx = tx * S + S * (0.2 + 0.6 * hash2(tx, ty, 70 + k)), by = ty * S + S * (0.75 + 0.2 * hash2(tx, ty, 80 + k));
            bg.strokeStyle = rgba3(dec.tuft, 0.85); bg.lineWidth = Math.max(1, S * 0.05); bg.lineCap = 'round';
            bg.beginPath(); bg.moveTo(bx, by); bg.lineTo(bx + (k - 1) * S * 0.07, by - S * (0.18 + 0.1 * k)); bg.stroke();
          }
        }
        if (h2 < 0.07) {                                          // Bluemchen
          const fx = tx * S + S * (0.25 + 0.5 * hash2(tx, ty, 90)), fy = ty * S + S * (0.25 + 0.5 * hash2(tx, ty, 91));
          const fc = dec.flower[Math.floor(hash2(tx, ty, 92) * dec.flower.length)];
          for (let k = 0; k < 5; k++) {
            const a = k * TAU / 5;
            bg.fillStyle = rgba3(fc, 0.95); bg.beginPath(); bg.arc(fx + Math.cos(a) * S * 0.05, fy + Math.sin(a) * S * 0.05, S * 0.04, 0, TAU); bg.fill();
          }
          bg.fillStyle = 'rgba(255,220,60,0.95)'; bg.beginPath(); bg.arc(fx, fy, S * 0.03, 0, TAU); bg.fill();
        }
        if (h3 < 0.1) {                                           // Steinchen
          bg.fillStyle = rgba3(dec.stone, 0.9);
          bg.beginPath(); bg.ellipse(tx * S + S * (0.2 + 0.6 * h4), ty * S + S * (0.3 + 0.5 * hash2(tx, ty, 95)), S * 0.06, S * 0.04, 0.4, 0, TAU); bg.fill();
        }
        if (h4 > 0.95) {                                          // Riss
          bg.strokeStyle = 'rgba(60,40,30,0.35)'; bg.lineWidth = Math.max(1, S * 0.03);
          const rx = tx * S + S * 0.3, ry = ty * S + S * 0.4;
          bg.beginPath(); bg.moveTo(rx, ry); bg.lineTo(rx + S * 0.2, ry + S * 0.12); bg.lineTo(rx + S * 0.32, ry + S * 0.05); bg.stroke();
        }
      }
      /* 4. Kontaktschatten und Umgebungsverdunkelung: Bloecke werfen weich nach unten rechts, Gebuesch leicht */
      for (let ty = y0 - 3; ty <= y1 + 3; ty++) for (let tx = x0 - 3; tx <= x1 + 3; tx++) {
        if (isBlock(tx, ty)) {
          for (let k = 0; k < 3; k++) {
            const e = 0.03 + k * 0.07;
            bg.fillStyle = 'rgba(30,18,40,' + (k === 0 ? 0.2 : 0.11) + ')';
            bg.fillRect((tx + 0.16 - e) * S, (ty + 0.24 - e) * S, (1 + 2 * e) * S, (1 + 2 * e) * S);
          }
        } else if (isBushT(tx, ty)) {
          const gx = (tx + 0.5 + 0.12) * S, gy = (ty + 0.5 + 0.16) * S;
          const gr = bg.createRadialGradient(gx, gy, 0, gx, gy, S * 0.62);
          gr.addColorStop(0, 'rgba(20,50,30,0.28)'); gr.addColorStop(1, 'rgba(20,50,30,0)');
          bg.fillStyle = gr; bg.fillRect(gx - S * 0.62, gy - S * 0.62, S * 1.24, S * 1.24);
        }
      }
      /* 5. Markierungen (Mine, Tresor, Zone, Startpunkte) */
      markPts.forEach(p => {
        if (p[0] < x0 - 1 || p[0] > x1 + 1 || p[1] < y0 - 1 || p[1] > y1 + 1) return;
        bg.globalAlpha = p[3];
        bg.drawImage(KA.Textures.canvas('mark_' + p[2]), p[0] * S - S * 0.25, p[1] * S - S * 0.25, S * 1.5, S * 1.5);
        bg.globalAlpha = 1;
      });
      bg.restore();
    }
    function rgba3(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
    paintRegion(0, 0, w - 1, h - 1);

    const gtex = new THREE.CanvasTexture(bc);
    gtex.colorSpace = THREE.SRGBColorSpace;
    gtex.anisotropy = KA.Gfx.anisotropy || 1;
    gtex.generateMipmaps = true;
    gtex.minFilter = THREE.LinearMipmapLinearFilter;
    ownTex.push(gtex);
    let bakeDirty = false;
    const gmat = new THREE.MeshToonMaterial({ map: gtex, gradientMap: KA.Gfx.toonGradient });
    ownMat.push(gmat);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, h), gmat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(w / 2, 0, h / 2);
    ground.receiveShadow = true;
    ground.name = 'ground';
    ownGeo.push(ground.geometry);
    group.add(ground);

    /* ---- Aussenbereich: grosse Ebene im Themen-Muster, Deko ringsum ---- */
    const outerTex = KA.Textures.get('outer_' + theme).clone();
    outerTex.repeat.set(44, 44);
    outerTex.needsUpdate = true;
    ownTex.push(outerTex);
    const omat = new THREE.MeshToonMaterial({ map: outerTex, gradientMap: KA.Gfx.toonGradient, color: new THREE.Color(0xdddddd) });
    ownMat.push(omat);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), omat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(w / 2, -0.06, h / 2);
    outer.receiveShadow = true;
    ownGeo.push(outer.geometry);
    group.add(outer);

    const deco = propGeometries(theme);
    const dr = new KA.RNG(4242 + w * 7 + h);
    const decoA = [], decoB = [];
    let guard = 0;
    while ((decoA.length < 90 || decoB.length < 60) && guard++ < 4000) {
      const x = dr.range(-34, w + 34), y = dr.range(-34, h + 34);
      if (x > -2.5 && x < w + 2.5 && y > -2.5 && y < h + 2.5) continue;
      const item = [x, y, dr.range(0, TAU), dr.range(0.8, 1.45), dr.range(1, 3.2)];
      if (decoA.length < 90 && (decoB.length >= 60 || dr.chance(0.6))) decoA.push(item); else decoB.push(item);
    }
    const mkDeco = (geo, list, tall) => {
      if (!list.length) return;
      const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: KA.Gfx.toonGradient });
      ownMat.push(m);
      const im = instMesh(geo, m, list.length, 'deco', false);
      list.forEach((d, i) => setM(im, i, d[0], 0, d[1], d[3], d[3] * (tall ? d[4] : 1), d[3], d[2]));
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
      ownInst.push(im);
    };
    mkDeco(deco.a, decoA, theme === 'city');
    mkDeco(deco.b, decoB, false);

    /* ---- Mauern, unzerstoerbarer Rand, Kisten: in 11x11-Bloecke geteilt, ohne Verdrehung ---- */
    const wmat = KA.Gfx.toon(0xffffff, { map: KA.Textures.get('wall_' + theme), vertexColors: true });
    const smat = KA.Gfx.toon(0xffffff, { map: KA.Textures.get('solid_' + theme), vertexColors: true });
    const cmat = KA.Gfx.toon(0xffffff, { map: KA.Textures.get('crate'), vertexColors: true });
    const tileRef = new Map();                                     // Schluessel -> { mesh, i, kind, rec }
    const blockOf = (tx, ty) => Math.floor(tx / CH) + ',' + Math.floor(ty / CH);

    function addBlocks(list, geo, mat, kind, heightFn, name) {
      const blocks = new Map();
      list.forEach(t => {
        const bk = blockOf(t[0], t[1]);
        if (!blocks.has(bk)) blocks.set(bk, []);
        blocks.get(bk).push(t);
      });
      const out = [];
      blocks.forEach(arr => {
        const im = instMesh(geo, mat, arr.length, name, true);
        arr.forEach(([tx, ty], i) => {
          const hh = heightFn(tx, ty);
          setM(im, i, tx + 0.5, hh / 2, ty + 0.5, 1, hh, 1, 0);
          const k = 0.95 + hash2(tx, ty, 31) * 0.08;
          im.setColorAt(i, new THREE.Color(k, k, k));
          tileRef.set(key(tx, ty), { mesh: im, i, kind });
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.receiveShadow = true;
        group.add(im);
        ownInst.push(im);
        out.push(im);
      });
      return out;
    }
    const walls = addBlocks(tiles.wall, geoWall(), wmat, 'wall', (tx, ty) => 0.98 + hash2(tx, ty, 5) * 0.04, 'walls');
    const solids = addBlocks(tiles.solid, geoSolid(), smat, 'solid', () => 1.25, 'solids');
    const crates = addBlocks(tiles.crate, geoCrate(), cmat, 'crate', () => 0.92, 'crates');

    /* ---- Gebuesch: je Block ein Mesh; Transparenz pro Instanz; Themenfarbe als Materialtoenung ---- */
    const bushRecs = [];
    const bushIndex = new Map();
    const uTime = { value: 0 };
    if (tiles.bush.length) {
      const base = bushGeometry();
      ownGeo.push(base);
      const bmat = new THREE.MeshToonMaterial({ map: KA.Textures.get(theme === 'ice' ? 'bushIce' : 'bush'), vertexColors: true, gradientMap: KA.Gfx.toonGradient, transparent: true, color: new THREE.Color(dec.bush) });
      bmat.onBeforeCompile = sh => {
        sh.uniforms.uTime = uTime;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aFade;\nvarying float vFade;')
          .replace('#include <begin_vertex>', [
            '#include <begin_vertex>',
            '#ifdef USE_INSTANCING',
            '  float bushPh = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;',
            '#else',
            '  float bushPh = 0.0;',
            '#endif',
            '  float swayAmt = clamp(position.y, 0.0, 1.2) * 0.065;',
            '  transformed.x += sin(uTime * 2.2 + bushPh) * swayAmt;',
            '  transformed.z += cos(uTime * 1.7 + bushPh * 0.7) * swayAmt * 0.6;',
            '  vFade = aFade;'
          ].join('\n'));
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFade;')
          .replace('#include <alphatest_fragment>', 'diffuseColor.a *= vFade;\n#include <alphatest_fragment>');
      };
      bmat.customProgramCacheKey = () => 'ka-bush2';
      ownMat.push(bmat);
      const blocks = new Map();
      tiles.bush.forEach(t => {
        const bk = blockOf(t[0], t[1]);
        if (!blocks.has(bk)) blocks.set(bk, []);
        blocks.get(bk).push(t);
      });
      blocks.forEach(arr => {
        const g = new THREE.BufferGeometry();
        ['position', 'normal', 'color', 'uv'].forEach(a => g.setAttribute(a, base.attributes[a]));
        const fade = new Float32Array(arr.length).fill(1);
        g.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
        ownGeo.push(g);
        const im = instMesh(g, bmat, arr.length, 'bushes', true);
        const rec = { mesh: im, geo: g, fade, target: new Float32Array(arr.length).fill(1), dirty: false };
        arr.forEach(([tx, ty], i) => {
          const sc = 1.02 + (hash2(tx, ty, 51) - 0.5) * 0.08;
          setM(im, i, tx + 0.5, 0, ty + 0.5, sc, sc, sc, hash2(tx, ty, 53) * TAU);
          bushIndex.set(key(tx, ty), { rec, i });
          tileRef.set(key(tx, ty), { mesh: im, i, kind: 'bush', rec });
        });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = false;
        im.receiveShadow = false;
        group.add(im);
        ownInst.push(im);
        bushRecs.push(rec);
      });
    }

    /* ---- Wasser: Maske aus Kacheln (weich), Shader mit Wellen und Schaumrand ---- */
    let water = null;
    if (tiles.water.length) {
      const MS = 8;
      const mc = document.createElement('canvas');
      mc.width = w * MS; mc.height = h * MS;
      const mg = mc.getContext('2d');
      mg.fillStyle = '#000'; mg.fillRect(0, 0, mc.width, mc.height);
      try { mg.filter = 'blur(' + (MS * 0.45) + 'px)'; } catch (e) { /* ohne Weichzeichner: harte Kante */ }
      mg.fillStyle = '#fff';
      tiles.water.forEach(([tx, ty]) => mg.fillRect(tx * MS, ty * MS, MS, MS));
      mg.filter = 'none';
      const mtex = new THREE.CanvasTexture(mc);
      mtex.minFilter = THREE.LinearFilter; mtex.magFilter = THREE.LinearFilter; mtex.generateMipmaps = false;
      ownTex.push(mtex);
      const wuni = {
        uMask: { value: mtex }, uTex: { value: KA.Textures.get('water') }, uTime: { value: 0 },
        uDeep: { value: new THREE.Color('#1c6fc2') }, uShallow: { value: new THREE.Color('#5fd0f6') }, uFoam: { value: new THREE.Color('#f4fdff') }
      };
      const wmat = new THREE.ShaderMaterial({
        uniforms: wuni, transparent: true, depthWrite: false,
        vertexShader: [
          'varying vec2 vUv; varying vec3 vWorld;',
          'void main(){ vUv = uv; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
          '  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }'
        ].join('\n'),
        fragmentShader: [
          'uniform sampler2D uMask; uniform sampler2D uTex; uniform float uTime;',
          'uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam;',
          'varying vec2 vUv; varying vec3 vWorld;',
          'void main(){',
          '  float m = texture2D(uMask, vUv).r;',
          '  if (m < 0.03) discard;',
          '  vec2 p = vWorld.xz;',
          '  float n1 = texture2D(uTex, p * 0.18 + vec2(uTime * 0.035, uTime * 0.02)).b;',
          '  float n2 = texture2D(uTex, p * 0.27 - vec2(uTime * 0.03, -uTime * 0.04)).g;',
          '  float waves = smoothstep(0.55, 0.9, n1 * 0.6 + n2 * 0.5);',
          '  vec3 col = mix(uDeep, uShallow, 0.25 + 0.35 * n2);',
          '  float foam = smoothstep(0.3, 0.5, m) * (1.0 - smoothstep(0.55, 0.8, m));',
          '  col = mix(col, uFoam, waves * 0.35 + foam * 0.85);',
          '  gl_FragColor = vec4(col, clamp(m, 0.0, 1.0) * 0.92);',
          '  #include <colorspace_fragment>',
          '}'
        ].join('\n')
      });
      ownMat.push(wmat);
      const wm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wmat);
      wm.rotation.x = -Math.PI / 2;
      wm.position.set(w / 2, 0.03, h / 2);
      wm.renderOrder = 1;
      ownGeo.push(wm.geometry);
      group.add(wm);
      water = { mesh: wm, uniforms: wuni };
    }

    /* ---- Tore: Pfosten, Latte und Netz je Torbereich in Teamfarbe (relativ zum Spieler) ---- */
    const frameMat = KA.Gfx.toon(0xffffff, { vertexColors: true });
    function buildGoal(team, tl) {
      if (!tl.length) return;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      tl.forEach(([tx, ty]) => { x0 = Math.min(x0, tx); y0 = Math.min(y0, ty); x1 = Math.max(x1, tx + 1); y1 = Math.max(y1, ty + 1); });
      const cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2;
      const outerY = cym > h / 2 ? y1 : y0, fieldY = cym > h / 2 ? y0 : y1;   // Netz zur Kartenkante, Latte zum Feld
      const col = lin(colorFor(team)), HH = 1.3, TT = 0.13;
      const parts = [];
      const box = (x, y, z, sx, sy, sz) => parts.push({ geo: geoBox(), m: xform(x, y, z, sx, sy, sz), col });
      [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].forEach(([x, y]) => box(x, HH / 2, y, TT, HH, TT));
      box(cxm, HH, fieldY, x1 - x0 + TT, TT, TT);
      box(x0, HH, cym, TT, TT, y1 - y0);
      box(x1, HH, cym, TT, TT, y1 - y0);
      const fg = mergeParts(parts);
      ownGeo.push(fg);
      const fm = new THREE.Mesh(fg, frameMat);
      fm.castShadow = false;
      group.add(fm);
      ownInst.push(fm);
      /* Netz: Rueckwand und Seiten, halbtransparent in Teamfarbe */
      const nmat = new THREE.MeshBasicMaterial({ map: KA.Textures.get('net'), color: new THREE.Color(colorFor(team)), transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
      ownMat.push(nmat);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, HH), nmat);
      back.position.set(cxm, HH / 2, outerY);
      const sideA = new THREE.Mesh(new THREE.PlaneGeometry(y1 - y0, HH), nmat);
      sideA.rotation.y = Math.PI / 2; sideA.position.set(x0, HH / 2, cym);
      const sideB = sideA.clone(); sideB.position.set(x1, HH / 2, cym);
      [back, sideA, sideB].forEach(m => { ownGeo.push(m.geometry); group.add(m); ownInst.push(m); });
    }
    buildGoal(0, tiles.goal0);
    buildGoal(1, tiles.goal1);

    /* ---- Pickups (Kristall violett, Kraftwuerfel gross und leuchtend), Kisten-Strukturen ---- */
    const gems = instMesh(geoGem(), KA.Gfx.toon('#b04bff', { emissive: '#5a1aa8', emissiveIntensity: 0.6 }), 64, 'gems', false);
    gems.count = 0;
    const cubes = instMesh(geoPower(), KA.Gfx.toon('#d976ff', { emissive: '#a02fe0', emissiveIntensity: 0.9 }), 48, 'cubes', false);
    cubes.count = 0;
    const boxes = instMesh(geoCrate(), cmat, 64, 'boxes', false);
    boxes.count = 0;
    const ballMesh = new THREE.Mesh(geoBall(), KA.Gfx.toon(0xffffff, { map: KA.Textures.get('ball') }));
    ballMesh.visible = false;
    [gems, cubes, boxes].forEach(m => { group.add(m); ownInst.push(m); });
    group.add(ballMesh);

    /* ---- Gemine (Modus gemgrab): Modell im Zentrum, pulsiert vor dem Auswurf ---- */
    let mineObj = null, mineCrystals = [];
    function ensureMine(sim2) {
      if (mineObj || !sim2.modeState || !sim2.modeState.mine) return;
      const mine = sim2.modeState.mine;
      mineObj = new THREE.Group();
      mineObj.position.set(mine.x, 0, mine.y);
      const rock = new THREE.Mesh(sg('mineRock', () => new THREE.DodecahedronGeometry(0.62, 0).scale(1.3, 0.55, 1.3).translate(0, 0.2, 0)), KA.Gfx.toon('#7d6b8f'));
      mineObj.add(rock);
      const cm = KA.Gfx.toon('#c04bff', { emissive: '#8a1fd0', emissiveIntensity: 0.8 });
      [[0, 0, 0.95, 1.1], [0.42, -0.22, 0.78, 0.9], [-0.38, 0.22, 0.72, 0.85], [0.12, 0.4, 0.62, 0.7], [-0.1, -0.42, 0.6, 0.7]].forEach(c => {
        const cr = new THREE.Mesh(geoCrystal(), cm);
        cr.position.set(c[0], 0.45 + c[2] * 0.25, c[1]);
        cr.scale.setScalar(c[3]);
        cr.rotation.y = c[0] * 3;
        mineObj.add(cr);
        mineCrystals.push(cr);
      });
      group.add(mineObj);
    }

    /* ---- Welt-Objekt mit Methoden ---- */
    const W = {
      group, w, h, theme, localTeam: lt, colorFor,
      ground, walls, solids, crates, water,
      gems, cubes, boxes, ballMesh,
      structures: new Map(), glows: [],
      breakers: [], ballRot: new THREE.Euler(),
      time: 0,
      applyShadows, breakTile, setBushFade, resetBushFade, update, glowSpots, dispose
    };

    function applyShadows(on) {
      const set = (m) => { if (m) m.castShadow = !!on; };
      walls.forEach(set); solids.forEach(set); crates.forEach(set);
      set(boxes); set(ballMesh); set(cubes); set(gems);
      W.structures.forEach(rec => rec.obj.traverse(o => { if (o.isMesh) o.castShadow = !!on; }));
    }

    /* Kachel zerstoert: Instanz schrumpft, Boden im Umkreis wird neu gemalt (Schatten weg) */
    function breakTile(tx, ty) {
      const k = key(tx, ty);
      const ref = tileRef.get(k);
      if (!ref) return null;
      tileRef.delete(k);
      broken.add(k);
      const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), m0 = new THREE.Matrix4();
      ref.mesh.getMatrixAt(ref.i, m0);
      m0.decompose(pos, q, sc);
      W.breakers.push({ mesh: ref.mesh, i: ref.i, t: 0, pos, scale: sc, q });
      ref.mesh.boundingSphere = null;
      if (ref.kind === 'bush') ref.rec.target[ref.i] = 0;
      paintRegion(tx - 3, ty - 3, tx + 3, ty + 3);
      bakeDirty = true;
      return { kind: ref.kind, x: tx + 0.5, y: ty + 0.5 };
    }

    function setBushFade(tx, ty, a) {
      const ref = bushIndex.get(key(tx, ty));
      if (!ref || ref.rec.target[ref.i] === 0) return;
      ref.rec.target[ref.i] = a;
      ref.rec.dirty = true;
    }
    function resetBushFade() {
      for (let k = 0; k < bushRecs.length; k++) {
        const r = bushRecs[k];
        if (!r.dirty) continue;
        r.target.fill(1);
        r.dirty = false;
      }
    }

    /* Lichtpfuetzen unter Pickups und Mine (vom Renderer als Decals gezeichnet) */
    function glowSpots() { return W.glows; }

    /* Pro Frame: Boden, Wasser, Gebuesch, Zerstoerung, Mine, Pickups, Strukturen, Ball */
    function update(dt, time, simNow, alpha, unitOf) {
      W.time = time;
      if (bakeDirty) { gtex.needsUpdate = true; bakeDirty = false; }
      if (water) water.uniforms.uTime.value = time;
      uTime.value = time;
      const k = 1 - Math.exp(-dt * 9);
      for (let r = 0; r < bushRecs.length; r++) {
        const rec = bushRecs[r];
        let changed = false;
        for (let i = 0; i < rec.fade.length; i++) {
          const cur = rec.fade[i], tg = rec.target[i];
          if (Math.abs(cur - tg) > 0.003) { rec.fade[i] = cur + (tg - cur) * k; changed = true; }
        }
        if (changed) rec.geo.attributes.aFade.needsUpdate = true;
      }
      for (let i = W.breakers.length - 1; i >= 0; i--) {
        const b = W.breakers[i];
        b.t += dt;
        const f = 1 - smooth(clamp(b.t / 0.28, 0, 1));
        if (f <= 0.001) {
          b.mesh.setMatrixAt(b.i, ZERO);
          W.breakers.splice(i, 1);
        } else {
          P.copy(b.pos); SV.copy(b.scale).multiplyScalar(f);
          P.y = b.pos.y * f;
          M.compose(P, b.q, SV);
          b.mesh.setMatrixAt(b.i, M);
        }
        b.mesh.instanceMatrix.needsUpdate = true;
      }
      W.glows.length = 0;
      ensureMine(simNow);
      if (mineObj) syncMine(simNow, time, dt);
      syncPickups(simNow, alpha, time, dt);
      syncStructures(simNow, alpha, time, unitOf, dt);
      syncBall(simNow, alpha, dt);
    }

    function syncMine(sim2, time, dt) {
      const ms = sim2.modeState || {};
      const t = ms.mineT == null ? 7 : ms.mineT;
      const near = t < 1.6;                                       // kurz vor dem Auswurf: schnelles Pulsieren
      const pulse = 1 + 0.05 * Math.sin(time * 2.6) + (near ? 0.22 * Math.abs(Math.sin(time * 15)) : 0);
      mineObj.scale.setScalar(pulse);
      mineCrystals.forEach((c, i) => { c.rotation.y += dt * (0.6 + i * 0.1); c.position.y += Math.sin(time * 2 + i) * 0.0008; });
      W.glows.push({ x: mineObj.position.x, y: mineObj.position.z, size: 2.6 * pulse, c: '#c04bff', a: near ? 0.55 : 0.32 });
    }

    function syncPickups(sim2, alpha, time, dt) {
      let ng = 0, nc = 0;
      const list = sim2.pickups || [];
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        const x = lerp(p.px == null ? p.x : p.px, p.x, alpha), y = lerp(p.py == null ? p.y : p.py, p.y, alpha);
        const bob = 0.42 + Math.sin(time * 3.2 + (p.id | 0) * 1.7) * 0.07 + (p.z || 0);
        if (p.kind === 'cube') {
          if (nc < 48) {
            const pu = 1 + 0.08 * Math.sin(time * 4 + (p.id | 0));
            setM(cubes, nc++, x, bob + 0.12, y, pu, pu, pu, time * 1.4 + (p.id | 0));
          }
          if (W.glows.length < 14) W.glows.push({ x, y, size: 1.5, c: '#d976ff', a: 0.55 });
        } else {
          if (ng < 64) setM(gems, ng++, x, bob, y, 1, 1, 1, time * 1.8 + (p.id | 0) * 0.5);
          if (W.glows.length < 14) W.glows.push({ x, y, size: 1.1, c: '#b04bff', a: 0.4 });
          if (KA.VFX.ready && Math.random() < dt * 2.2) {
            KA.VFX.emit('add', { x: x + (Math.random() - 0.5) * 0.5, y: bob + 0.3 + Math.random() * 0.2, z: y + (Math.random() - 0.5) * 0.5, cell: 'star', c: '#f3d6ff', s0: 0.14, s1: 0.02, life: 0.45, spin: 4, drag: 0.5, a1: 0 });
          }
        }
      }
      gems.count = ng; cubes.count = nc;
      gems.instanceMatrix.needsUpdate = true;
      cubes.instanceMatrix.needsUpdate = true;
    }

    /* Teamring am Boden (Tresor, Pulverfass) */
    function groundRing(col) {
      return new THREE.Mesh(sg('groundRing', () => new THREE.TorusGeometry(0.82, 0.05, 6, 24).rotateX(Math.PI / 2).translate(0, 0.03, 0)), KA.Gfx.toon(col, { emissive: col, emissiveIntensity: 0.6 }));
    }

    function syncStructures(sim2, alpha, time, unitOf, dt) {
      let nb = 0;
      const list = sim2.structures || [];
      for (let k = 0; k < list.length; k++) {
        const s = list[k];
        if (s.kind === 'box') {
          if (s.alive && nb < 64) setM(boxes, nb++, s.x, 0.45, s.y, 1, 0.9, 1, 0);
          continue;
        }
        let rec = W.structures.get(s.id);
        if (!rec) {
          rec = makeStructure(s, unitOf);
          W.structures.set(s.id, rec);
          group.add(rec.obj);
        }
        rec.obj.visible = !!s.alive;
        rec.obj.position.set(s.x, 0, s.y);
        if (rec.kind === 'safe') updateSafe(rec, s, time, dt);
        else if (rec.kind === 'mine') updateBarrel(rec, s, time, dt);
        else if (rec.kind === 'turret') updateTurret(rec, s, dt);
        if (rec.turret) rec.turret.update(dt, { facing: s.facing || 0, firing: !!s.boostT });
      }
      boxes.count = nb;
      boxes.instanceMatrix.needsUpdate = true;
    }

    /* Pulverfass: Lunte glimmt und funkt */
    function updateBarrel(rec, s, time, dt) {
      rec.spark.scale.setScalar(0.8 + 0.4 * Math.abs(Math.sin(time * 18 + (s.id | 0))));
      if (KA.VFX.ready && Math.random() < dt * 7) KA.VFX.emit('add', { x: s.x, y: 1.1, z: s.y + 0.05, vy: 0.5, cell: 'spark', c: '#ffb020', s0: 0.2, s1: 0.02, life: 0.25, a1: 0 });
    }

    /* Tresor: wackelt bei Treffern, Risse unter 50 %, mehr Risse und Rauch unter 25 % */
    function updateSafe(rec, s, time, dt) {
      const frac = s.maxHp > 0 ? clamp(s.hp / s.maxHp, 0, 1) : 1;
      if (rec.lastHp != null && s.hp < rec.lastHp - 0.5) rec.shakeT = 0.35;
      rec.lastHp = s.hp;
      rec.shakeT = Math.max(0, (rec.shakeT || 0) - dt);
      rec.obj.rotation.z = rec.shakeT > 0 ? Math.sin(time * 60) * 0.09 * (rec.shakeT / 0.35) : 0;
      rec.cracks.forEach(c => { c.visible = frac < 0.5; });
      rec.cracks2.forEach(c => { c.visible = frac < 0.25; });
      if (frac < 0.5 && KA.VFX.ready && Math.random() < dt * (frac < 0.25 ? 4 : 1.5)) KA.VFX.P.dust(s.x, s.y, 0.9, 1, '#5a5566', 0.5);
    }

    /* Geschuetz: Teamring, bei Ueberladung orange und mit Glut */
    function updateTurret(rec, s, dt) {
      const hot = (s.boostT || 0) > 0;
      rec.ringMat.color.set(hot ? '#ff8a1f' : rec.teamCol);
      if (hot && KA.VFX.ready && Math.random() < dt * 9) KA.VFX.emit('add', { x: s.x, y: 0.9, z: s.y, vy: 1.4, cell: 'flame', c: '#ff8a2a', s0: 0.3, s1: 0.08, life: 0.35, a1: 0 });
    }

    function makeStructure(s, unitOf) {
      const obj = new THREE.Group();
      const col = colorFor(s.team);
      const rec = { obj, kind: s.kind, turret: null, cracks: [], cracks2: [], spark: null, teamCol: col, lastHp: null, shakeT: 0, ringMat: null };
      if (s.kind === 'turret') {
        const u = unitOf ? unitOf(s.ownerId) : null;
        const skin = u ? u.skinId : 'default';
        rec.turret = (KA.Characters && KA.Characters.createTurret) ? KA.Characters.createTurret(skin) : fallbackTurret(col);
        obj.add(rec.turret.object3D);
        rec.ringMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false });
        obj.add(new THREE.Mesh(sg('turretRing', () => new THREE.RingGeometry(0.62, 0.78, 24).rotateX(-Math.PI / 2).translate(0, 0.04, 0)), rec.ringMat));
      } else if (s.kind === 'safe') {
        /* Tresor 2x2 Kacheln: Teamfarbe, goldene Tuer mit Drehrad, Risse */
        const body = new THREE.Mesh(sg('safeBody2', () => roundedBox(1.84, 1.1, 1.84, 0.12, 2).translate(0, 0.55, 0)), KA.Gfx.toon(col));
        const rim = new THREE.Mesh(sg('safeRim2', () => roundedBox(1.92, 0.1, 1.92, 0.04, 1).translate(0, 1.08, 0)), KA.Gfx.toon('#f2c14e', { emissive: '#7a4a00', emissiveIntensity: 0.35 }));
        const lid = new THREE.Mesh(sg('safeLid', () => roundedBox(1.5, 0.12, 1.5, 0.05, 1).translate(0, 1.16, 0)), KA.Gfx.toon(col));
        const door = new THREE.Mesh(sg('safeDoor', () => roundedBox(1.1, 0.78, 0.08, 0.04, 1).translate(0, 0.5, 0.94)), KA.Gfx.toon('#e0a83a', { emissive: '#6a3c00', emissiveIntensity: 0.3 }));
        const wheel = new THREE.Mesh(sg('safeWheel', () => new THREE.TorusGeometry(0.24, 0.05, 6, 14).translate(0, 0.5, 1.0)), KA.Gfx.toon('#ffe27a', { emissive: '#b07a10', emissiveIntensity: 0.6 }));
        const hub = new THREE.Mesh(sg('safeHub', () => new THREE.CylinderGeometry(0.08, 0.08, 0.1, 8).rotateX(Math.PI / 2).translate(0, 0.5, 1.0)), KA.Gfx.toon('#ffe27a'));
        obj.add(body, rim, lid, door, wheel, hub);
        for (let k = 0; k < 3; k++) {
          const sp = new THREE.Mesh(sg('safeSpoke', () => new THREE.BoxGeometry(0.05, 0.44, 0.04).translate(0, 0.22, 0)), KA.Gfx.toon('#ffe27a'));
          sp.position.set(0, 0.5, 1.0); sp.rotation.z = k * Math.PI / 3;
          obj.add(sp);
        }
        const crackM = KA.Gfx.toon('#2a1d12');
        const cg = sg('crackG', () => new THREE.BoxGeometry(0.05, 0.5, 0.03));
        [[-0.5, 0.5, 0.97, 0.4], [0.3, 0.4, 0.97, -0.3]].forEach(c => { const m = new THREE.Mesh(cg, crackM); m.position.set(c[0], c[1], c[2]); m.rotation.z = c[3]; m.visible = false; obj.add(m); rec.cracks.push(m); });
        [[0.1, 0.8, 0.97, 0.9], [-0.35, 0.2, 0.97, -0.6], [0.7, 0.9, 0.97, 0.2]].forEach(c => { const m = new THREE.Mesh(cg, crackM); m.position.set(c[0], c[1], c[2]); m.rotation.z = c[3]; m.visible = false; obj.add(m); rec.cracks2.push(m); });
        obj.add(groundRing(col));
      } else if (s.kind === 'mine') {
        /* Pulverfass (Kapt'n Kralles Gadget): Holzfass, Eisenringe, Totenkopf, brennende Lunte, Teamring */
        const wood = KA.Gfx.toon('#9a5a2a'), iron = KA.Gfx.toon('#3a3f4a'), bone = KA.Gfx.toon('#f4f1e8');
        const barrel = new THREE.Mesh(sg('barrelBody', () => new THREE.CylinderGeometry(0.4, 0.44, 0.72, 12).translate(0, 0.36, 0)), wood);
        const ring1 = new THREE.Mesh(sg('barrelRing', () => new THREE.TorusGeometry(0.42, 0.04, 6, 14).rotateX(Math.PI / 2).translate(0, 0.16, 0)), iron);
        const ring2 = new THREE.Mesh(sg('barrelRing2', () => new THREE.TorusGeometry(0.43, 0.04, 6, 14).rotateX(Math.PI / 2).translate(0, 0.56, 0)), iron);
        const skull = new THREE.Mesh(sg('barrelSkull', () => new THREE.SphereGeometry(0.13, 8, 6).scale(1, 0.9, 0.7).translate(0, 0.42, 0.42)), bone);
        const fuse = new THREE.Mesh(sg('fuse', () => new THREE.CylinderGeometry(0.025, 0.025, 0.3, 4).translate(0, 0.9, 0.05)), iron);
        rec.spark = new THREE.Mesh(sg('barrelSpark', () => new THREE.SphereGeometry(0.07, 6, 5)), KA.Gfx.toon('#ffb020', { emissive: '#ff7a10', emissiveIntensity: 1.2 }));
        rec.spark.position.set(0, 1.08, 0.05);
        obj.add(barrel, ring1, ring2, skull, fuse, rec.spark, groundRing(col));
      } else {
        const cube = new THREE.Mesh(geoCrate(), KA.Gfx.toon(col));
        cube.position.y = 0.3;
        obj.add(cube);
      }
      return rec;
    }

    function syncBall(sim2, alpha, dt) {
      const b = sim2.ball;
      if (!b) { ballMesh.visible = false; return; }
      ballMesh.visible = true;
      const x = lerp(b.px == null ? b.x : b.px, b.x, alpha), y = lerp(b.py == null ? b.y : b.py, b.y, alpha);
      ballMesh.position.set(x, (b.z || 0) + 0.34, y);
      if (dt > 0) {
        W.ballRot.x += (b.vy || 0) * dt / 0.34;
        W.ballRot.z -= (b.vx || 0) * dt / 0.34;
      }
      ballMesh.rotation.copy(W.ballRot);
    }

    /* Freigabe aller matchbezogenen Objekte. Geteilte Geometrien und Materialien bleiben. */
    function dispose() {
      ownInst.forEach(m => { group.remove(m); if (m.dispose) m.dispose(); });
      ownTex.forEach(t => t.dispose());
      ownMat.forEach(m => m.dispose());
      ownGeo.forEach(g => g.dispose());
      W.structures.forEach(rec => { if (rec.turret) rec.turret.dispose(); if (rec.ringMat) rec.ringMat.dispose(); });
      W.structures.clear();
      group.clear();
      tileRef.clear(); bushIndex.clear(); W.breakers.length = 0; bushRecs.length = 0; W.glows.length = 0;
    }

    applyShadows(KA.Gfx.shadows);
    return W;
  }

  KA.World = { build };
})();
