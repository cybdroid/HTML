/* Krawall Arena - Baukasten fuer prozedurale Figuren (Besitzer: H4).
 * Eine Figur ist EIN SkinnedMesh pro Materialgruppe (alle Teile je Material zusammengefasst) plus Gesichts-Quad und Kontur.
 * Jedes Teil haengt rigid an genau einem Knochen (Gewicht 1). So bleiben die Draw Calls niedrig,
 * und die Animation ist nur das Drehen der Knochen.
 * Alle Masse in Basis-Einheiten einer 1.6 hohen Figur; der Skalierungsfaktor s wird beim Bauen angewendet.
 * Benoetigt das globale THREE (vendor/three.min.js). Kein DOM ausser beim Gesichts-Atlas (Canvas). */
(function (root) {
  'use strict';
  const KA = root.KA;
  const THREE = root.THREE;
  const P = KA.Parts = KA.Parts || {};

  /* ---------- Skelett (gleich fuer alle Kaempfer) ---------- */
  // [Name, Elternknochen, Ruheposition in Basis-Einheiten (Welt, Figur steht auf y = 0, schaut nach +z)]
  P.BONES = [
    ['hips', null, [0, 0.62, 0]],
    ['chest', 'hips', [0, 0.80, 0]],
    ['head', 'chest', [0, 1.04, 0]],
    ['armL', 'chest', [-0.36, 0.95, 0]],
    ['foreL', 'armL', [-0.42, 0.79, 0]],
    ['handL', 'foreL', [-0.46, 0.66, 0.02]],
    ['armR', 'chest', [0.36, 0.95, 0]],
    ['foreR', 'armR', [0.42, 0.79, 0]],
    ['handR', 'foreR', [0.46, 0.66, 0.02]],
    ['legL', 'hips', [-0.13, 0.62, 0]],
    ['shinL', 'legL', [-0.13, 0.30, 0]],
    ['footL', 'shinL', [-0.13, 0.08, 0]],
    ['legR', 'hips', [0.13, 0.62, 0]],
    ['shinR', 'legR', [0.13, 0.30, 0]],
    ['footR', 'shinR', [0.13, 0.08, 0]],
    ['aux', 'chest', [0, 0.95, -0.12]],   // Umhang, Schwanz, Rucksack, Haarschopf hinten
    ['aux2', 'head', [0, 1.30, 0]]        // Hut, Antenne, Krone, Federn
  ];
  P.BONE_INDEX = {};
  P.BONES.forEach((b, i) => { P.BONE_INDEX[b[0]] = i; });

  /* Gesichts-Ausdruecke im Atlas (4 Spalten x 2 Reihen, je 256 px) */
  P.FACE = { open: [0, 0], blink: [1, 0], happy: [2, 0], hurt: [3, 0], sad: [0, 1], dizzy: [1, 1], shout: [2, 1], wink: [3, 1] };

  const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _nm = new THREE.Matrix3();
  const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _sc = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const _e = new THREE.Euler();

  /* ---------- Builder: sammelt Teile je Material und liefert ein Skinning-Geometrie ---------- */
  class Builder {
    /* s = Skalierung (1 = 1.6 hohe Basisfigur), geo-Detail: f = Segment-Multiplikator */
    constructor(s, detail) {
      this.s = s || 1;
      this.f = detail || 1;
      this.S = new THREE.Matrix4().makeScale(this.s, this.s, this.s);
      this.buckets = new Map();
      this.boneRest = P.BONES.map(b => b[2]);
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
    /* Komfort-Helfer (Positionen in Basis-Einheiten) */
    ball(mat, bone, c, r, sc, seg) {
      const seg2 = Math.round((seg || 14) * this.f);
      const m = P.trs(c, null, sc ? sc : [1, 1, 1]);
      return this.add(new THREE.SphereGeometry(r, seg2, Math.max(6, Math.round(seg2 * 0.7))), mat, bone, m);
    }
    /* Halbkugel oben (fuer Haarkappen): top=true -> obere Haelfte */
    dome(mat, bone, c, r, sc, seg, top) {
      const seg2 = Math.round((seg || 16) * this.f);
      const g = new THREE.SphereGeometry(r, seg2, Math.max(5, Math.round(seg2 * 0.6)), 0, Math.PI * 2, top === false ? Math.PI / 2 : 0, Math.PI / 2);
      return this.add(g, mat, bone, P.trs(c, null, sc || [1, 1, 1]));
    }
    /* Kapsel zwischen zwei Punkten (Arme, Beine) */
    limb(mat, bone, a, b, r, seg) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      const cl = Math.max(0.001, len - 2 * r);
      const seg2 = Math.round((seg || 8) * this.f);
      const geo = new THREE.CapsuleGeometry(r, cl, 4, seg2);
      _p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      _q.setFromUnitVectors(_up, _n.set(dx, dy, dz).normalize());
      _sc.set(1, 1, 1);
      _m.compose(_p, _q, _sc);
      return this.add(geo, mat, bone, _m.clone());
    }
    /* Zylinder zwischen zwei Punkten (Waffenlaeufe, Stiele) */
    cyl(mat, bone, a, b, r, seg, rTop) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      const geo = new THREE.CylinderGeometry(rTop || r, r, len, Math.round((seg || 10) * this.f), 1);
      _p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      _q.setFromUnitVectors(_up, _n.set(dx, dy, dz).normalize());
      _sc.set(1, 1, 1);
      _m.compose(_p, _q, _sc);
      return this.add(geo, mat, bone, _m.clone());
    }
    /* Quader mit Maßen [w,h,d] und optionaler Drehung (Euler, Rad) */
    box(mat, bone, c, size, rot) {
      const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
      return this.add(geo, mat, bone, P.trs(c, rot || null, [1, 1, 1]));
    }
    /* Drehkoerper aus Profil [[radius, hoehe], ...] von unten nach oben */
    lathe(mat, bone, prof, c, rot, seg) {
      const pts = prof.map(p => new THREE.Vector2(p[0], p[1]));
      const geo = new THREE.LatheGeometry(pts, Math.round((seg || 18) * this.f));
      return this.add(geo, mat, bone, P.trs(c, rot || null, [1, 1, 1]));
    }
    /* Torus (Ringe, Helmkrempen) */
    torus(mat, bone, c, R, r, rot, sc) {
      const geo = new THREE.TorusGeometry(R, r, Math.round(8 * this.f), Math.round(18 * this.f));
      return this.add(geo, mat, bone, P.trs(c, rot || null, sc || [1, 1, 1]));
    }
    /* Flach extrudierte Form (Sterne, Zacken) in der XY-Ebene, Tiefe d */
    shape(mat, bone, shapeObj, d, c, rot, sc, bevel) {
      const geo = new THREE.ExtrudeGeometry(shapeObj, { depth: d, bevelEnabled: !!bevel, bevelThickness: bevel || 0, bevelSize: (bevel || 0) * 0.8, bevelSegments: 1, curveSegments: 4 });
      geo.translate(0, 0, -d / 2);
      return this.add(geo, mat, bone, P.trs(c, rot || null, sc || [1, 1, 1]));
    }
    /* Anzahl Dreiecke bisher (zum Testen) */
    triangles() {
      let n = 0; for (const b of this.buckets.values()) n += b.pos.length / 9; return n;
    }
    /* Liefert { geometry, keys } - geometry hat Gruppen je Material, keys[i] = Material der Gruppe i */
    finish() {
      const keys = [...this.buckets.keys()];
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
  P.roundRectShape = function (w, h, r) {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };

  /* ---------- Gesichts-Atlas (ein gemeinsames Canvas fuer alle Figuren) ---------- */
  let faceTex = null;
  P.faceAtlas = function () {
    if (faceTex) return faceTex;
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const g = cv.getContext('2d');
    const INK = '#14081f';
    const eyeOpen = (cx, cy, rx, ry) => {
      g.fillStyle = INK; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx + rx * 0.32, cy - ry * 0.35, rx * 0.36, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx - rx * 0.35, cy + ry * 0.4, rx * 0.18, 0, Math.PI * 2); g.fill();
    };
    const arcUp = (cx, cy, w, h) => { g.beginPath(); g.moveTo(cx - w, cy + h * 0.3); g.quadraticCurveTo(cx, cy - h, cx + w, cy + h * 0.3); g.stroke(); };
    const arcDown = (cx, cy, w, h) => { g.beginPath(); g.moveTo(cx - w, cy - h * 0.3); g.quadraticCurveTo(cx, cy + h, cx + w, cy - h * 0.3); g.stroke(); };
    const cross = (cx, cy, s) => { g.beginPath(); g.moveTo(cx - s, cy - s); g.lineTo(cx + s, cy + s); g.moveTo(cx + s, cy - s); g.lineTo(cx - s, cy + s); g.stroke(); };
    const blush = (cx, cy) => { g.fillStyle = '#ff6f8e'; g.beginPath(); g.ellipse(cx, cy, 22, 12, 0, 0, Math.PI * 2); g.fill(); };
    // Augenbrauen: tilt > 0 = innen tiefer (wuetend/traurig), tilt < 0 = aussen tiefer
    const brow = (cx, cy, w, tilt) => { g.lineWidth = 12; g.beginPath(); g.moveTo(cx - w, cy - tilt); g.quadraticCurveTo(cx, cy - 6, cx + w, cy + tilt); g.stroke(); };
    const cells = {};
    const at = (name, fn) => { const [c, r] = P.FACE[name]; g.save(); g.translate(c * 256, r * 256); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = INK; fn(); g.restore(); };
    at('open', () => { eyeOpen(88, 118, 30, 38); eyeOpen(168, 118, 30, 38); brow(88, 66, 24, 0); brow(168, 66, 24, 0); blush(56, 158); blush(200, 158); g.strokeStyle = INK; g.lineWidth = 12; arcDown(128, 172, 20, 14); });
    at('blink', () => { arcDown(88, 120, 28, 12); arcDown(168, 120, 28, 12); brow(88, 66, 24, 0); brow(168, 66, 24, 0); blush(56, 158); blush(200, 158); g.lineWidth = 12; arcDown(128, 172, 20, 14); });
    at('happy', () => { arcUp(88, 124, 26, 30); arcUp(168, 124, 26, 30); blush(54, 160); blush(202, 160); g.fillStyle = INK; g.beginPath(); g.ellipse(128, 180, 36, 28, 0, 0, Math.PI); g.fill(); g.fillStyle = '#ff6f8e'; g.beginPath(); g.ellipse(128, 196, 22, 10, 0, 0, Math.PI * 2); g.fill(); });
    at('hurt', () => { g.lineWidth = 14; arcDown(88, 118, 24, 10); arcDown(168, 118, 24, 10); brow(88, 70, 22, -8); brow(168, 70, 22, -8); g.fillStyle = INK; g.beginPath(); g.ellipse(128, 184, 16, 22, 0, 0, Math.PI * 2); g.fill(); blush(56, 158); blush(200, 158); });
    at('sad', () => { eyeOpen(88, 122, 26, 32); eyeOpen(168, 122, 26, 32); brow(88, 72, 22, 9); brow(168, 72, 22, 9); g.lineWidth = 12; g.beginPath(); g.beginPath(); g.moveTo(104, 196); g.quadraticCurveTo(128, 170, 152, 196); g.stroke(); });
    at('dizzy', () => { g.lineWidth = 14; cross(88, 118, 22); cross(168, 118, 22); g.lineWidth = 12; g.beginPath(); g.moveTo(84, 180); for (let x = 84; x <= 172; x += 22) g.quadraticCurveTo(x + 11, x % 44 === 0 ? 166 : 194, x + 22, 180); g.stroke(); });
    at('shout', () => { eyeOpen(88, 112, 28, 34); eyeOpen(168, 112, 28, 34); brow(88, 58, 24, -6); brow(168, 58, 24, -6); g.fillStyle = INK; g.beginPath(); g.ellipse(128, 192, 44, 34, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ff5c7a'; g.beginPath(); g.ellipse(128, 206, 26, 14, 0, 0, Math.PI * 2); g.fill(); });
    at('wink', () => { arcDown(88, 120, 28, 12); eyeOpen(168, 118, 30, 38); brow(168, 66, 24, 0); blush(56, 158); blush(200, 158); g.lineWidth = 12; g.beginPath(); g.moveTo(106, 172); g.quadraticCurveTo(128, 196, 150, 172); g.stroke(); });
    faceTex = new THREE.CanvasTexture(cv);
    faceTex.colorSpace = THREE.SRGBColorSpace || faceTex.colorSpace;
    faceTex.minFilter = THREE.LinearMipmapLinearFilter;
    faceTex.magFilter = THREE.LinearFilter;
    faceTex.anisotropy = 2;
    return faceTex;
  };

  /* Gesichts-Quad (Ebene vor dem Kopf) fuer einen Ausdruck: Pflichtmaterial 'face', Knochen 'head' */
  P.buildFace = function (s, detail, headR) {
    const b = new Builder(s, detail);
    const g = new THREE.PlaneGeometry(0.40, 0.40);
    // Absolute Figurkoordinaten: Kopfmitte bei y = 1.2, Gesichtsebene knapp vor der Kopfkugel (Radius headR)
    const hr = headR || 0.32;
    b.add(g, 'face', 'head', P.trs([0, 1.2, hr * 0.97 + 0.02], null, [1, 1, 1]));
    return b.finish();
  };

  /* Blattform (Spitze oben, Mittellinie entlang +y), fuer Kopfbuesche */
  P.leafShape = function (len, w) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(w, len * 0.3, w * 0.7, len * 0.85, 0, len);
    s.bezierCurveTo(-w * 0.7, len * 0.85, -w, len * 0.3, 0, 0);
    return s;
  };

  /* Standard-Ausdruck-UV: Kachel im Atlas als repeat/offset auf einer Texturkopie */
  P.faceUV = function (tex, name) {
    const c = P.FACE[name] || P.FACE.open;
    tex.repeat.set(0.25, 0.5);
    tex.offset.set(c[0] * 0.25, 1 - (c[1] + 1) * 0.5);
  };

  /* Kontur-Material (Inverted Hull): Rueckseiten, entlang der Normale nach aussen verschoben */
  P.OUTLINE_WIDTH = 0.028;
  P.makeOutlineMaterial = function (color) {
    const m = new THREE.MeshBasicMaterial({ color: color || '#170b26', side: THREE.BackSide });
    m.onBeforeCompile = function (shader) {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        'vec3 transformed = vec3( position ) + normal * ' + P.OUTLINE_WIDTH.toFixed(4) + ';');
    };
    return m;
  };

  /* Material-Schluessel: welche Palette-Farbe, welche Eigenschaften */
  P.MAT_STYLE = {
    skin: { emissive: 0 }, skin2: { emissive: 0 }, main: { emissive: 0 }, accent: { emissive: 0 },
    hair: { emissive: 0 }, dark: { emissive: 0 }, metal: { emissive: 0 },
    glow: { emissive: 0.55 },
    white: { emissive: 0 }, eye: { emissive: 0 }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
