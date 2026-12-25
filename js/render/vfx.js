/* Krawall Arena - Effekte (Besitzer: H3).
 * Gepoolte, instanzierte Partikel: Billboards (normal und additiv) und flache Boden-Decals.
 * Dazu Trümmer, Zonen (Feuer/Heilung/Eis/Warnung), Gaswand, Lichtsaeulen, Schilde, Eisbloecke,
 * sowie Einheiten-Ringe und Blob-Schatten (ein Mesh, jeden Frame geschrieben).
 * Alle Meshes sind persistent (einmal in KA.VFX.init erzeugt); KA.VFX.clear() leert nur die Pools. */
(function () {
  'use strict';
  const KA = window.KA;
  const THREE = window.THREE;
  const TAU = Math.PI * 2;

  /* ---------- Shader ---------- */
  const BILL_VS = [
    'attribute vec4 aData;',
    'varying vec2 vUv; varying float vA; varying vec3 vC;',
    'void main() {',
    '  vec3 center = instanceMatrix[3].xyz;',
    '  float size = length(instanceMatrix[0].xyz);',
    '  float cs = cos(aData.z), sn = sin(aData.z);',
    '  vec2 r = vec2(cs * position.x - sn * position.y, sn * position.x + cs * position.y) * size;',
    '  vec4 mv = modelViewMatrix * vec4(center, 1.0);',
    '  mv.xy += r;',
    '  gl_Position = projectionMatrix * mv;',
    '  float col = mod(aData.x, 4.0), row = floor(aData.x / 4.0);',
    '  vUv = vec2((col + uv.x) / 4.0, (3.0 - row + uv.y) / 4.0);',
    '  vA = aData.y;',
    '  #ifdef USE_INSTANCING_COLOR',
    '    vC = instanceColor;',
    '  #else',
    '    vC = vec3(1.0);',
    '  #endif',
    '}'
  ].join('\n');

  const FLAT_VS = [
    'attribute vec4 aData;',
    'varying vec2 vUv; varying float vA; varying vec3 vC;',
    'void main() {',
    '  vec3 center = instanceMatrix[3].xyz;',
    '  float size = length(instanceMatrix[0].xyz);',
    '  float cs = cos(aData.z), sn = sin(aData.z);',
    '  vec2 r = vec2(cs * position.x - sn * position.y, sn * position.x + cs * position.y) * size;',
    '  gl_Position = projectionMatrix * viewMatrix * vec4(center + vec3(r.x, 0.0, r.y), 1.0);',
    '  float col = mod(aData.x, 4.0), row = floor(aData.x / 4.0);',
    '  vUv = vec2((col + uv.x) / 4.0, (3.0 - row + uv.y) / 4.0);',
    '  vA = aData.y;',
    '  #ifdef USE_INSTANCING_COLOR',
    '    vC = instanceColor;',
    '  #else',
    '    vC = vec3(1.0);',
    '  #endif',
    '}'
  ].join('\n');

  const SPRITE_FS = [
    'uniform sampler2D map;',
    'varying vec2 vUv; varying float vA; varying vec3 vC;',
    'void main() {',
    '  vec4 t = texture2D(map, vUv);',
    '  gl_FragColor = vec4(t.rgb * vC, t.a * vA);',
    '  if (gl_FragColor.a < 0.003) discard;',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  /* Zonen (Feuer, Heilung, Eis, Warnung): Kreis auf dem Boden mit animiertem Muster */
  const ZONE_VS = [
    'attribute vec4 aZ;',
    'varying vec2 vUv; varying vec4 vZ;',
    'void main() {',
    '  vec3 c = instanceMatrix[3].xyz;',
    '  float s = length(instanceMatrix[0].xyz);',
    '  vUv = uv; vZ = aZ;',
    '  vec3 wp = c + vec3(position.x * s, 0.0, position.y * s);',
    '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
    '}'
  ].join('\n');
  const ZONE_FS = [
    'uniform float uTime;',
    'varying vec2 vUv; varying vec4 vZ;',
    'void main() {',
    '  vec2 p = vUv * 2.0 - 1.0;',
    '  float d = length(p);',
    '  if (d > 1.0) discard;',
    '  float kind = vZ.x, prog = vZ.y, a = vZ.z;',
    '  vec3 col = kind < 0.5 ? vec3(1.0, 0.48, 0.1) : kind < 1.5 ? vec3(0.37, 0.88, 0.48) : kind < 2.5 ? vec3(0.5, 0.9, 1.0) : kind < 3.5 ? vec3(1.0, 0.24, 0.37) : vec3(0.35, 0.65, 1.0);',
    '  float ang = atan(p.y, p.x);',
    '  float swirl = 0.5 + 0.5 * sin(ang * 3.0 + d * 7.0 - uTime * 3.0);',
    '  float edge = smoothstep(0.82, 1.0, d);',
    '  float alpha = a * ((0.22 + 0.3 * swirl) * (1.0 - edge) + 0.55 * edge);',
    '  if (kind > 2.5) {',
    '    float pulse = 0.6 + 0.4 * sin(uTime * 10.0);',
    '    float fillR = 1.0 - smoothstep(prog - 0.03, prog, d);',
    '    float ring = smoothstep(0.9, 0.97, d) * (1.0 - smoothstep(0.97, 1.0, d));',
    '    alpha = a * (ring * (0.55 + 0.45 * pulse) + fillR * (kind > 3.5 ? 0.22 : 0.34));',
    '  }',
    '  alpha *= 1.0 - smoothstep(0.92, 1.0, prog) * 0.0;',
    '  gl_FragColor = vec4(col, alpha);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  /* Gaswand: Flaeche mit Loch (Rechteck oder Kreis), wabernd */
  const GAS_VS = [
    'varying vec2 vP;',
    'void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xz;',
    '  gl_Position = projectionMatrix * viewMatrix * wp; }'
  ].join('\n');
  const GAS_FS = [
    'uniform float uTime; uniform int uMode; uniform vec4 uRect; uniform vec3 uCircle;',
    'varying vec2 vP;',
    'void main() {',
    '  bool inside = false;',
    '  float dist = 0.0;',
    '  if (uMode == 1) { inside = vP.x > uRect.x && vP.x < uRect.z && vP.y > uRect.y && vP.y < uRect.w;',
    '    dist = min(min(vP.x - uRect.x, uRect.z - vP.x), min(vP.y - uRect.y, uRect.w - vP.y)); }',
    '  else if (uMode == 2) { dist = uCircle.z - length(vP - uCircle.xy); inside = dist > 0.0; }',
    '  if (uMode == 0 || inside) discard;',
    '  float wob = 0.5 + 0.5 * sin(vP.x * 1.7 + uTime * 1.3) * sin(vP.y * 1.9 - uTime * 1.1);',
    '  float edge = 1.0 - smoothstep(0.0, 1.2, abs(dist));',
    '  vec3 col = mix(vec3(0.45, 0.2, 0.75), vec3(0.3, 0.9, 0.55), wob);',
    '  gl_FragColor = vec4(col, 0.3 + 0.12 * wob + 0.45 * edge);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  /* Lichtsaeule und Blitz: vertikaler Verlauf, additiv */
  const COL_VS = [
    'varying float vT; varying vec3 vC;',
    'void main() {',
    '  vT = clamp((position.y + 3.0) / 6.0, 0.0, 1.0);',
    '  vC = vec3(1.0);',
    '  #ifdef USE_INSTANCING_COLOR',
    '    vC = instanceColor;',
    '  #endif',
    '  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n');
  const COL_FS = [
    'varying float vT; varying vec3 vC;',
    'void main() {',
    '  float f = pow(1.0 - vT, 1.6);',
    '  gl_FragColor = vec4(vC * f, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  /* Schild und Eis: Rand leuchtet, Innen dezent; Farbe per Instanz (additiv gedimmt) */
  const RIM_VS = [
    'varying vec3 vN; varying vec3 vV; varying vec3 vC;',
    'void main() {',
    '  vec4 mvp = modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
    '  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);',
    '  vV = normalize(-mvp.xyz);',
    '  vC = vec3(1.0);',
    '  #ifdef USE_INSTANCING_COLOR',
    '    vC = instanceColor;',
    '  #endif',
    '  gl_Position = projectionMatrix * mvp;',
    '}'
  ].join('\n');
  const RIM_FS = [
    'varying vec3 vN; varying vec3 vV; varying vec3 vC;',
    'void main() {',
    '  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);',
    '  gl_FragColor = vec4(vC * (0.25 + 1.2 * rim), 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  /* ---------- Zustand ---------- */
  const state = { root: null, ready: false, fx: null, pools: {}, zones: null, gas: null, cols: null, shields: null, ices: null, debris: [], debrisMesh: null, colorCache: new Map(), cols2: [], time: 0, uTimeZone: { value: 0 }, uTimeGas: { value: 0 } };
  const WHITE = [1, 1, 1];
  const IDENT = new THREE.Matrix4();

  function parseColor(c) {
    if (c == null) return WHITE;
    if (Array.isArray(c)) return c;
    const key = typeof c === 'number' ? c : String(c);
    let v = state.colorCache.get(key);
    if (!v) {
      const col = new THREE.Color(typeof c === 'number' ? c : c);
      v = [col.r, col.g, col.b];
      state.colorCache.set(key, v);
    }
    return v;
  }

  /* Ein gepooltes Partikel-Mesh: cap Instanzen, Daten direkt in die Instanz-Buffer geschrieben */
  function makePool(name, cap, opt) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const aData = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    geo.setAttribute('aData', aData);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: state.fx } },
      vertexShader: opt.flat ? FLAT_VS : BILL_VS,
      fragmentShader: SPRITE_FS,
      transparent: true,
      depthWrite: false,
      blending: opt.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.frustumCulled = false;
    mesh.renderOrder = opt.additive ? 6 : 5;
    mesh.name = 'vfx_' + name;
    for (let i = 0; i < cap; i++) {
      mesh.setMatrixAt(i, IDENT);
      mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const pool = { name, cap, mesh, mat, geo, aData, flat: !!opt.flat, slots: [], rr: 0, decal: 0 };
    for (let i = 0; i < cap; i++) pool.slots.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 1, s1: 1, cell: 0, r: 1, g: 1, b: 1, a0: 1, a1: 0, drag: 0, grav: 0, rot: 0, spin: 0 });
    return pool;
  }

  /* Direktes Schreiben einer Instanz (Matrix = Position+Groesse, Farbe, Daten) */
  function writeInst(pool, i, x, y, z, size, r, g, b, cell, alpha, rot) {
    const m = pool.mesh.instanceMatrix.array, o = i * 16;
    m[o] = size; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = size; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = size; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const c = pool.mesh.instanceColor.array;
    c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b;
    const d = pool.aData.array;
    d[i * 4] = cell; d[i * 4 + 1] = alpha; d[i * 4 + 2] = rot; d[i * 4 + 3] = 0;
  }
  function killInst(pool, i) {
    const m = pool.mesh.instanceMatrix.array, o = i * 16;
    m[o] = 0; m[o + 5] = 0; m[o + 10] = 0;
  }
  function flushPool(pool) {
    pool.mesh.instanceMatrix.needsUpdate = true;
    pool.mesh.instanceColor.needsUpdate = true;
    pool.aData.needsUpdate = true;
  }

  /* Partikel in einen freien Platz setzen (aelteste Instanz wird notfalls ueberschrieben) */
  function emit(poolName, o) {
    const pool = state.pools[poolName];
    if (!pool) return;
    let slot = null;
    for (let i = 0; i < pool.slots.length; i++) if (!pool.slots[i].on) { slot = pool.slots[i]; break; }
    if (!slot) slot = pool.slots[pool.rr++ % pool.slots.length];
    const c = parseColor(o.c);
    slot.on = true;
    slot.x = o.x; slot.y = o.y == null ? 0 : o.y; slot.z = o.z == null ? 0 : o.z;
    slot.vx = o.vx || 0; slot.vy = o.vy || 0; slot.vz = o.vz || 0;
    slot.t = 0; slot.life = Math.max(0.05, o.life || 0.5);
    slot.s0 = o.s0 == null ? 0.5 : o.s0; slot.s1 = o.s1 == null ? slot.s0 : o.s1;
    slot.cell = KA.Textures.fx(o.cell || 'soft');
    slot.r = c[0]; slot.g = c[1]; slot.b = c[2];
    slot.a0 = o.a0 == null ? 1 : o.a0; slot.a1 = o.a1 == null ? 0 : o.a1;
    slot.drag = o.drag || 0; slot.grav = o.grav || 0;
    slot.rot = o.rot || 0; slot.spin = o.spin || 0;
    return slot;
  }

  /* Ein Frame der Partikel: Bewegung, Groesse und Alpha ueber die Lebenszeit */
  function stepPool(pool, dt) {
    const sl = pool.slots;
    for (let i = 0; i < sl.length; i++) {
      const s = sl[i];
      if (!s.on) { killInst(pool, i); continue; }
      s.t += dt;
      if (s.t >= s.life) { s.on = false; killInst(pool, i); continue; }
      const k = s.t / s.life;
      if (s.drag) { const f = Math.exp(-s.drag * dt); s.vx *= f; s.vy *= f; s.vz *= f; }
      s.vy -= s.grav * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (pool.flat) s.y = Math.max(0.04, s.y);
      if (!pool.flat && s.y < 0.05) { s.y = 0.05; s.vy *= -0.2; s.vx *= 0.6; s.vz *= 0.6; }
      const e = 1 - (1 - k) * (1 - k);                    // schneller Start, weiches Ausklingen
      const size = s.s0 + (s.s1 - s.s0) * e;
      const alpha = s.a0 + (s.a1 - s.a0) * k;
      s.rot += s.spin * dt;
      writeInst(pool, i, s.x, s.y, s.z, size, s.r, s.g, s.b, s.cell, Math.max(0, alpha) * (k < 0.08 ? k / 0.08 : 1), s.rot);
    }
    flushPool(pool);
  }

  /* ---------- Trümmer: kleine Wuerfel mit Schwerkraft ---------- */
  const DEBRIS_CAP = 110;
  function debrisEmit(x, y, z, c, n, speed, size) {
    const col = parseColor(c);
    for (let k = 0; k < n; k++) {
      let d = null;
      for (let i = 0; i < state.debris.length; i++) if (!state.debris[i].on) { d = state.debris[i]; break; }
      if (!d) { if (state.debris.length < DEBRIS_CAP) { d = { on: false }; state.debris.push(d); } else d = state.debris[k % DEBRIS_CAP]; }
      const a = Math.random() * TAU, sp = speed * (0.4 + Math.random() * 0.8);
      d.on = true; d.x = x; d.y = z + 0.2; d.z = y;
      d.vx = Math.cos(a) * sp; d.vz = Math.sin(a) * sp; d.vy = 2.5 + Math.random() * 3.5 * (speed / 4);
      d.t = 0; d.life = 0.6 + Math.random() * 0.6;
      d.sz = size * (0.6 + Math.random() * 0.8);
      d.rx = Math.random() * TAU; d.ry = Math.random() * TAU; d.sx = (Math.random() - 0.5) * 12; d.sy = (Math.random() - 0.5) * 12;
      d.r = col[0] * (0.85 + Math.random() * 0.2); d.g = col[1] * (0.85 + Math.random() * 0.2); d.b = col[2] * (0.85 + Math.random() * 0.2);
    }
  }
  function debrisStep(dt) {
    const mesh = state.debrisMesh;
    if (!mesh) return;
    for (let i = 0; i < DEBRIS_CAP; i++) {
      const d = state.debris[i];
      if (!d || !d.on) { M4.makeScale(0, 0, 0); mesh.setMatrixAt(i, M4); continue; }
      d.t += dt;
      if (d.t >= d.life) { d.on = false; M4.makeScale(0, 0, 0); mesh.setMatrixAt(i, M4); continue; }
      d.vy -= 16 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < 0.08) { d.y = 0.08; d.vy *= -0.35; d.vx *= 0.7; d.vz *= 0.7; }
      d.rx += d.sx * dt; d.ry += d.sy * dt;
      const k = d.t / d.life, sc = d.sz * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
      Q4.setFromEuler(E4.set(d.rx, d.ry, 0));
      P4.set(d.x, d.y, d.z); S4.set(sc, sc, sc);
      M4.compose(P4, Q4, S4);
      mesh.setMatrixAt(i, M4);
      COLT.setRGB(d.r, d.g, d.b);
      mesh.setColorAt(i, COLT);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), S4 = new THREE.Vector3(), P4 = new THREE.Vector3(), E4 = new THREE.Euler(), COLT = new THREE.Color();

  /* ---------- Initialisierung (einmal) ---------- */
  function init(scene) {
    if (state.ready) return;
    state.fx = KA.Textures.get('fx');
    const root = new THREE.Group();
    root.name = 'vfx';
    state.root = root;
    scene.add(root);

    state.pools.norm = makePool('norm', 320, {});
    state.pools.add = makePool('add', 260, { additive: true });
    state.pools.flat = makePool('flat', 160, { flat: true });
    state.pools.unit = makePool('unit', 40, { flat: true });
    Object.keys(state.pools).forEach(k => root.add(state.pools[k].mesh));

    /* Trümmer */
    const dgeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const dmat = new THREE.MeshToonMaterial({ gradientMap: KA.Gfx.toonGradient });
    state.debrisMesh = new THREE.InstancedMesh(dgeo, dmat, DEBRIS_CAP);
    state.debrisMesh.frustumCulled = false;
    state.debrisMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    for (let i = 0; i < DEBRIS_CAP; i++) { M4.makeScale(0, 0, 0); state.debrisMesh.setMatrixAt(i, M4); state.debrisMesh.setColorAt(i, new THREE.Color(1, 1, 1)); }
    root.add(state.debrisMesh);

    /* Zonen */
    const zgeo = new THREE.PlaneGeometry(1, 1);
    zgeo.setAttribute('aZ', new THREE.InstancedBufferAttribute(new Float32Array(12 * 4), 4));
    state.zones = new THREE.InstancedMesh(zgeo, new THREE.ShaderMaterial({
      uniforms: { uTime: state.uTimeZone }, vertexShader: ZONE_VS, fragmentShader: ZONE_FS, side: THREE.DoubleSide,
      transparent: true, depthWrite: false
    }), 12);
    state.zones.frustumCulled = false;
    state.zones.count = 0;
    state.zones.renderOrder = 4;
    for (let i = 0; i < 12; i++) { M4.makeScale(0, 0, 0); state.zones.setMatrixAt(i, M4); }
    root.add(state.zones);

    /* Gaswand */
    const gasMat = new THREE.ShaderMaterial({
      uniforms: { uTime: state.uTimeGas, uMode: { value: 0 }, uRect: { value: new THREE.Vector4() }, uCircle: { value: new THREE.Vector3() } },
      vertexShader: GAS_VS, fragmentShader: GAS_FS, transparent: true, depthWrite: false
    });
    state.gas = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), gasMat);
    state.gas.rotation.x = -Math.PI / 2;
    state.gas.position.set(0, 0.5, 0);
    state.gas.visible = false;
    state.gas.renderOrder = 3;
    root.add(state.gas);

    /* Lichtsaeulen (Respawn, Blitz): additiv, vertikaler Verlauf */
    const colMat = new THREE.ShaderMaterial({ vertexShader: COL_VS, fragmentShader: COL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    state.cols = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 6, 14, 1, true), colMat, 12);
    state.cols.frustumCulled = false;
    state.cols.count = 0;
    state.cols.renderOrder = 7;
    state.cols.setColorAt(0, new THREE.Color(1, 1, 1));
    for (let i = 0; i < 12; i++) { M4.makeScale(0, 0, 0); state.cols.setMatrixAt(i, M4); state.cols.setColorAt(i, new THREE.Color(0, 0, 0)); }
    root.add(state.cols);

    /* Schilde und Eisbloecke: additiv, Randleuchten */
    const shMat = new THREE.ShaderMaterial({ vertexShader: RIM_VS, fragmentShader: RIM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    state.shields = new THREE.InstancedMesh(new THREE.SphereGeometry(0.62, 14, 10), shMat, 12);
    state.shields.frustumCulled = false; state.shields.count = 0;
    state.shields.setColorAt(0, new THREE.Color(1, 1, 1));
    for (let i = 0; i < 12; i++) { M4.makeScale(0, 0, 0); state.shields.setMatrixAt(i, M4); state.shields.setColorAt(i, new THREE.Color(0, 0, 0)); }
    root.add(state.shields);
    const icMat = new THREE.ShaderMaterial({ vertexShader: RIM_VS, fragmentShader: RIM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    state.ices = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 1.05, 0.95), icMat, 12);
    state.ices.frustumCulled = false; state.ices.count = 0;
    state.ices.setColorAt(0, new THREE.Color(1, 1, 1));
    for (let i = 0; i < 12; i++) { M4.makeScale(0, 0, 0); state.ices.setMatrixAt(i, M4); state.ices.setColorAt(i, new THREE.Color(0, 0, 0)); }
    root.add(state.ices);

    initRings(root);
    initOverlay();
    state.ready = true;
    KA.Gfx.onRestored(() => { /* Partikelmaterialien hochladen lassen */ Object.keys(state.pools).forEach(k => state.pools[k].mat.dispose()); });
  }

  /* Leert alle Pools und Zustaende (Matchende oder Matchstart) */
  function clear() {
    if (!state.ready) return;
    Object.keys(state.pools).forEach(k => {
      const pool = state.pools[k];
      pool.slots.forEach(s => { s.on = false; });
      for (let i = 0; i < pool.cap; i++) killInst(pool, i);
      flushPool(pool);
    });
    state.debris.forEach(d => { d.on = false; });
    state.cols2.length = 0;
    state.zones.count = 0;
    state.gas.visible = false;
    state.cols.count = 0; state.shields.count = 0; state.ices.count = 0;
  }

  /* Jeden Frame: Partikel, Trümmer, Lichtsaeulen */
  function update(dt, time) {
    if (!state.ready) return;
    state.time = time;
    state.uTimeZone.value = time;
    state.uTimeGas.value = time;
    stepPool(state.pools.norm, dt);
    stepPool(state.pools.add, dt);
    stepPool(state.pools.flat, dt);
    debrisStep(dt);
    /* Lichtsaeulen: wachsen, dann ausklingen */
    const c = state.cols2;
    let n = 0;
    for (let i = c.length - 1; i >= 0; i--) {
      const q = c[i];
      q.t += dt;
      if (q.t >= q.dur) { c.splice(i, 1); continue; }
      const k = q.t / q.dur, f = (k < 0.15 ? k / 0.15 : 1) * (k > 0.7 ? (1 - k) / 0.3 : 1);
      const grow = Math.max(0.05, Math.min(1, k * 4));
      /* Zylinder ist um 0 zentriert und 6 hoch: Mitte auf h/2 * grow, Skalierung in Y passend */
      P4.set(q.x, q.h / 2 * grow, q.y);
      S4.set(q.r, q.h / 6 * grow, q.r);
      Q4.identity();
      M4.compose(P4, Q4, S4);
      state.cols.setMatrixAt(n, M4);
      COLT.setRGB(q.cr * f, q.cg * f, q.cb * f);
      state.cols.setColorAt(n, COLT);
      n++;
    }
    state.cols.count = n;
    state.cols.instanceMatrix.needsUpdate = true;
    if (state.cols.instanceColor) state.cols.instanceColor.needsUpdate = true;
  }

  /* Einheiten-Decals (Ringe, Schatten, Richtungspfeile): jeden Frame neu schreiben */
  let decalN = 0;
  function decalBegin() { decalN = 0; }
  function decal(x, y, size, c, alpha, cell, rot) {
    const pool = state.pools.unit;
    if (decalN >= pool.cap) return;
    const col = parseColor(c);
    writeInst(pool, decalN, x, 0.035, y, size, col[0], col[1], col[2], KA.Textures.fx(cell || 'ring'), alpha, rot || 0);
    decalN++;
  }
  function decalEnd() {
    const pool = state.pools.unit;
    for (let i = decalN; i < pool.cap; i++) killInst(pool, i);
    flushPool(pool);
  }

  /* Zonen (sim.areas): kind fire/heal/ice/warn; t = Restzeit, T = Gesamtzeit */
  const ZONE_KIND = { fire: 0, heal: 1, ice: 2, warn: 3, ownwarn: 4 };
  function setZones(areas) {
    if (!state.ready) return;
    const m = state.zones.instanceMatrix.array, za = state.zones.geometry.attributes.aZ.array;
    let n = 0;
    for (let i = 0; i < (areas || []).length && n < 12; i++) {
      const a = areas[i];
      if (a.kind === 'gas') continue;
      const kind = ZONE_KIND[a.kind] == null ? 0 : ZONE_KIND[a.kind];
      const T = a.T > 0 ? a.T : 1;
      const isWarn = a.kind === 'warn' || a.kind === 'ownwarn';
      const prog = isWarn ? 1 - Math.max(0, a.t) / T : Math.min(1, Math.max(0, a.t) / T);
      const alpha = isWarn ? 0.9 : Math.min(1, Math.max(0.15, a.t * 3));
      const r = a.r * 2;
      const o = n * 16;
      m[o] = r; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = r; m[o + 11] = 0;
      m[o + 12] = a.x; m[o + 13] = 0.04; m[o + 14] = a.y; m[o + 15] = 1;
      za[n * 4] = kind; za[n * 4 + 1] = prog; za[n * 4 + 2] = alpha; za[n * 4 + 3] = 0;
      n++;
    }
    for (let i = n; i < 12; i++) { const o = i * 16; m[o] = 0; m[o + 10] = 0; }
    state.zones.count = n;
    state.zones.instanceMatrix.needsUpdate = true;
    state.zones.geometry.attributes.aZ.needsUpdate = true;
  }

  /* Gaswand: rect {x0,y0,x1,y1} (Gasring-Ereignis) oder Kreis {x,y,r} (Gaszone aus sim.areas) */
  function setGas(rect, circle) {
    if (!state.ready) return;
    const g = state.gas, u = g.material.uniforms;
    if (circle) { u.uMode.value = 2; u.uCircle.value.set(circle.x, circle.y, circle.r); g.visible = true; }
    else if (rect) { u.uMode.value = 1; u.uRect.value.set(rect.x0, rect.y0, rect.x1, rect.y1); g.visible = true; }
    else { g.visible = false; }
  }

  /* Lichtsaeule (Respawn) oder Blitz: vertikal, Farbe, Dauer */
  function column(x, y, c, dur, radius, height) {
    if (!state.ready) return;
    const col = parseColor(c);
    state.cols2.push({ x, y, t: 0, dur: dur || 0.9, r: radius || 0.5, h: height || 6, cr: col[0], cg: col[1], cb: col[2] });
    if (state.cols2.length > 12) state.cols2.shift();
  }

  /* Schild und Eisblock: pro Frame neu schreiben (Liste von {x,y,c,a,h}) */
  function setStatusVolumes(shieldList, iceList) {
    if (!state.ready) return;
    const write = (mesh, list, scaleY, yOff) => {
      const m = mesh.instanceMatrix.array, ca = mesh.instanceColor.array;
      let n = 0;
      for (let i = 0; i < list.length && n < 12; i++) {
        const e = list[i];
        const o = n * 16, s = e.scale || 1;
        m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
        m[o + 4] = 0; m[o + 5] = s * scaleY; m[o + 6] = 0; m[o + 7] = 0;
        m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0;
        m[o + 12] = e.x; m[o + 13] = yOff + (e.y || 0); m[o + 14] = e.z; m[o + 15] = 1;
        const col = parseColor(e.c), k = e.a == null ? 1 : e.a;
        ca[n * 3] = col[0] * k; ca[n * 3 + 1] = col[1] * k; ca[n * 3 + 2] = col[2] * k;
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    };
    write(state.shields, shieldList || [], 1, 0.62);
    write(state.ices, iceList || [], 1, 0.52);
  }

  /* Randtoenung: Vignette direkt vor der Kamera, sichtbar, wenn man im Gas steht */
  function initOverlay() {
    const c = document.createElement("canvas"); c.width = 64; c.height = 64; const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 14, 32, 32, 32);
    gr.addColorStop(0, "rgba(120,60,200,0)");
    gr.addColorStop(0.55, "rgba(120,60,200,0.15)");
    gr.addColorStop(1, "rgba(150,90,230,1)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.position.set(0, 0, -1);
    mesh.renderOrder = 999;
    mesh.frustumCulled = false;
    mesh.visible = false;
    state.overlay = mesh;
  }
  /* Randtoenung staerke 0..1 bei Bildbreite/-hoehe-Verhaeltnis aspect (Kamera-FOV 26 Grad, Abstand 1) */
  function setOverlay(alpha, aspect) {
    const o = state.overlay;
    if (!o) return;
    const h = 2 * Math.tan(13 * Math.PI / 180) * 1.02;
    o.scale.set(h * aspect, h, 1);
    o.material.opacity = alpha;
    o.visible = alpha > 0.01;
  }

  /* ---------- Einheitenringe und Richtungspfeil (eigenes Mesh, lesbar auf jedem Boden) ---------- */
  const RING_VS = [
    'attribute float aA;',
    'varying vec2 vUv; varying vec3 vC; varying float vA;',
    'void main() {',
    '  vec3 center = instanceMatrix[3].xyz;',
    '  float size = length(instanceMatrix[0].xyz);',
    '  gl_Position = projectionMatrix * viewMatrix * vec4(center + vec3(position.x * size, 0.0, position.y * size), 1.0);',
    '  vUv = uv; vA = aA;',
    '  #ifdef USE_INSTANCING_COLOR',
    '    vC = instanceColor;',
    '  #else',
    '    vC = vec3(1.0);',
    '  #endif',
    '}'
  ].join('\n');
  const RING_FS = [
    'varying vec2 vUv; varying vec3 vC; varying float vA;',
    'void main() {',
    '  vec2 p = vUv * 2.0 - 1.0;',
    '  float d = length(p);',
    '  if (d > 1.0) discard;',
    '  float band = smoothstep(0.62, 0.68, d) * (1.0 - smoothstep(0.80, 0.84, d));',
    '  float edge = smoothstep(0.84, 0.88, d) * (1.0 - smoothstep(0.96, 1.0, d));',
    '  float fill = (1.0 - smoothstep(0.58, 0.62, d)) * 0.22;',
    '  float a = clamp(band + edge + fill, 0.0, 1.0) * vA;',
    '  if (a < 0.01) discard;',
    '  vec3 dark = vec3(0.08, 0.04, 0.14);',
    '  vec3 rgb = (vC * (band + fill) + dark * edge) / max(band + edge + fill, 0.001);',
    '  gl_FragColor = vec4(rgb, a);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  const RING_CAP = 16;
  function initRings(root) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const aA = new THREE.InstancedBufferAttribute(new Float32Array(RING_CAP), 1);
    geo.setAttribute('aA', aA);
    /* DoubleSide: die Flaeche liegt in XZ, die Dreieckswindung zeigt dort nach unten */
    const mat = new THREE.ShaderMaterial({ vertexShader: RING_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const im = new THREE.InstancedMesh(geo, mat, RING_CAP);
    im.frustumCulled = false;
    im.renderOrder = 5;
    im.name = 'vfx_rings';
    im.setColorAt(0, new THREE.Color(1, 1, 1));
    for (let i = 0; i < RING_CAP; i++) { im.setMatrixAt(i, IDENT); im.setColorAt(i, new THREE.Color(1, 1, 1)); }
    im.count = 0;
    root.add(im);
    state.rings = { mesh: im, aA, n: 0 };
    /* Richtungspfeil: heller Keil mit dunkler Kontur */
    const tri = new Float32Array([0.5, 0, 0, -0.22, 0, 0.3, -0.22, 0, -0.3]);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(tri, 3));
    const fill = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false, transparent: true, side: THREE.DoubleSide }));
    const edge = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0x1a0c2a, depthWrite: false, transparent: true, side: THREE.DoubleSide }));
    edge.scale.set(1.35, 1, 1.35); edge.position.set(-0.04, -0.01, 0);
    fill.renderOrder = 7; edge.renderOrder = 6;
    const arrow = new THREE.Group();
    arrow.add(edge, fill);
    arrow.visible = false;
    root.add(arrow);
    state.arrow = arrow;
    state.arrowFill = fill.material;
  }

  function ringBegin() { if (state.rings) state.rings.n = 0; }
  /* Eine Ringflaeche: Mitte x,y (Spielkoordinaten), Groesse (Durchmesser), Farbe, Deckkraft 0..1 */
  function ringAdd(x, y, size, c, alpha) {
    const r = state.rings;
    if (!r || r.n >= RING_CAP) return;
    const i = r.n++;
    const m = r.mesh.instanceMatrix.array, o = i * 16;
    m[o] = size; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = size; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = 0.04; m[o + 14] = y; m[o + 15] = 1;
    const col = parseColor(c);
    const ca = r.mesh.instanceColor.array;
    ca[i * 3] = col[0]; ca[i * 3 + 1] = col[1]; ca[i * 3 + 2] = col[2];
    r.aA.array[i] = alpha == null ? 1 : alpha;
  }
  function ringEnd() {
    const r = state.rings;
    if (!r) return;
    r.mesh.count = r.n;
    r.mesh.instanceMatrix.needsUpdate = true;
    r.mesh.instanceColor.needsUpdate = true;
    r.aA.needsUpdate = true;
  }
  /* Richtungspfeil am Ring der eigenen Figur: sichtbar oder nicht, Position, Winkel (Spielkoordinaten) */
  function arrowShow(visible, x, y, angle, c) {
    const a = state.arrow;
    if (!a) return;
    a.visible = !!visible;
    if (!visible) return;
    a.position.set(x, 0.07, y);
    a.rotation.set(0, -(angle || 0), 0);
    a.scale.setScalar(0.9);
    state.arrowFill.color.setRGB(...(c ? parseColor(c) : [1, 1, 1]));
  }

  /* ---------- Voreinstellungen (aus Ereignissen und Zustaenden) ---------- */
  const rnd = (a, b) => a + (b - a) * Math.random();
  const RADIAL = (n, speed, o) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd(-0.3, 0.3), sp = speed * rnd(0.6, 1.2);
      emit('add', Object.assign({ x: o.x, y: o.y, z: o.z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(0, speed * 0.5), life: o.life || 0.35, s0: o.s0 || 0.4, s1: 0.05, cell: o.cell || 'spark', c: o.c || '#fff3b0', drag: 3.5, a1: 0 }, {}));
    }
  };

  const P = {
    /* Treffer: Funken und kleiner Blitz */
    hit(x, y, z, c) {
      emit('add', { x, y: z + 0.3, z: y, cell: 'flash', c: c || '#fff3b0', s0: 0.7, s1: 0.15, life: 0.12 });
      RADIAL(5, 4.5, { x, y: z + 0.3, z: y, cell: 'spark', c: c || '#ffe27a', s0: 0.45, life: 0.28 });
      emit('norm', { x, y: z + 0.2, z: y, cell: 'soft', c: '#ffffff', s0: 0.4, s1: 0.9, life: 0.2, a0: 0.5 });
    },
    /* Mündungsblitz */
    muzzle(x, y, z, c, size) {
      const s = size || 1;
      emit('add', { x, y: z + 0.45, z: y, cell: 'flash', c: c || '#fff6c8', s0: 0.9 * s, s1: 0.2, life: 0.13 });
      emit('add', { x, y: z + 0.45, z: y, cell: 'soft', c: c || '#ffe27a', s0: 0.6 * s, s1: 0.2, life: 0.16 });
    },
    /* Explosion mit Schockring, Rauch, Feuer, Brandfleck */
    explode(x, y, z, r, c) {
      const R = Math.max(0.6, r || 1.2);
      emit('add', { x, y: z + 0.4, z: y, cell: 'glow', c: '#fff2c0', s0: R * 2.6, s1: R * 3.2, life: 0.32 });
      emit('add', { x, y: z + 0.4, z: y, cell: 'flash', c: '#ffd23a', s0: R * 1.2, s1: R * 1.8, life: 0.25 });
      for (let i = 0; i < 6; i++) {
        const a = rnd(0, TAU), sp = rnd(1, 2.6) * R;
        emit('add', { x: x + Math.cos(a) * 0.2, y: z + 0.3, z: y + Math.sin(a) * 0.2, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(2, 4), grav: 6, cell: 'flame', c: c || '#ff9a2a', s0: R * 0.6, s1: R * 0.3, life: rnd(0.4, 0.7), a1: 0, drag: 1 });
      }
      for (let i = 0; i < 5; i++) {
        const a = rnd(0, TAU), sp = rnd(0.3, 1.2) * R;
        emit('norm', { x: x + Math.cos(a) * 0.3, y: z + 0.4, z: y + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(0.8, 1.8), cell: 'smoke', c: '#7a7086', s0: R * 0.7, s1: R * 1.8, life: rnd(0.8, 1.2), a0: 0.85, drag: 1.4, spin: rnd(-1, 1) });
      }
      RADIAL(8, 6 * R, { x, y: z + 0.3, z: y, cell: 'spark', c: '#fff0a0', s0: 0.5 * R, life: 0.4 });
      emit('flat', { x, y: 0.05, z: y, cell: 'ring', c: '#ffffff', s0: R * 0.8, s1: R * 3.2, life: 0.4, a0: 0.9, a1: 0 });
      emit('flat', { x, y: 0.05, z: y, cell: 'scorch', c: '#2e1d12', s0: R * 2.2, s1: R * 2.4, life: 6, a0: 0.8, a1: 0.0 });
      debrisEmit(x, y, z, '#8a6a4a', 6, 4.5, 0.22);
    },
    /* Staub, Rauch, Aufwirbelung */
    dust(x, y, z, n, c, size) {
      for (let i = 0; i < (n || 4); i++) {
        const a = rnd(0, TAU), sp = rnd(0.4, 1.2);
        emit('norm', { x: x + rnd(-0.2, 0.2), y: z + 0.2, z: y + rnd(-0.2, 0.2), vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(0.3, 0.9), cell: 'smoke', c: c || '#e9d6b0', s0: (size || 0.5) * rnd(0.6, 1), s1: (size || 0.5) * rnd(1.4, 2), life: rnd(0.45, 0.7), a0: 0.6, drag: 2 });
      }
    },
    /* Rauchwolke (Tod, Rueckzug) */
    puff(x, y, z, c, size) {
      for (let i = 0; i < 6; i++) {
        const a = rnd(0, TAU), sp = rnd(0.5, 1.6);
        emit('norm', { x: x + rnd(-0.3, 0.3), y: z + 0.3, z: y + rnd(-0.3, 0.3), vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(0.6, 1.4), cell: 'smoke', c: c || '#d7d0ff', s0: (size || 0.7) * 0.6, s1: (size || 0.7) * 1.7, life: rnd(0.6, 0.9), a0: 0.8, drag: 2.2 });
      }
    },
    /* Heilung: Pluszeichen steigen */
    heal(x, y, z) {
      for (let i = 0; i < 3; i++) emit('add', { x: x + rnd(-0.4, 0.4), y: z + 0.3, z: y + rnd(-0.3, 0.3), vy: rnd(1.2, 1.9), cell: 'plus', c: '#6fff8a', s0: 0.38, s1: 0.2, life: rnd(0.6, 0.9), drag: 0.5 });
      emit('add', { x, y: z + 0.1, z: y, cell: 'soft', c: '#5fe07a', s0: 1.2, s1: 1.6, life: 0.35, a0: 0.5 });
    },
    /* Sterne (Betaeubung, Tod, Aufpraller) */
    stars(x, y, z, n, c) {
      for (let i = 0; i < (n || 5); i++) {
        const a = rnd(0, TAU), sp = rnd(1.2, 2.6);
        emit('add', { x, y: z + 0.9, z: y, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(1, 2.4), grav: 4, cell: 'star', c: c || '#ffe14a', s0: 0.38, s1: 0.2, life: rnd(0.6, 0.9), spin: rnd(-6, 6), drag: 0.8 });
      }
    },
    /* Konfetti beim Sieg und bei Toren */
    confetti(x, y, z, n) {
      const cols = ['#ff4b8a', '#ffd23a', '#4be36a', '#3f8dff', '#c04bff', '#ff8a1f'];
      for (let i = 0; i < (n || 40); i++) {
        const a = rnd(0, TAU), sp = rnd(1.5, 5);
        emit('norm', { x, y: z + 0.5, z: y, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(5, 9), grav: 9, cell: 'shard', c: cols[i % cols.length], s0: rnd(0.16, 0.3), s1: 0.12, life: rnd(1.4, 2.2), spin: rnd(-12, 12), drag: 1.2, a1: 0.2 });
      }
    },
    /* Blaetter (Busch zerstoert) */
    leaves(x, y, z, c, n) {
      for (let i = 0; i < (n || 8); i++) {
        const a = rnd(0, TAU), sp = rnd(1, 2.6);
        emit('norm', { x, y: z + 0.6, z: y, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(2, 4), grav: 6, cell: 'leaf', c: c || '#3fb84a', s0: rnd(0.2, 0.34), s1: 0.12, life: rnd(0.7, 1.1), spin: rnd(-8, 8), drag: 1.4 });
      }
    },
    /* Schockring am Boden (Landung, Super) */
    ring(x, y, r, c, dur) {
      emit('flat', { x, y: 0.05, z: y, cell: 'ring', c: c || '#ffffff', s0: r * 0.6, s1: r * 2, life: dur || 0.35, a0: 0.9, a1: 0 });
    },
    /* Brandfleck */
    scorch(x, y, r) {
      emit('flat', { x, y: 0.05, z: y, cell: 'scorch', c: '#2e1d12', s0: r * 2, s1: r * 2.1, life: 6, a0: 0.75, a1: 0 });
    },
    /* Funkenstrom (Blitz, Ladungsfunken) */
    sparks(x, y, z, n, c) { RADIAL(n || 6, 5, { x, y: z + 0.4, z: y, cell: 'spark', c: c || '#bfefff', s0: 0.4, life: 0.3 }); },
    /* Feuer steigt (Brand-Status, Pfuetze) */
    flame(x, y, z, c, size) {
      emit('add', { x: x + rnd(-0.2, 0.2), y: z + 0.2, z: y + rnd(-0.2, 0.2), vy: rnd(1.2, 2), cell: 'flame', c: c || '#ff8a2a', s0: (size || 0.35) * rnd(0.8, 1.2), s1: 0.1, life: rnd(0.35, 0.55), grav: -1, a1: 0 });
    },
    /* Eissplitter (Frost) */
    ice(x, y, z) {
      for (let i = 0; i < 6; i++) {
        const a = rnd(0, TAU), sp = rnd(1.5, 3);
        emit('norm', { x, y: z + 0.5, z: y, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(1, 2.5), grav: 9, cell: 'shard', c: '#bff4ff', s0: 0.2, s1: 0.12, life: rnd(0.6, 0.9), spin: rnd(-6, 6) });
      }
    },
    /* Blitz am Boden (Lichtbogen plus Lichtsaeule) */
    bolt(x, y, c) {
      column(x, y, c || '#f6f0ff', 0.35, 0.22, 12);
      emit('add', { x, y: 0.2, z: y, cell: 'glow', c: '#ffffff', s0: 2.2, s1: 2.8, life: 0.3 });
      emit('flat', { x, y: 0.05, z: y, cell: 'ring', c: '#ffffff', s0: 1.2, s1: 3.2, life: 0.35, a0: 0.9, a1: 0 });
      P.sparks(x, y, 0, 8, '#fff6a0');
    },
    /* Kleine Staubspur hinter schnellen Einheiten */
    trail(x, y, z, c, size) {
      emit('norm', { x, y: z + 0.25, z: y, cell: 'soft', c: c || '#ffffff', s0: size || 0.4, s1: (size || 0.4) * 0.3, life: 0.35, a0: 0.5 });
    }
  };

  KA.VFX = {
    init, clear, update, emit, debrisEmit, setZones, setGas, column, setStatusVolumes,
    decalBegin, decal, decalEnd, P,
    /* Pool-Helfer, auch von projectiles.js genutzt */
    makePool, writeInst, killInst, flushPool,
    ringBegin, ringAdd, ringEnd, arrowShow,
    get ready() { return state.ready; },
    /* Zum Debuggen: Gas-Mesh und Zonen-Mesh */
    get gas() { return state.gas; },
    get overlay() { return state.overlay; },
    setOverlay,
    get zones() { return state.zones; },
    stats() { return { norm: state.pools.norm ? state.pools.norm.slots.filter(s => s.on).length : 0, add: state.pools.add ? state.pools.add.slots.filter(s => s.on).length : 0 }; }
  };
})();
