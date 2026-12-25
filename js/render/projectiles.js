/* Krawall Arena - Geschosse und Zielvorschau (Besitzer: H3).
 * Geschosse kommen aus sim.projectiles (Flug) und sim.lobs (Wuerfe im Bogen). Jeder style hat ein eigenes Aussehen:
 * Billboards aus dem Effekt-Atlas oder kleine 3D-Koerper (Nagel, Bohrer, Eisspeer, Kugel, Flasche, Enterhaken mit Kette).
 * Gegnerische Geschosse werden rot abgesetzt. Die Zielvorschau passt zu jeder Angriffsform und endet an Mauern. */
(function () {
  'use strict';
  const KA = window.KA;
  const THREE = window.THREE;
  const TAU = Math.PI * 2;
  const clamp = KA.util.clamp, lerp = KA.util.lerp;
  const ENEMY_TINT = '#ff3b3b';

  /* Aussehen je style. body: 'nail'|'drill'|'ice'|'ball' (3D) oder Billboard mit cell/size/color. */
  const STYLE = {
    star:    { cell: 'star', size: 0.55, c: '#ffe14a', add: true, spin: 9 },
    starBig: { cell: 'star', size: 0.85, c: '#ffe14a', add: true, spin: 11 },
    spark:   { cell: 'spark', size: 0.5, c: '#bfefff', add: true },
    note:    { cell: 'note', size: 0.62, c: '#ff7ad9' },
    harvest: { cell: 'leaf', size: 0.78, c: '#7dff6a', spin: 5 },
    turret:  { cell: 'flash', size: 0.42, c: '#ffd23a', add: true },
    bolt:    { cell: 'bolt', size: 1.3, c: '#f6f0ff', add: true, rotate: true },
    punch:   { cell: 'flash', size: 0.6, c: '#ffb35a', add: true },
    slash:   { cell: 'crescent', size: 1.0, c: '#9cfff0', add: true, rotate: true },
    smoke:   { cell: 'smoke', size: 0.8, c: '#9b93b5' },
    frost:   { cell: 'shard', size: 0.9, c: '#bff4ff', add: true },
    shardSmall: { cell: 'shard', size: 0.34, c: '#e8f6ff', add: true },
    nail:    { body: 'nail', c: '#e8eef7' },
    drill:   { body: 'drill', c: '#c9d2e0', spin: 22 },
    ice:     { body: 'ice', c: '#bff4ff' },
    cannon:  { body: 'ball', c: '#3b3f4f' },
    hook:    { body: 'hook', c: '#8a6a4a' },
    flask:   { body: 'flask', c: '#ff8a2a', scale: 1 },
    flaskBig:{ body: 'flask', c: '#ff8a2a', scale: 1.5 }
  };
  const DEFAULT_STYLE = { cell: 'soft', size: 0.5, c: '#ffffff', add: false };

  const state = {
    scene: null, ready: false,
    pNorm: null, pAdd: null, bodies: {}, hooks: [], aim: null,
    tmpM: new THREE.Matrix4(), tmpQ: new THREE.Quaternion(), tmpP: new THREE.Vector3(), tmpS: new THREE.Vector3(), tmpE: new THREE.Euler(),
    up: new THREE.Vector3(0, 1, 0), dir: new THREE.Vector3(), zero: new THREE.Vector3(), colT: new THREE.Color(), colE: new THREE.Color(ENEMY_TINT)
  };

  /* ---------- Geometrien (einmal) ---------- */
  function bodyGeo(kind) {
    if (kind === 'nail') return new THREE.CylinderGeometry(0.07, 0.1, 0.8, 6).rotateX(Math.PI / 2);
    if (kind === 'drill') return new THREE.ConeGeometry(0.16, 0.6, 6).rotateX(Math.PI / 2);
    if (kind === 'ice') return new THREE.OctahedronGeometry(0.22, 0).scale(0.7, 0.7, 1.8);
    if (kind === 'ball') return new THREE.SphereGeometry(0.28, 10, 8);
    if (kind === 'flask') {
      const pts = [[0.0, -0.3], [0.2, -0.22], [0.27, 0.02], [0.1, 0.18], [0.09, 0.3], [0.16, 0.36]].map(p => new THREE.Vector2(p[0], p[1]));
      return new THREE.LatheGeometry(pts, 8);
    }
    return new THREE.BoxGeometry(0.1, 1, 0.1);
  }

  /* Farbe: eigene Geschosse im style-Ton, gegnerische rot gemischt */
  function tint(hex, enemy) {
    state.colT.set(hex);
    if (enemy) state.colT.lerp(state.colE, 0.7);
    return state.colT;
  }

  function init(scene) {
    if (state.ready) return;
    state.scene = scene;
    const VFX = KA.VFX;
    state.pNorm = VFX.makePool('projNorm', 72, {});
    state.pAdd = VFX.makePool('projAdd', 72, { additive: true });
    scene.add(state.pNorm.mesh, state.pAdd.mesh);
    const mat = KA.Gfx.toon(0xffffff);
    ['nail', 'drill', 'ice', 'ball', 'flask'].forEach(kind => {
      const cap = kind === 'flask' ? 16 : 40;
      const im = new THREE.InstancedMesh(bodyGeo(kind), mat, cap);
      im.frustumCulled = false; im.count = 0; im.name = 'proj_' + kind;
      im.setColorAt(0, new THREE.Color(1, 1, 1));
      for (let i = 0; i < cap; i++) { state.tmpM.makeScale(0, 0, 0); im.setMatrixAt(i, state.tmpM); im.setColorAt(i, new THREE.Color(1, 1, 1)); }
      state.bodies[kind] = { mesh: im, cap, n: 0 };
      scene.add(im);
    });
    /* Enterhaken: Kopf und Kette, je eine Gruppe (selten mehr als eine gleichzeitig) */
    const hookMat = KA.Gfx.toon('#8a6a4a');
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const head = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 10), KA.Gfx.toon('#c9d2e0'));
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5), hookMat);
      g.add(head, chain);
      g.visible = false;
      g.userData.chain = chain;
      state.hooks.push(g);
      scene.add(g);
    }
    /* Zielvorschau: Fuellung und Kontur (Dreiecke werden jeden Aufruf neu geschrieben) */
    const fillGeo = new THREE.BufferGeometry();
    const fillPos = new Float32Array(3 * 3 * 220);
    fillGeo.setAttribute('position', new THREE.BufferAttribute(fillPos, 3));
    const edgeGeo = new THREE.BufferGeometry();
    const edgePos = new Float32Array(3 * 3 * 520);
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3));
    const fillMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.44, depthWrite: false, side: THREE.DoubleSide });
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide });
    const fill = new THREE.Mesh(fillGeo, fillMat), edge = new THREE.Mesh(edgeGeo, edgeMat);
    fill.frustumCulled = false; edge.frustumCulled = false;
    fill.renderOrder = 8; edge.renderOrder = 9;
    fill.visible = edge.visible = false;
    scene.add(fill, edge);
    state.aim = { fill, edge, fillPos, edgePos, fillGeo, edgeGeo, fillMat, edgeMat, nf: 0, ne: 0 };
    bandInit(scene);
    state.ready = true;
  }

  function clear() {
    if (!state.ready) return;
    const VFX = KA.VFX;
    VFX.flushPool(state.pNorm); VFX.flushPool(state.pAdd);
    [state.pNorm, state.pAdd].forEach(p => { for (let i = 0; i < p.cap; i++) VFX.killInst(p, i); VFX.flushPool(p); p.slots.forEach(s => { s.on = false; }); });
    Object.keys(state.bodies).forEach(k => { state.bodies[k].n = 0; state.bodies[k].mesh.count = 0; });
    state.hooks.forEach(h => { h.visible = false; });
    hideAim();
  }

  /* Geschosse eines Frames: sim.projectiles (Flug) und sim.lobs (Bogen) */
  /* Wellen (Knolle): Bogenband in der echten Trefferbreite statt eines kleinen Blattes */
  const WAVE_STYLE = { harvest: 1, note: 1 };
  const BAND_CAP = 8, BAND_SEG = 8, BAND_TRI = [0, 2, 8, 0, 8, 6];   // Stuetzpunkte A0 B0 B1 A0 B1 A1 in q
  function bandInit(scene) {
    const n = BAND_CAP * BAND_SEG * 6 * 3;
    const pos = new Float32Array(n), col = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 6;
    geo.setDrawRange(0, 0);
    scene.add(mesh);
    state.band = { geo, pos, col, mesh, n: 0, q: new Float32Array(12) };
  }
  /* Ein Bogenband in Trefferbreite (2 * p.r, waechst mit der Strecke); der Bogen woelbt sich in Flugrichtung */
  function drawBand(p, x, y, h, enemy) {
    const b = state.band;
    if (!b || b.n >= BAND_CAP) return;
    let dx = p.vx || 0, dz = p.vy || 0;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const px = -dz, pz = dx;
    const halfW = Math.max(0.5, p.r || 0.5);
    const cr = 1.0, cg = enemy ? 0.35 : 0.95, cb = enemy ? 0.35 : 0.6;
    const yy = h + 0.15;
    const base = b.n * BAND_SEG * 18;
    const q = b.q;
    for (let s = 0; s < BAND_SEG; s++) {
      for (let k = 0; k < 2; k++) {
        const t = -1 + 2 * (s + k) / BAND_SEG;
        const f = 0.35 * (1 - t * t);
        const cx = x + px * t * halfW + dx * f, cz = y + pz * t * halfW + dz * f;
        q[k * 6] = cx - dx * 0.13; q[k * 6 + 1] = cz - dz * 0.13;
        q[k * 6 + 2] = cx + dx * 0.13; q[k * 6 + 3] = cz + dz * 0.13;
        q[k * 6 + 4] = 0; q[k * 6 + 5] = 0;
      }
      /* Viereck (A0,B0,B1,A1) aus den Stuetzpunkten: 2 Dreiecke */
      for (let k = 0; k < 6; k++) {
        const o = base + s * 18 + k * 3, v = BAND_TRI[k];
        b.pos[o] = q[v]; b.pos[o + 1] = yy; b.pos[o + 2] = q[v + 1];
        b.col[o] = cr; b.col[o + 1] = cg; b.col[o + 2] = cb;
      }
    }
    b.n++;
  }
  function flushBands() {
    const b = state.band;
    if (!b) return;
    b.geo.setDrawRange(0, b.n * BAND_SEG * 6);
    b.geo.attributes.position.needsUpdate = true;
    b.geo.attributes.color.needsUpdate = true;
    b.n = 0;
  }

  const BODY_KINDS = ['nail', 'drill', 'ice', 'ball', 'flask'];
  const counts = { nail: 0, drill: 0, ice: 0, ball: 0, flask: 0 };
  const ZAXIS = new THREE.Vector3(0, 0, 1), spinQ = new THREE.Quaternion();
  function update(sim, alpha, time, unitOf, localTeam, hidden) {
    if (!state.ready) return;
    const VFX = KA.VFX, M = state.tmpM, Q = state.tmpQ, P = state.tmpP, S = state.tmpS;
    let np = 0, na = 0, hookN = 0;
    if (state.band) state.band.n = 0;
    for (let k = 0; k < BODY_KINDS.length; k++) counts[BODY_KINDS[k]] = 0;
    const list = sim.projectiles || [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (hidden && p.ownerId != null && hidden.has(p.ownerId)) continue;   // Geschoss eines versteckten Gegners verraet ihn nicht
      const st = STYLE[p.style] || DEFAULT_STYLE;
      const x = lerp(p.px == null ? p.x : p.px, p.x, alpha), y = lerp(p.py == null ? p.y : p.py, p.y, alpha);
      const h = (p.z || 0) + 0.4;
      const enemy = p.team !== localTeam;
      if (WAVE_STYLE[p.style]) { drawBand(p, x, y, h, enemy); continue; }
      const vx = p.vx || 0, vy = p.vy || 0;
      if (st.body === 'hook') {
        if (hookN < state.hooks.length) {
          const g = state.hooks[hookN++];
          g.visible = true;
          g.position.set(x, h, y);
          g.rotation.set(0, 0, 0);
          const owner = unitOf ? unitOf(p.ownerId) : null;
          if (owner) {
            const ox = lerp(owner.px == null ? owner.x : owner.px, owner.x, alpha), oy = lerp(owner.py == null ? owner.y : owner.py, owner.y, alpha);
            const ax = ox, ay = 0.7 + (owner.z || 0), az = oy;
            const dx = x - ax, dy = h - ay, dz = y - az;
            const len = Math.hypot(dx, dy, dz) || 0.001;
            const ch = g.userData.chain;
            ch.position.set(-dx / 2, -dy / 2, -dz / 2);
            ch.scale.set(1, len, 1);
            ch.quaternion.setFromUnitVectors(state.up, state.dir.set(dx / len, dy / len, dz / len));
            ch.visible = true;
            /* Kette: Mittelpunkt liegt zwischen Kopf und Besitzer */
            g.userData.chainFrom = [ax, ay, az];
          } else g.userData.chain.visible = false;
          g.children[0].rotation.y = time * 8;
        }
        continue;
      }
      if (st.body) {
        const b = state.bodies[st.body];
        if (!b) continue;
        const n = counts[st.body];
        if (n >= b.cap) continue;
        counts[st.body] = n + 1;
        const dir = state.dir.set(vx, 0, vy);
        if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
        dir.normalize();
        /* Koerper zeigen mit +Z in Flugrichtung, Eigendrehung um die eigene Achse */
        Q.setFromUnitVectors(ZAXIS, dir);
        if (st.spin) { spinQ.setFromAxisAngle(ZAXIS, time * st.spin + (p.id | 0)); Q.multiply(spinQ); }
        P.set(x, h, y); S.set(1, 1, 1);
        M.compose(P, Q, S);
        b.mesh.setMatrixAt(n, M);
        b.mesh.setColorAt(n, tint(st.c, enemy));
        continue;
      }
      /* Billboard: Groesse, Farbe, Drehung entlang Flugrichtung oder Eigendrehung */
      const rot = st.rotate ? Math.atan2(vy, vx) : (st.spin ? time * st.spin + p.id : 0);
      const c = tint(st.c, enemy);
      const size = st.size * (p.r ? clamp(p.r / 0.24, 0.6, 1.6) : 1);
      if (st.add) {
        if (na < state.pAdd.cap) VFX.writeInst(state.pAdd, na++, x, h, y, size, c.r, c.g, c.b, KA.Textures.fx(st.cell), 1, rot);
      } else if (np < state.pNorm.cap) {
        VFX.writeInst(state.pNorm, np++, x, h, y, size, c.r, c.g, c.b, KA.Textures.fx(st.cell), 1, rot);
      }
    }
    /* Lobs (Glutkolben): Bogen aus x0,y0 nach x1,y1; Hoehe aus z oder Sinusbogen */
    const lobs = sim.lobs || [];
    for (let i = 0; i < lobs.length; i++) {
      const l = lobs[i];
      if (hidden && l.ownerId != null && hidden.has(l.ownerId)) continue;
      const st = STYLE[l.style] || STYLE.flask;
      const b = state.bodies.flask;
      const n = counts.flask;
      if (n >= b.cap) break;
      counts.flask = n + 1;
      const x = lerp(l.px == null ? l.x : l.px, l.x, alpha), y = lerp(l.py == null ? l.y : l.py, l.y, alpha);
      const k = l.T > 0 ? clamp(l.t / l.T, 0, 1) : 0;
      /* Hoehe: sim liefert z; falls nicht, Sinusbogen zwischen Start und Ziel */
      const hgt = l.z != null ? (l.z || 0) : 1.1 * 4 * k * (1 - k);
      Q.setFromAxisAngle(state.up, time * 7 + (l.id | 0));
      const sc = st.scale || 1;
      P.set(x, hgt + 0.45, y); S.set(sc, sc, sc);
      M.compose(P, Q, S);
      b.mesh.setMatrixAt(n, M);
      b.mesh.setColorAt(n, tint(st.c, l.team !== localTeam));
    }
    /* Koerper-Meshes: Zahl setzen, Matrizen hochladen */
    for (let k = 0; k < BODY_KINDS.length; k++) {
      const key = BODY_KINDS[k], b = state.bodies[key];
      if (!b) continue;
      b.mesh.count = counts[key];
      b.mesh.instanceMatrix.needsUpdate = true;
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    }
    state.hooks.forEach((g, i) => { if (i >= hookN) g.visible = false; });
    flushBands();
    for (let i = np; i < state.pNorm.cap; i++) VFX.killInst(state.pNorm, i);
    for (let i = na; i < state.pAdd.cap; i++) VFX.killInst(state.pAdd, i);
    VFX.flushPool(state.pNorm); VFX.flushPool(state.pAdd);
  }

  /* ---------- Zielvorschau ---------- */
  /* Strahl ab (ox,oy) in Richtung (dx,dy) bis zur ersten Mauer (sichtbehindernde Kachel) oder maxL */
  function clipLen(map, ox, oy, dx, dy, maxL) {
    const step = 0.2;
    for (let s = step; s <= maxL; s += step) {
      const tx = Math.floor(ox + dx * s), ty = Math.floor(oy + dy * s);
      if (KA.tileBlocksShot(map.get(tx, ty))) return Math.max(0, s - step);
    }
    return maxL;
  }

  /* Ausgabe-Helfer: Dreieck, Ribbon und Kreis in die Puffer schreiben */
  function pushTri(buf, st, ax, az, bx, bz, cx, cz) {
    const o = st.nf * 9, a = buf;
    a[o] = ax; a[o + 1] = 0.06; a[o + 2] = az;
    a[o + 3] = bx; a[o + 4] = 0.06; a[o + 5] = bz;
    a[o + 6] = cx; a[o + 7] = 0.06; a[o + 8] = cz;
    st.nf++;
  }
  function pushEdgeTri(st, ax, az, bx, bz, cx, cz) {
    const o = st.ne * 9, a = st.edgePos;
    a[o] = ax; a[o + 1] = 0.07; a[o + 2] = az;
    a[o + 3] = bx; a[o + 4] = 0.07; a[o + 5] = bz;
    a[o + 6] = cx; a[o + 7] = 0.07; a[o + 8] = cz;
    st.ne++;
  }
  /* Polylinie als Band mit Breite w (Weltkoordinaten x,z) */
  function ribbon(st, pts, w) {
    for (let i = 0; i < pts.length - 2; i += 2) {
      const ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3];
      let dx = bx - ax, dz = bz - az;
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l * w, nz = dx / l * w;
      pushEdgeTri(st, ax + nx, az + nz, bx + nx, bz + nz, bx - nx, bz - nz);
      pushEdgeTri(st, ax + nx, az + nz, bx - nx, bz - nz, ax - nx, az - nz);
    }
  }
  /* Fan um (cx,cz) zwischen zwei Winkeln, Kontur als Polylinie */
  function sector(st, cx, cz, a0, a1, r, segs) {
    const pts = [];
    let px = cx, pz = cz;
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (a1 - a0) * i / segs;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (i > 0) pushTri(st.fillPos, st, cx, cz, px, pz, x, z);
      pts.push(x, z);
      px = x; pz = z;
    }
    /* Kontur geschlossen: Spoke links, Bogen, Spoke rechts (vorher fehlte der zweite Spoke) */
    ribbon(st, [cx, cz].concat(pts).concat([cx, cz]), 0.06);
    return pts;
  }
  /* Kreis (Konturband + Fuellung) */
  function circle(st, cx, cz, r, segs) {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = TAU * i / segs;
      pts.push(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
    for (let i = 0; i < segs; i++) pushTri(st.fillPos, st, cx, cz, pts[i * 2], pts[i * 2 + 1], pts[i * 2 + 2], pts[i * 2 + 3]);
    ribbon(st, pts, 0.05);
  }
  /* Rechteck entlang Richtung d von o, Laenge L, halbe Breite hw */
  function rect(st, ox, oz, dx, dz, L, hw) {
    const nx = -dz * hw, nz = dx * hw;
    const ex = ox + dx * L, ez = oz + dz * L;
    const A = [ox + nx, oz + nz], B = [ex + nx, ez + nz], C = [ex - nx, ez - nz], D = [ox - nx, oz - nz];
    pushTri(st.fillPos, st, A[0], A[1], B[0], B[1], C[0], C[1]);
    pushTri(st.fillPos, st, A[0], A[1], C[0], C[1], D[0], D[1]);
    ribbon(st, [A[0], A[1], B[0], B[1], C[0], C[1], D[0], D[1], A[0], A[1]], 0.05);
  }
  /* Trapez: Breite w0 am Ursprung, w1 am Ende */
  function trap(st, ox, oz, dx, dz, L, w0, w1) {
    const nx = -dz, nz = dx;
    const a = [ox + nx * w0 / 2, oz + nz * w0 / 2], b = [ox + dx * L + nx * w1 / 2, oz + dz * L + nz * w1 / 2];
    const c = [ox + dx * L - nx * w1 / 2, oz + dz * L - nz * w1 / 2], d = [ox - nx * w0 / 2, oz - nz * w0 / 2];
    pushTri(st.fillPos, st, a[0], a[1], b[0], b[1], c[0], c[1]);
    pushTri(st.fillPos, st, a[0], a[1], c[0], c[1], d[0], d[1]);
    ribbon(st, [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1], a[0], a[1]], 0.05);
  }
  /* Wurfbogen als Band (Punkte in der Ebene, mit Hoehe nur fuer Optik nicht genutzt) */
  function arc(st, ox, oz, dx, dz, L) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push(ox + dx * L * t, oz + dz * L * t);
    }
    ribbon(st, pts, 0.06);
  }

  function hideAim() {
    if (!state.aim) return;
    state.aim.fill.visible = state.aim.edge.visible = false;
  }

  /* Zielvorschau fuer den lokalen Spieler. origin = gerenderte Position {x,y}; aim = {type,dx,dy,mag} oder null.
   * def = Kaempferdaten (attack/super mit kind, range, spread ...). map = sim.map fuer Mauerkanten. */
  /* Arten, die mit mag verkuerzt werden (Wurf/Sprung/Luft) und ueber Mauern gehen */
  const ARC = { lob: 1, rain: 1, freezezone: 1, leap: 1, strike: 1, turret: 1 };
  function showAim(origin, aim, def, map) {
    if (!state.ready) return;
    const st = state.aim;
    if (!aim || !def || !origin || aim.type === 'gadget') { hideAim(); return; }
    const spec = aim.type === 'super' ? def.super : def.attack;
    if (!spec || spec.kind === 'cloak') { hideAim(); return; }        // Tarnung ohne Richtung: keine Vorschau
    const d = Math.hypot(aim.dx, aim.dy) || 1;
    const dx = aim.dx / d, dz = aim.dy / d;
    const mag = aim.mag == null ? 1 : clamp(aim.mag, 0, 1);
    const range = spec.range || 6;
    const kind = spec.kind;
    const isArc = !!ARC[kind];
    /* Wuerfe und Spruenge: Laenge nach mag; alle anderen Schuesse: volle Reichweite (Mauern kappen nur, wo sie stoppen) */
    const dist = isArc ? Math.max(0.5, mag * range) : range;
    const noClip = isArc || !!spec.breaksWalls || !!spec.pierce;
    const ox = origin.x, oz = origin.y;
    let L = noClip ? dist : clipLen(map, ox, oz, dx, dz, dist);
    let lx = ox + dx * L, lz = oz + dz * L;
    /* Sprung und Geschuetz landen auf der Karte (wie in der Sim geklemmt) */
    if (kind === 'leap' || kind === 'turret') {
      const r = spec.radius || 0.5;
      lx = clamp(lx, 1 + r, map.w - 1 - r);
      lz = clamp(lz, 1 + r, map.h - 1 - r);
      L = Math.hypot(lx - ox, lz - oz);
    }
    const wrap = { nf: 0, ne: 0, fillPos: st.fillPos, edgePos: st.edgePos };
    if (kind === 'spread' || kind === 'blast') {
      const spread = (spec.spread || 30) * Math.PI / 180;
      const base = Math.atan2(dz, dx);
      sector(wrap, ox, oz, base - spread / 2, base + spread / 2, Math.max(0.6, L), 18);
    } else if (kind === 'lob') {
      arc(wrap, ox, oz, dx, dz, L);
      circle(wrap, lx, lz, spec.radius || 1.2, 24);
    } else if (kind === 'rain' || kind === 'strike') {
      circle(wrap, lx, lz, (spec.scatter || 0) + (spec.radius || 0), 28);   // Streuung plus Radius
    } else if (kind === 'freezezone' || kind === 'leap') {
      circle(wrap, lx, lz, spec.radius || 1.2, 24);
    } else if (kind === 'turret') {
      circle(wrap, lx, lz, spec.radius || 0.5, 14);
    } else if (kind === 'wave' || kind === 'healwave') {
      trap(wrap, ox, oz, dx, dz, L, spec.width || 1.2, spec.widthEnd || spec.width || 2);
    } else if (kind === 'melee') {
      rect(wrap, ox, oz, dx, dz, Math.min(L, range), (spec.width || 1) / 2);
    } else if (kind === 'dash') {
      rect(wrap, ox, oz, dx, dz, L, (spec.width || 1) / 2);
    } else if (kind === 'split') {
      rect(wrap, ox, oz, dx, dz, L, 0.25);                                 // Kugel: Splitter entstehen erst beim Treffer
    } else if (kind === 'hook') {
      rect(wrap, ox, oz, dx, dz, L, 0.3);
    } else {
      rect(wrap, ox, oz, dx, dz, L, spec.pierce ? 0.2 : 0.3);
    }
    st.nf = wrap.nf; st.ne = wrap.ne;
    st.fillGeo.setDrawRange(0, st.nf * 3);
    st.edgeGeo.setDrawRange(0, st.ne * 3);
    st.fillGeo.attributes.position.needsUpdate = true;
    st.edgeGeo.attributes.position.needsUpdate = true;
    const isSuper = aim.type === 'super';
    st.fillMat.color.set(isSuper ? '#ffd23a' : '#ffffff');
    st.edgeMat.color.set(isSuper ? '#ffe98a' : '#ffffff');
    st.fill.visible = st.nf > 0;
    st.edge.visible = st.ne > 0;
  }

  KA.Projectiles = {
    init, clear, update,
    showAim, hideAim,
    STYLE
  };
})();
