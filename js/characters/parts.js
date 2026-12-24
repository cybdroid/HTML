/* Krawall Arena - Baukasten fuer prozedurale Figuren (Besitzer: H4).
 * Eine Figur ist je Materialgruppe EIN SkinnedMesh plus Gesichts-Quad und Kontur.
 * Jedes Teil haengt rigid an genau einem Knochen (Gewicht 1). Normalen werden ueber Kanten-Winkel geglaettet,
 * damit keine dunklen Facetten entstehen. Gesichter: je Kaempfer ein eigener Atlas (Augen, Brauen, Mund).
 * Alle Masse in Basis-Einheiten einer 1.6 hohen Figur; der Skalierungsfaktor s wird beim Bauen angewendet.
 * Benoetigt das globale THREE (vendor/three.min.js). Canvas nur beim Gesichts-Atlas. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const THREE = root.THREE;
  const P = KA.Parts = KA.Parts || {};

  /* ---------- Skelett (gleich fuer alle Kaempfer). Kopf ca. 45 Prozent der Hoehe. ---------- */
  // [Name, Elternknochen, Ruheposition in Basis-Einheiten (Figur steht auf y = 0, schaut nach +z)]
  P.BONES = [
    ['hips', null, [0, 0.52, 0]],
    ['chest', 'hips', [0, 0.70, 0]],
    ['head', 'chest', [0, 0.90, 0]],          // Halsgelenk unter dem Kopf (Kopfmitte bei 1.26)
    ['armL', 'chest', [-0.29, 0.84, 0]],
    ['foreL', 'armL', [-0.36, 0.64, 0]],
    ['handL', 'foreL', [-0.40, 0.47, 0.03]],
    ['armR', 'chest', [0.29, 0.84, 0]],
    ['foreR', 'armR', [0.36, 0.64, 0]],
    ['handR', 'foreR', [0.40, 0.47, 0.03]],
    ['legL', 'hips', [-0.12, 0.50, 0]],
    ['shinL', 'legL', [-0.12, 0.24, 0]],
    ['footL', 'shinL', [-0.12, 0.07, 0]],
    ['legR', 'hips', [0.12, 0.50, 0]],
    ['shinR', 'legR', [0.12, 0.24, 0]],
    ['footR', 'shinR', [0.12, 0.07, 0]],
    ['aux', 'chest', [0, 0.84, -0.14]],       // Umhang, Rucksack, Haarschopf hinten
    ['aux2', 'head', [0, 1.26, 0]]            // Hut, Antenne, Krone, Blattschopf (oben auf dem Kopf)
  ];
  P.BONE_INDEX = {};
  P.BONES.forEach((b, i) => { P.BONE_INDEX[b[0]] = i; });

  /* Gesichts-Ausdruecke im Atlas (4 Spalten x 2 Reihen, je 128 px) */
  P.FACE = { open: [0, 0], blink: [1, 0], happy: [2, 0], hurt: [3, 0], sad: [0, 1], dizzy: [1, 1], shout: [2, 1], wink: [3, 1] };
  P.FACE_SIZE = 0.46;                         // Kantenlaenge des Gesichts-Quads (Basis)
  P.FACE_Y = 1.26;                            // Hoehe der Gesichtsmitte (Basis)

  const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _nm = new THREE.Matrix3();
  const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _sc = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const _e = new THREE.Euler();

  /* ---------- Builder: sammelt Teile je Material und liefert ein Skinning-Geometrie ---------- */
  class Builder {
    /* s = Skalierung (1 = 1.6 hohe Basisfigur), f = Detail-Multiplikator fuer Segmente */
    constructor(s, detail) {
      this.s = s || 1;
      this.f = detail || 1;
      this.S = new THREE.Matrix4().makeScale(this.s, this.s, this.s);
      this.buckets = new Map();
    }
    bucket(mat) {
      let b = this.buckets.get(mat);
      if (!b) { b = { pos: [], nor: [], uv: [], sk: [], sw: [] }; this.buckets.set(mat, b); }
      return b;
    }
    /* Fuegt eine Geometrie hinzu. m = Matrix4 in Basis-Einheiten (Figurraum), wird mit s skaliert. */
    add(geo, mat, bone, m) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const M = _m.copy(this.S);
      if (m) M.multiply(m);
      _nm.getNormalMatrix(M);
      const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
      const b = this.bucket(mat);
      const bi = P.BONE_INDEX[bone];
      if (bi === undefined) throw new Error('Unbekannter Knochen ' + bone);
      for (let i = 0; i < pa.count; i++) {
        _v.fromBufferAttribute(pa, i).applyMatrix4(M);
        b.pos.push(_v.x, _v.y, _v.z);
        if (na) { _n.fromBufferAttribute(na, i).applyNormalMatrix(_nm).normalize(); b.nor.push(_n.x, _n.y, _n.z); }
        else b.nor.push(0, 1, 0);
        if (ua) b.uv.push(ua.getX(i), ua.getY(i)); else b.uv.push(0, 0);
        b.sk.push(bi, 0, 0, 0);
        b.sw.push(1, 0, 0, 0);
      }
      if (g !== geo) g.dispose();
      return this;
    }
    /* Kugel (ellipsoid ueber sc), optional Drehung rot = [rx,ry,rz] */
    ball(mat, bone, c, r, sc, seg, rot) {
      const seg2 = Math.max(5, Math.round((seg || 12) * this.f));
      const m = P.trs(c, rot || null, sc ? [sc[0] * r, sc[1] * r, sc[2] * r] : [r, r, r]);
      return this.add(new THREE.SphereGeometry(1, seg2, Math.max(4, Math.round(seg2 * 0.75))), mat, bone, m);
    }
    /* Halbkugel oben (top=true) bzw. unten (top=false) */
    dome(mat, bone, c, r, sc, seg, top) {
      const seg2 = Math.max(5, Math.round((seg || 14) * this.f));
      const g = new THREE.SphereGeometry(1, seg2, Math.max(4, Math.round(seg2 * 0.6)), 0, Math.PI * 2, top === false ? Math.PI / 2 : 0, Math.PI / 2);
      const s2 = sc || [1, 1, 1];
      return this.add(g, mat, bone, P.trs(c, null, [s2[0] * r, s2[1] * r, s2[2] * r]));
    }
    /* Kapsel zwischen zwei Punkten (Arme, Beine ohne Verjuengung) */
    limb(mat, bone, a, b, r, seg) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      const cl = Math.max(0.001, len - 2 * r);
      const seg2 = Math.max(4, Math.round((seg || 8) * this.f));
      const geo = new THREE.CapsuleGeometry(r, cl, 3, seg2);
      _p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      _q.setFromUnitVectors(_up, _n.set(dx, dy, dz).normalize());
      _sc.set(1, 1, 1);
      _m.compose(_p, _q, _sc);
      return this.add(geo, mat, bone, _m.clone());
    }
    /* Verjuengte Form zwischen a (Radius ra) und b (Radius rb), runde Enden: Arme, Beine, Haarstraehnen */
    taper(mat, bone, a, b, ra, rb, seg) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const L = Math.max(0.001, Math.hypot(dx, dy, dz));
      const N = Math.max(2, Math.round(3 * this.f));
      const pts = [];
      for (let i = 0; i <= N; i++) {                              // Kappe unten (Mittelpunkt a)
        const t = -Math.PI / 2 + (i / N) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.max(0.0005, ra * Math.cos(t)), ra * Math.sin(t)));
      }
      const M = 3;
      for (let i = 1; i <= M; i++) {                              // Seite
        const u = i / (M + 1);
        pts.push(new THREE.Vector2(ra + (rb - ra) * u, L * u));
      }
      for (let i = 0; i <= N; i++) {                              // Kappe oben (Mittelpunkt b)
        const t = (i / N) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.max(0.0005, rb * Math.cos(t)), L + rb * Math.sin(t)));
      }
      const geo = new THREE.LatheGeometry(pts, Math.max(5, Math.round((seg || 9) * this.f)));
      _q.setFromUnitVectors(_up, _n.set(dx, dy, dz).normalize());
      _p.set(a[0], a[1], a[2]);
      _sc.set(1, 1, 1);
      _m.compose(_p, _q, _sc);
      return this.add(geo, mat, bone, _m.clone());
    }
    /* Zylinder zwischen zwei Punkten */
    cyl(mat, bone, a, b, r, seg, rTop) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      const geo = new THREE.CylinderGeometry(rTop || r, r, len, Math.max(5, Math.round((seg || 10) * this.f)), 1);
      _p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      _q.setFromUnitVectors(_up, _n.set(dx, dy, dz).normalize());
      _sc.set(1, 1, 1);
      _m.compose(_p, _q, _sc);
      return this.add(geo, mat, bone, _m.clone());
    }
    /* Kegel von Basis (Radius rBase) zur Spitze (Radius rTip) */
    cone(mat, bone, base, tip, rBase, rTip) {
      return this.cyl(mat, bone, base, tip, rBase, 7, rTip || 0.001);
    }
    /* Quader mit Maßen [w,h,d] und optionaler Drehung */
    box(mat, bone, c, size, rot) {
      const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
      return this.add(geo, mat, bone, P.trs(c, rot || null, [1, 1, 1]));
    }
    /* Drehkoerper aus Profil [[radius, hoehe], ...] von unten nach oben (Achse y, dann rotiert) */
    lathe(mat, bone, prof, c, rot, seg) {
      const pts = prof.map(p => new THREE.Vector2(Math.max(0.0005, p[0]), p[1]));
      const geo = new THREE.LatheGeometry(pts, Math.max(5, Math.round((seg || 14) * this.f)));
      return this.add(geo, mat, bone, P.trs(c, rot || null, [1, 1, 1]));
    }
    /* Torus (Ringe, Krempen) */
    torus(mat, bone, c, R, r, rot, sc) {
      const geo = new THREE.TorusGeometry(R, r, Math.max(4, Math.round(6 * this.f)), Math.max(8, Math.round(14 * this.f)));
      return this.add(geo, mat, bone, P.trs(c, rot || null, sc || [1, 1, 1]));
    }
    /* Flach extrudierte Form in der XY-Ebene, Tiefe d */
    shape(mat, bone, shapeObj, d, c, rot, sc, bevel) {
      const geo = new THREE.ExtrudeGeometry(shapeObj, { depth: d, bevelEnabled: !!bevel, bevelThickness: bevel || 0, bevelSize: (bevel || 0) * 0.8, bevelSegments: 1, curveSegments: 5 });
      geo.translate(0, 0, -d / 2);
      return this.add(geo, mat, bone, P.trs(c, rot || null, sc || [1, 1, 1]));
    }
    triangles() {
      let n = 0; for (const b of this.buckets.values()) n += b.pos.length / 9; return n;
    }
    /* Liefert { geometry, keys }: Gruppen je Material, Normalen ueber Kanten-Winkel (65 Grad) geglaettet */
    finish() {
      const keys = [...this.buckets.keys()];
      smoothNormals(keys.map(k => this.buckets.get(k)), Math.cos(65 * Math.PI / 180));
      let total = 0;
      for (const k of keys) total += this.buckets.get(k).pos.length / 3;
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
      const sk = new Uint16Array(total * 4), sw = new Float32Array(total * 4);
      const geo = new THREE.BufferGeometry();
      let off = 0;
      keys.forEach((k, gi) => {
        const b = this.buckets.get(k), n = b.pos.length / 3;
        pos.set(b.pos, off * 3); nor.set(b.nor, off * 3); uv.set(b.uv, off * 2);
        sk.set(b.sk, off * 4); sw.set(b.sw, off * 4);
        geo.addGroup(off, n, gi);
        off += n;
      });
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(sk, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      geo.computeBoundingSphere();
      return { geometry: geo, keys };
    }
  }
  P.Builder = Builder;

  /* Normalen glaetten: gleiche Position + Flaechenwinkel unter dem Grenzwert -> gemittelte Normale.
   * Harte Kanten (Kisten, Klingen) bleiben, Rundungen werden weich. Arbeitet ueber alle Materialien hinweg. */
  function smoothNormals(buckets, cosLimit) {
    const tris = [];                     // {b, v (Index des ersten Vertex), n: [x,y,z], a: Flaeche}
    const map = new Map();
    const kf = (x, y, z) => Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000);
    for (const B of buckets) {
      for (let v = 0; v + 2 < B.pos.length / 3; v += 3) {
        const p = B.pos, i0 = v * 3, i1 = i0 + 3, i2 = i0 + 6;
        const ux = p[i1] - p[i0], uy = p[i1 + 1] - p[i0 + 1], uz = p[i1 + 2] - p[i0 + 2];
        const wx = p[i2] - p[i0], wy = p[i2 + 1] - p[i0 + 1], wz = p[i2 + 2] - p[i0 + 2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-12) continue;
        nx /= l; ny /= l; nz /= l;
        const rec = { B, v, n: [nx, ny, nz], a: l * 0.5 };
        tris.push(rec);
        for (let k = 0; k < 3; k++) {
          const q = i0 + k * 3, key = kf(p[q], p[q + 1], p[q + 2]);
          let arr = map.get(key);
          if (!arr) { arr = []; map.set(key, arr); }
          arr.push(rec);
        }
      }
    }
    for (const t of tris) {
      for (let k = 0; k < 3; k++) {
        const q = (t.v + k) * 3, p = t.B.pos;
        const list = map.get(kf(p[q], p[q + 1], p[q + 2])) || [t];
        let sx = 0, sy = 0, sz = 0;
        for (const o of list) {
          const d = o.n[0] * t.n[0] + o.n[1] * t.n[1] + o.n[2] * t.n[2];
          if (d < cosLimit) continue;
          sx += o.n[0] * o.a; sy += o.n[1] * o.a; sz += o.n[2] * o.a;
        }
        const l = Math.hypot(sx, sy, sz) || 1;
        const nr = t.B.nor;
        nr[q] = sx / l; nr[q + 1] = sy / l; nr[q + 2] = sz / l;
      }
    }
  }

  /* Transformationsmatrix aus Position, optionalem Euler [rx,ry,rz] und Skalierung */
  P.trs = function (c, rot, sc) {
    const m = new THREE.Matrix4();
    _p.set(c[0], c[1], c[2]);
    if (rot) _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], 'XYZ')); else _q.identity();
    _sc.set(sc[0], sc[1], sc[2]);
    return m.compose(_p, _q, _sc);
  };

  /* Form-Helfer */
  P.starShape = function (points, outer, inner) {
    const s = new THREE.Shape();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? inner : outer;
      const a = Math.PI / 2 + i * Math.PI / points;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.closePath();
    return s;
  };
  /* Blattform (Spitze oben, Mittellinie entlang +y) */
  P.leafShape = function (len, w) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(w, len * 0.3, w * 0.7, len * 0.85, 0, len);
    s.bezierCurveTo(-w * 0.7, len * 0.85, -w, len * 0.3, 0, 0);
    return s;
  };
  /* Umhang mit welligem Saum (XY-Ebene, oben breit) */
  P.capeShape = function (w, h, wave) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.quadraticCurveTo(w / 2 + 0.04, -h * 0.5, w / 2 + 0.06, -h);
    const N = 4;
    for (let i = 1; i <= N; i++) {
      const x = w / 2 + 0.06 - (w + 0.12) * (i / N);
      const y = -h - (i % 2 ? wave : 0);
      s.lineTo(x, y);
    }
    s.quadraticCurveTo(-w / 2 - 0.04, -h * 0.5, -w / 2, 0);
    return s;
  };

  /* ---------- Gesichter: je Kaempfer ein Atlas (4 x 2 Zellen a 128 px) ---------- */
  const INK = '#16081f';
  const CELL = 128;
  P.FACE_CFG = {
    vega:     { eye: 'big', iris: '#7a4dff', eyeScale: 1.15, lashes: true, brow: 'cool', mouth: 'smirk', blush: true },
    bolzen:   { eye: 'led', iris: '#ffe066', eyeScale: 1.0, brow: 'bar', mouth: 'grill', blush: false },
    brumm:    { eye: 'dot', iris: '#1d0f06', eyeScale: 0.85, brow: 'grimm', mouth: 'snout', blush: false, nose: true },
    pyra:     { eye: 'slit', iris: '#ffb020', eyeScale: 1.0, brow: 'spott', mouth: 'grin', blush: true },
    knolle:   { eye: 'big', iris: '#2f8f3a', eyeScale: 0.92, brow: 'soft', mouth: 'gap', blush: true },
    tuefti:   { eye: 'big', iris: '#2fb8b0', eyeScale: 1.0, brow: 'frech', mouth: 'grin', blush: true },
    frostine: { eye: 'big', iris: '#53d8ff', eyeScale: 1.05, lashes: true, brow: 'cool', mouth: 'smirk', blush: false },
    zack:     { eye: 'glow', iris: '#27f5a4', eyeScale: 1.0, brow: 'grimm', mouth: 'smirk', blush: false },
    donna:    { eye: 'big', iris: '#3557ff', eyeScale: 1.05, lashes: true, brow: 'spott', mouth: 'grin', blush: true },
    kralle:   { eye: 'none', brow: 'grimm', mouth: 'tooth', blush: false }
  };
  const FACE_DEFAULT = { eye: 'big', iris: '#2b2b40', eyeScale: 1, brow: 'soft', mouth: 'line', blush: true };
  const atlases = {};

  function setInk(g) { g.strokeStyle = INK; g.fillStyle = INK; }

  /* Augen einer Figur (cx,cy = Mitte) */
  function drawEye(g, cfg, cx, cy, expr, side) {
    const s = cfg.eyeScale || 1;
    const st = cfg.eye;
    if (st === 'none') return;
    if (expr === 'blink' || (expr === 'wink' && side < 0)) {
      setInk(g); g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 11 * s, cy); g.quadraticCurveTo(cx, cy + 7 * s, cx + 11 * s, cy); g.stroke();
      return;
    }
    if (expr === 'happy') {
      setInk(g); g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 11, cy + 4); g.quadraticCurveTo(cx, cy - 9, cx + 11, cy + 4); g.stroke();
      return;
    }
    if (expr === 'hurt') {
      setInk(g); g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 10, cy - 2); g.lineTo(cx + 10, cy + 2); g.stroke();
      return;
    }
    if (expr === 'dizzy') {
      setInk(g); g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 8, cy - 8); g.lineTo(cx + 8, cy + 8); g.moveTo(cx + 8, cy - 8); g.lineTo(cx - 8, cy + 8); g.stroke();
      return;
    }
    let k = s;
    if (expr === 'shout') k = s * 1.12;
    if (expr === 'sad') k = s * 0.9;
    if (st === 'big') {
      setInk(g);
      g.beginPath(); g.ellipse(cx, cy, 14 * k, 17 * k, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(cx, cy + 1, 11.5 * k, 14 * k, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = cfg.iris; g.beginPath(); g.ellipse(cx, cy + 3, 9 * k, 11 * k, 0, 0, Math.PI * 2); g.fill();
      setInk(g); g.beginPath(); g.ellipse(cx, cy + 4, 5 * k, 6.5 * k, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(cx + 4 * k, cy - 3 * k, 3.6 * k, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx - 3.5 * k, cy + 7 * k, 1.8 * k, 0, Math.PI * 2); g.fill();
      if (cfg.lashes) { setInk(g); g.lineWidth = 4.5; g.beginPath(); g.moveTo(cx - 14 * k, cy - 6 * k); g.quadraticCurveTo(cx, cy - 22 * k, cx + 14 * k, cy - 6 * k); g.stroke(); }
    } else if (st === 'slit') {
      setInk(g);
      g.beginPath(); g.moveTo(cx - 15, cy); g.quadraticCurveTo(cx, cy - 15, cx + 15, cy); g.quadraticCurveTo(cx, cy + 14, cx - 15, cy); g.fill();
      g.fillStyle = cfg.iris; g.beginPath(); g.ellipse(cx, cy, 9, 10, 0, 0, Math.PI * 2); g.fill();
      setInk(g); g.beginPath(); g.ellipse(cx, cy, 2.6, 8, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx + 3, cy - 4, 2.4, 0, Math.PI * 2); g.fill();
    } else if (st === 'glow') {
      g.fillStyle = cfg.iris; setInk(g); g.lineWidth = 3;
      g.beginPath(); g.moveTo(cx - 14, cy); g.quadraticCurveTo(cx, cy - 13, cx + 14, cy); g.quadraticCurveTo(cx, cy + 12, cx - 14, cy); g.fill();
      g.fillStyle = '#eafff4'; g.beginPath(); g.ellipse(cx, cy, 5, 6, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = cfg.iris; g.lineWidth = 2.5; g.stroke();
    } else if (st === 'led') {
      g.fillStyle = INK; g.beginPath(); g.roundRect ? g.roundRect(cx - 13, cy - 11, 26, 22, 5) : g.rect(cx - 13, cy - 11, 26, 22); g.fill();
      g.fillStyle = cfg.iris; g.beginPath(); g.roundRect ? g.roundRect(cx - 10, cy - 8, 20, 16, 4) : g.rect(cx - 10, cy - 8, 20, 16); g.fill();
      g.fillStyle = '#fff8cc'; g.beginPath(); g.arc(cx + 4, cy - 3, 3, 0, Math.PI * 2); g.fill();
    } else if (st === 'dot') {
      setInk(g); g.beginPath(); g.ellipse(cx, cy, 6.5 * k, 8 * k, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx + 2.5, cy - 3, 2.2, 0, Math.PI * 2); g.fill();
    }
    if (expr === 'sad') {                      // schwere Lider
      g.fillStyle = cfg.skinTone || '#f3c9a4';
      g.globalAlpha = 0.0;
      g.globalAlpha = 1;
    }
  }

  /* Augenbrauen: style + Lage. side -1 links, +1 rechts */
  function drawBrow(g, cfg, cx, cy, side, expr) {
    const st = cfg.brow, w = 15;
    setInk(g); g.lineCap = 'round';
    let tilt = 0, arch = 0, lift = 0;
    if (expr === 'sad' || expr === 'hurt') { tilt = side < 0 ? 6 : -6; lift = -1; }      // innen hoch
    if (expr === 'happy') lift = -3;
    if (st === 'cool') { tilt = (side < 0 ? 1 : -1) * 1.5; }
    if (st === 'grimm') { tilt = (side < 0 ? -6 : 6); lift = 3; }                      // V nach innen
    if (st === 'frech') { if (side > 0) { arch = -7; lift = -3; } else { tilt = 2; } }   // eine Braue hoch
    if (st === 'spott') { if (side > 0) { lift = -7; arch = -2; } else { lift = 2; tilt = -3; } }
    if (st === 'soft') { arch = -4; }
    if (st === 'bar') {
      g.fillStyle = INK; g.fillRect(cx - w, cy - 3 + lift, w * 2, 7); return;
    }
    g.lineWidth = st === 'cool' ? 8 : 7.5;
    g.beginPath();
    g.moveTo(cx - w, cy - tilt + lift + 2);
    g.quadraticCurveTo(cx, cy - 4 + arch + lift, cx + w, cy + tilt + lift + 2);
    g.stroke();
  }

  /* Mund: style, Lage cy */
  function drawMouth(g, cfg, expr) {
    const st = cfg.mouth, cx = 64, cy = 90;
    setInk(g); g.lineWidth = 5.5; g.lineCap = 'round';
    if (expr === 'hurt') { g.beginPath(); g.ellipse(cx, cy + 2, 6, 8, 0, 0, Math.PI * 2); g.fill(); return; }
    if (expr === 'dizzy') { g.beginPath(); g.moveTo(cx - 14, cy); for (let i = 0; i < 4; i++) g.quadraticCurveTo(cx - 14 + i * 7 + 3.5, cy + (i % 2 ? 4 : -4), cx - 14 + (i + 1) * 7, cy); g.stroke(); return; }
    if (expr === 'shout') {
      g.beginPath(); g.ellipse(cx, cy + 6, 16, 13, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff5c7a'; g.beginPath(); g.ellipse(cx, cy + 12, 8, 5, 0, 0, Math.PI * 2); g.fill();
      return;
    }
    if (expr === 'sad') { g.beginPath(); g.moveTo(cx - 12, cy + 8); g.quadraticCurveTo(cx, cy - 2, cx + 12, cy + 8); g.stroke(); return; }
    if (expr === 'wink') { g.beginPath(); g.moveTo(cx - 12, cy + 2); g.quadraticCurveTo(cx, cy + 14, cx + 14, cy - 3); g.stroke(); return; }
    if (expr === 'happy' && st !== 'grill' && st !== 'snout') {
      g.beginPath(); g.moveTo(cx - 17, cy - 3); g.quadraticCurveTo(cx, cy + 22, cx + 17, cy - 3); g.closePath(); g.fill();
      g.fillStyle = '#ff6f8e'; g.beginPath(); g.ellipse(cx, cy + 9, 9, 4.5, 0, 0, Math.PI); g.fill();
      return;
    }
    if (st === 'grin' || st === 'gap' || st === 'tooth') {
      g.beginPath(); g.moveTo(cx - 19, cy - 4); g.quadraticCurveTo(cx, cy + 20, cx + 19, cy - 4); g.closePath(); g.fill();
      g.fillStyle = '#ffffff'; g.fillRect(cx - 13, cy - 3, 26, 6);
      if (st === 'gap') { setInk(g); g.fillRect(cx - 2, cy - 4, 4, 7); }
      if (st === 'tooth') { g.fillStyle = '#ffffff'; g.fillRect(cx + 4, cy + 2, 5, 7); }
      g.fillStyle = '#ff6f8e'; g.beginPath(); g.ellipse(cx, cy + 10, 9, 4, 0, 0, Math.PI); g.fill();
    } else if (st === 'smirk') {
      g.beginPath(); g.moveTo(cx - 14, cy + 3); g.quadraticCurveTo(cx, cy + 14, cx + 17, cy - 6); g.stroke();
      g.beginPath(); g.arc(cx + 18, cy - 6, 2.2, 0, Math.PI * 2); g.fill();
    } else if (st === 'snout') {
      g.beginPath(); g.ellipse(cx, cy - 14, 8, 6, 0, 0, Math.PI * 2); g.fill();
      g.lineWidth = 4.5; g.beginPath(); g.moveTo(cx, cy - 8); g.lineTo(cx, cy - 2); g.moveTo(cx - 9, cy); g.quadraticCurveTo(cx - 4, cy + 7, cx, cy - 2); g.quadraticCurveTo(cx + 4, cy + 7, cx + 9, cy); g.stroke();
    } else if (st === 'grill') {
      g.fillStyle = INK;
      for (let i = 0; i < 4; i++) g.fillRect(cx - 16 + i * 9, cy - 1, 6, 8);
    } else {
      g.beginPath(); g.moveTo(cx - 9, cy + 2); g.quadraticCurveTo(cx, cy + 8, cx + 9, cy + 2); g.stroke();
    }
  }

  /* Eine Zelle zeichnen (Ursprung = Zellenecke) */
  function drawCell(g, cfg, expr) {
    const C = CELL / 128;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    g.scale(C, C);
    // Brauen und Augen (Abstand 44 px)
    drawBrow(g, cfg, 42, 34, -1, expr);
    drawBrow(g, cfg, 86, 34, 1, expr);
    drawEye(g, cfg, 42, 58, expr, -1);
    drawEye(g, cfg, 86, 58, expr, 1);
    if (cfg.blush) {
      g.fillStyle = 'rgba(255,111,142,0.85)';
      g.beginPath(); g.ellipse(28, 76, 9, 5.5, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(100, 76, 9, 5.5, 0, 0, Math.PI * 2); g.fill();
    }
    if (cfg.nose) { setInk(g); g.beginPath(); g.ellipse(64, 74, 7, 5, 0, 0, Math.PI * 2); g.fill(); }
    drawMouth(g, cfg, expr);
    g.restore();
  }

  /* Gesichts-Atlas je Kaempfer (gecacht). Kralle: ohne Augen (Stielaugen sind Geometrie). */
  P.faceAtlas = function (brawlerId) {
    if (atlases[brawlerId]) return atlases[brawlerId];
    if (typeof document === 'undefined') return null;
    const cfg = P.FACE_CFG[brawlerId] || FACE_DEFAULT;
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d');
    for (const name of Object.keys(P.FACE)) {
      const c = P.FACE[name];
      g.save(); g.translate(c[0] * CELL, c[1] * CELL); g.beginPath(); g.rect(0, 0, CELL, CELL); g.clip();
      drawCell(g, cfg, name);
      g.restore();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace || tex.colorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 2;
    atlases[brawlerId] = tex;
    return tex;
  };

  /* Gesichts-Quad (Ebene vor dem Kopf) am Knochen 'head'; Material 'face' */
  P.buildFace = function (s, detail, headR) {
    const b = new Builder(s, detail);
    const g = new THREE.PlaneGeometry(P.FACE_SIZE, P.FACE_SIZE);
    const hr = headR || 0.36;
    // Absolute Figurkoordinaten: Gesichtsmitte bei FACE_Y, Ebene knapp vor der Kopfkugel
    b.add(g, 'face', 'head', P.trs([0, P.FACE_Y, hr * 0.98 + 0.03], null, [1, 1, 1]));
    return b.finish();
  };

  /* Kontur-Material (Inverted Hull): Rueckseiten, entlang der Normale nach aussen verschoben */
  P.OUTLINE_WIDTH = 0.022;
  P.makeOutlineMaterial = function (color) {
    const m = new THREE.MeshBasicMaterial({ color: color || '#170b26', side: THREE.BackSide });
    m.onBeforeCompile = function (shader) {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        'vec3 transformed = vec3( position ) + normal * ' + P.OUTLINE_WIDTH.toFixed(4) + ';');
    };
    return m;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
