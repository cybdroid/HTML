/* Krawall Arena - 3D-Welt (Besitzer: H3).
 * KA.World.build(sim, localTeam) baut die Match-Welt aus sim.map:
 * Boden als einmal gebackenes Canvas-Bild (Markierungen eingemalt), Mauern/Kisten/Gebuesch in 11x11-Kachel-Bloecken
 * (InstancedMeshes, damit die Kamera nicht sichtbare Bloecke ueberspringt), Deko ausserhalb des Feldes,
 * Wasser als Shader, dazu Pickups, Strukturen und Ball (jeden Frame durch W.update synchronisiert).
 * W.dispose gibt alles frei, was zu diesem Match gehoert. Geteilte Geometrien bleiben bestehen. */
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

  /* Gerundeter Quader. Normalen werden analytisch gesetzt, daher keine Kanten im Schatten. */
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
      /* Flaechenfarbe: Oberseite hell, Vorderseite mittel, Unterseite dunkel */
      const k = clamp(0.84 + 0.28 * Math.max(0, dy) + 0.08 * Math.max(0, dz) - 0.12 * Math.max(0, -dy), 0.5, 1.2);
      col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    pos.needsUpdate = true; nor.needsUpdate = true;
    g.computeBoundingSphere();
    return g;
  }

  /* Verschmilzt einfache Teile (Geometrie, Matrix, Grundfarbe) zu einer Geometrie mit Vertex-Farben */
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
  const geoWall = () => sg('wall', () => roundedBox(0.98, 1, 0.98, 0.16, 3));
  const geoSolid = () => sg('solid', () => roundedBox(0.98, 1, 0.98, 0.16, 2));
  const geoCrate = () => sg('crate', () => roundedBox(0.9, 0.9, 0.9, 0.1, 2));
  const geoGem = () => sg('gem', () => new THREE.OctahedronGeometry(0.2, 0).scale(1, 1.5, 1));
  const geoCube = () => sg('cube', () => roundedBox(0.34, 0.34, 0.34, 0.06, 1));
  const geoBall = () => sg('ball', () => new THREE.SphereGeometry(0.34, 16, 12));
  const geoPost = () => sg('post', () => new THREE.CylinderGeometry(0.06, 0.07, 1.1, 6).translate(0, 0.55, 0));
  const geoCrystal = () => sg('crystal', () => new THREE.OctahedronGeometry(0.22, 0).scale(0.8, 1.6, 0.8));

  /* Gebuesch: vier verschmolzene Kugeln mit Gruen-Abstufungen */
  function bushGeometry() {
    const blobs = [[0, 0.42, 0, 0.5], [0.26, 0.3, 0.16, 0.36], [-0.24, 0.28, -0.14, 0.34], [0.06, 0.74, -0.08, 0.3]];
    const cols = [[0.2, 0.62, 0.26], [0.34, 0.78, 0.34], [0.16, 0.5, 0.22], [0.46, 0.9, 0.44]];
    const parts = blobs.map((b, i) => ({
      geo: new THREE.IcosahedronGeometry(b[3], 0).scale(1, 0.85, 1),
      m: xform(b[0], b[1], b[2], 1, 1, 1, 0, i * 0.7),
      col: cols[i]
    }));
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
      /* Stadt: hohe Bloecke (Hochhaeuser, Hoehe je Instanz) und flache Hecken */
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
    return {
      object3D: g,
      update(dt, o) { g.rotation.y = Math.PI / 2 - (o && o.facing != null ? o.facing : 0); },
      dispose() {}
    };
  }

  /* ---------- Welt bauen ---------- */
  function build(sim, localTeam) {
    const map = sim.map;
    const w = map.w, h = map.h;
    const theme = KA.Textures.THEMES.includes(map.theme) ? map.theme : 'desert';
    const level = KA.Gfx.level;
    const S = level === 'high' ? 40 : level === 'mid' ? 32 : 24;     // Pixel je Kachel im Bodenbild
    const lt = localTeam | 0;
    const group = new THREE.Group();
    group.name = 'world';
    const ownTex = [], ownMat = [], ownGeo = [], ownInst = [];
    const colorFor = team => KA.TEAM_COLORS[(team | 0) === lt ? 0 : 1];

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

    /* ---- Boden: Kachelbild mit Variante und Drehung je Kachel, Markierungen eingemalt ---- */
    const bc = document.createElement('canvas');
    bc.width = w * S; bc.height = h * S;
    const bg = bc.getContext('2d');
    bg.imageSmoothingEnabled = true;
    bg.imageSmoothingQuality = 'high';
    for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
      const v = Math.floor(hash2(tx, ty, 3) * 3) % 3, rot = Math.floor(hash2(tx, ty, 9) * 4) * Math.PI / 2;
      bg.save();
      bg.translate(tx * S + S / 2, ty * S + S / 2);
      bg.rotate(rot);
      bg.drawImage(KA.Textures.canvas('floor_' + theme + '_' + v), -S / 2, -S / 2, S, S);
      bg.restore();
      const t = map.get(tx, ty);
      if (t === T.WATER) { bg.fillStyle = 'rgba(16,86,160,0.5)'; bg.fillRect(tx * S, ty * S, S, S); }
      if (t === T.GOAL0 || t === T.GOAL1) {
        const mine = (t === T.GOAL0) === (lt === 0);
        bg.drawImage(KA.Textures.canvas(mine ? 'mark_goal0' : 'mark_goal1'), tx * S, ty * S, S, S);
      }
    }
    const drawMarks = (list, name, alpha) => {
      (list || []).forEach(p => {
        const tx = Math.floor(p.x), ty = Math.floor(p.y);
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) return;
        bg.globalAlpha = alpha;
        bg.drawImage(KA.Textures.canvas('mark_' + name), tx * S - S * 0.25, ty * S - S * 0.25, S * 1.5, S * 1.5);
        bg.globalAlpha = 1;
      });
    };
    const mk = map.markers || {};
    drawMarks(mk.G, 'mine', 0.9);
    drawMarks(mk.S, 'safe', 0.9);
    drawMarks(mk.T, 'safe', 0.9);
    drawMarks(mk.O, 'zone', 0.8);
    drawMarks(mk.K, 'spawn', 0.7);
    drawMarks((map.spawns || {}).P, 'spawn', 0.8);

    const gtex = new THREE.CanvasTexture(bc);
    gtex.colorSpace = THREE.SRGBColorSpace;
    gtex.anisotropy = KA.Gfx.anisotropy || 1;
    gtex.generateMipmaps = true;
    gtex.minFilter = THREE.LinearMipmapLinearFilter;
    ownTex.push(gtex);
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

    /* ---- Mauern, unzerstoerbarer Rand, Kisten: in 11x11-Bloecke geteilt ---- */
    const wmat = KA.Gfx.toon(0xffffff, { map: KA.Textures.get('wall_' + theme), vertexColors: true });
    const smat = KA.Gfx.toon(0xffffff, { map: KA.Textures.get('solid_' + theme), vertexColors: true });
    const cmat = KA.Gfx.toon(0xffffff, { map: KA.Textures.get('crate'), vertexColors: true });
    const tileRef = new Map();                                     // Schluessel ty*w+tx -> { mesh, i, kind, rec }
    const blockOf = (tx, ty) => Math.floor(tx / CH) + ',' + Math.floor(ty / CH);

    /* Teilt eine Kachelliste in Bloecke und legt je Block ein InstancedMesh an */
    function addBlocks(list, geo, mat, kind, heightFn, name) {
      const blocks = new Map();
      list.forEach(t => {
        const key = blockOf(t[0], t[1]);
        if (!blocks.has(key)) blocks.set(key, []);
        blocks.get(key).push(t);
      });
      const out = [];
      blocks.forEach(arr => {
        const im = instMesh(geo, mat, arr.length, name, true);
        arr.forEach(([tx, ty], i) => {
          const hh = heightFn(tx, ty);
          const jit = (hash2(tx, ty, 17) - 0.5) * 0.04;
          setM(im, i, tx + 0.5, hh / 2, ty + 0.5, 1 + jit, hh, 1 + jit * 0.6, (hash2(tx, ty, 23) - 0.5) * 0.08);
          const k = 0.94 + hash2(tx, ty, 31) * 0.12;
          im.setColorAt(i, new THREE.Color(k, k, k));
          tileRef.set(ty * w + tx, { mesh: im, i, kind });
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
    const walls = addBlocks(tiles.wall, geoWall(), wmat, 'wall', (tx, ty) => 0.9 + hash2(tx, ty, 5) * 0.2, 'walls');
    const solids = addBlocks(tiles.solid, geoSolid(), smat, 'solid', () => 1.25, 'solids');
    const crates = addBlocks(tiles.crate, geoCrate(), cmat, 'crate', (tx, ty) => 0.9 + hash2(tx, ty, 41) * 0.08, 'crates');

    /* ---- Gebuesch: je Block ein Mesh mit eigenen Transparenzwerten; Attribute teilen die Basisgeometrie ---- */
    const bushRecs = [];
    const bushIndex = new Map();                                   // Schluessel -> { rec, i }
    const uTime = { value: 0 };
    if (tiles.bush.length) {
      const base = bushGeometry();
      ownGeo.push(base);
      const bmat = new THREE.MeshToonMaterial({ map: KA.Textures.get('bush'), vertexColors: true, gradientMap: KA.Gfx.toonGradient, transparent: true });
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
            '  float swayAmt = clamp(position.y, 0.0, 1.2) * 0.075;',
            '  transformed.x += sin(uTime * 2.2 + bushPh) * swayAmt;',
            '  transformed.z += cos(uTime * 1.7 + bushPh * 0.7) * swayAmt * 0.6;',
            '  vFade = aFade;'
          ].join('\n'));
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFade;')
          .replace('#include <alphatest_fragment>', 'diffuseColor.a *= vFade;\n#include <alphatest_fragment>');
      };
      bmat.customProgramCacheKey = () => 'ka-bush';
      ownMat.push(bmat);
      const blocks = new Map();
      tiles.bush.forEach(t => {
        const key = blockOf(t[0], t[1]);
        if (!blocks.has(key)) blocks.set(key, []);
        blocks.get(key).push(t);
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
          const sc = 1 + (hash2(tx, ty, 51) - 0.5) * 0.12;
          setM(im, i, tx + 0.5, 0, ty + 0.5, sc, sc, sc, hash2(tx, ty, 53) * TAU);
          bushIndex.set(ty * w + tx, { rec, i });
          tileRef.set(ty * w + tx, { mesh: im, i, kind: 'bush', rec });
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

    /* ---- Tore: vier Pfosten je Torkachel, Farbe relativ zum Spieler ---- */
    let pillars = null;
    const goalTiles = tiles.goal0.map(t => [t, 0]).concat(tiles.goal1.map(t => [t, 1]));
    if (goalTiles.length) {
      const pmat = KA.Gfx.toon(0xffffff, { emissive: '#ffffff', emissiveIntensity: 0.35 });
      pillars = instMesh(geoPost(), pmat, goalTiles.length * 4, 'goalPosts', false);
      let i = 0;
      goalTiles.forEach(([[tx, ty], team]) => {
        const c = new THREE.Color(colorFor(team));
        [[0.08, 0.08], [0.92, 0.08], [0.08, 0.92], [0.92, 0.92]].forEach(([ox, oy]) => {
          setM(pillars, i, tx + ox, 0, ty + oy, 1, 1, 1, 0);
          pillars.setColorAt(i, c);
          i++;
        });
      });
      pillars.instanceMatrix.needsUpdate = true;
      if (pillars.instanceColor) pillars.instanceColor.needsUpdate = true;
      group.add(pillars);
      ownInst.push(pillars);
    }

    /* ---- Pickups, Kisten-Strukturen (dynamisch) ---- */
    const gems = instMesh(geoGem(), KA.Gfx.toon('#4be36a', { emissive: '#1f8f3c', emissiveIntensity: 0.5 }), 64, 'gems', false);
    gems.count = 0;
    const cubes = instMesh(geoCube(), KA.Gfx.toon('#ffd23a', { emissive: '#d9730a', emissiveIntensity: 0.6 }), 48, 'cubes', false);
    cubes.count = 0;
    const boxes = instMesh(geoCrate(), cmat, 64, 'boxes', false);
    boxes.count = 0;
    const ballMesh = new THREE.Mesh(geoBall(), KA.Gfx.toon(0xffffff, { map: KA.Textures.get('ball') }));
    ballMesh.visible = false;
    [gems, cubes, boxes].forEach(m => { group.add(m); ownInst.push(m); });
    group.add(ballMesh);

    /* ---- Welt-Objekt mit Methoden (Closures auf W) ---- */
    const W = {
      group, w, h, theme, localTeam: lt, colorFor,
      ground, walls, solids, crates, water, pillars,
      gems, cubes, boxes, ballMesh,
      structures: new Map(),
      breakers: [], ballRot: new THREE.Euler(),
      time: 0,
      applyShadows, breakTile, setBushFade, resetBushFade, update, dispose
    };

    function applyShadows(on) {
      const set = (m) => { if (m) m.castShadow = !!on; };
      walls.forEach(set); solids.forEach(set); crates.forEach(set);
      set(boxes); set(ballMesh);
      W.structures.forEach(rec => rec.obj.traverse(o => { if (o.isMesh) o.castShadow = !!on; }));
    }

    /* Kachel zerstoert: Instanz schrumpft, Art der Kachel fuer die Truemmer zurueckgeben */
    function breakTile(tx, ty) {
      const key = ty * w + tx;
      const ref = tileRef.get(key);
      if (!ref) return null;
      tileRef.delete(key);
      const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), m0 = new THREE.Matrix4();
      ref.mesh.getMatrixAt(ref.i, m0);
      m0.decompose(pos, q, sc);
      W.breakers.push({ mesh: ref.mesh, i: ref.i, t: 0, pos, scale: sc, q });
      ref.mesh.boundingSphere = null;                                 // Kugel neu berechnen (Matrizen geaendert)
      if (ref.kind === 'bush') ref.rec.target[ref.i] = 0;
      return { kind: ref.kind, x: tx + 0.5, y: ty + 0.5 };
    }

    /* Gebuesch: Zielwert der Transparenz (0..1), gilt bis resetBushFade */
    function setBushFade(tx, ty, a) {
      const ref = bushIndex.get(ty * w + tx);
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

    /* Pro Frame: Wasser, Gebuesch, Zerstoerung, Pickups, Strukturen, Ball */
    function update(dt, time, simNow, alpha, unitOf) {
      W.time = time;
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
      syncPickups(simNow, alpha, time);
      syncStructures(simNow, alpha, time, unitOf, dt);
      syncBall(simNow, alpha, dt);
    }

    function syncPickups(sim2, alpha, time) {
      let ng = 0, nc = 0;
      const list = sim2.pickups || [];
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        const x = lerp(p.px == null ? p.x : p.px, p.x, alpha), y = lerp(p.py == null ? p.y : p.py, p.y, alpha);
        const bob = 0.42 + Math.sin(time * 3.2 + (p.id | 0) * 1.7) * 0.07 + (p.z || 0);
        if (p.kind === 'cube') { if (nc < 48) setM(cubes, nc++, x, bob, y, 1, 1, 1, time * 1.4 + (p.id | 0)); }
        else if (ng < 64) setM(gems, ng++, x, bob, y, 1, 1, 1, time * 1.8 + (p.id | 0) * 0.5);
      }
      gems.count = ng; cubes.count = nc;
      gems.instanceMatrix.needsUpdate = true;
      cubes.instanceMatrix.needsUpdate = true;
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
        if (rec.turret) rec.turret.update(dt, { facing: s.facing || 0, firing: !!s.boostT });
      }
      boxes.count = nb;
      boxes.instanceMatrix.needsUpdate = true;
    }

    function makeStructure(s, unitOf) {
      const obj = new THREE.Group();
      const col = colorFor(s.team);
      const rec = { obj, kind: s.kind, turret: null };
      if (s.kind === 'turret') {
        const u = unitOf ? unitOf(s.ownerId) : null;
        const skin = u ? u.skinId : 'default';
        rec.turret = (KA.Characters && KA.Characters.createTurret) ? KA.Characters.createTurret(skin) : fallbackTurret(col);
        obj.add(rec.turret.object3D);
      } else if (s.kind === 'safe') {
        const body = new THREE.Mesh(sg('safeBody', () => roundedBox(1.0, 0.7, 0.82, 0.12, 2).translate(0, 0.35, 0)), KA.Gfx.toon(col));
        const trim = new THREE.Mesh(sg('safeTrim', () => roundedBox(1.06, 0.1, 0.88, 0.04, 1).translate(0, 0.75, 0)), KA.Gfx.toon('#ffd23a', { emissive: '#8a5a00', emissiveIntensity: 0.4 }));
        const lock = new THREE.Mesh(sg('safeLock', () => new THREE.SphereGeometry(0.12, 8, 6).translate(0, 0.62, 0.44)), KA.Gfx.toon('#ffe27a', { emissive: '#ffb020', emissiveIntensity: 0.6 }));
        obj.add(body, trim, lock);
      } else if (s.kind === 'mine') {
        const base = new THREE.Mesh(sg('mineBase', () => new THREE.DodecahedronGeometry(0.5, 0).scale(1.2, 0.6, 1.2).translate(0, 0.2, 0)), KA.Gfx.toon('#7d6b8f'));
        obj.add(base);
        const cm = KA.Gfx.toon('#c04bff', { emissive: '#8a1fd0', emissiveIntensity: 0.7 });
        [[0, 0, 0.9, 1], [0.3, -0.2, 0.7, 0.8], [-0.28, 0.18, 0.65, 0.7], [0.1, 0.3, 0.55, 0.6]].forEach(c => {
          const cr = new THREE.Mesh(geoCrystal(), cm);
          cr.position.set(c[0], 0.42 + c[2] * 0.2, c[1]);
          cr.scale.setScalar(c[3]);
          obj.add(cr);
        });
      } else {
        const cube = new THREE.Mesh(geoCube(), KA.Gfx.toon(col));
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
      ownInst.forEach(m => { group.remove(m); m.dispose(); });
      ownTex.forEach(t => t.dispose());
      ownMat.forEach(m => m.dispose());
      ownGeo.forEach(g => g.dispose());
      W.structures.forEach(rec => { if (rec.turret) rec.turret.dispose(); });
      W.structures.clear();
      group.clear();
      tileRef.clear(); bushIndex.clear(); W.breakers.length = 0; bushRecs.length = 0;
    }

    applyShadows(KA.Gfx.shadows);
    return W;
  }

  KA.World = { build };
})();
