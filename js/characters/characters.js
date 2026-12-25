/* Krawall Arena - Figuren-Instanzen und prozedurale Animation (Besitzer: H4).
 * c = KA.Characters.create(brawlerId, skinId, { outline:true, lod:'match'|'menu' })
 *   c.object3D (Wurzel, H3 setzt Position), c.height
 *   c.update(dt, { moving, speed, facing, aimAngle, aiming, z, stunned, frozen, carrying, dead })
 *     setzt object3D.rotation.y selbst. z = Flughoehe, wird INTERN als Hebung angewendet (H3 setzt position.y NICHT zusaetzlich).
 *   c.play('attack'|'super'|'gadget'|'hit'|'spawn'|'win'|'lose'|'death'|'idleFun')
 *   c.setOpacity(o), c.flash(color, dur), c.dispose()
 * KA.Characters.createTurret(skinId) -> { object3D, height, update(dt, {facing, firing}), dispose() }
 * Geometrie und Gesichts-Atlas sind je Kaempfer+Skin+Detail geteilt; Skelett und Materialien gehoeren jeder Instanz. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const THREE = root.THREE;
  const P = KA.Parts;
  const M = KA.Models;
  const C = KA.Characters = KA.Characters || {};
  const U = KA.util;
  const BI = P.BONE_INDEX;
  const NB = P.BONES.length;
  const HIPY = NB * 3;                    // Zusatzkanal: Hueftoffset in Y
  const PI = Math.PI;

  const FIXED = { white: '#ffffff', eye: '#14081f', flameR: '#e63b2e', flameO: '#ff8a1f', flameY: '#ffd23a' };
  const OUTLINE_COLOR = '#170b26';
  const TPL = {};                         // Geometrie-Vorlagen je Kaempfer+Skin+Detail
  const BASE = {};                        // Basis-Toon-Material je Farbe (nie veraendert)
  let grad = null;
  const TURRET_TPL = {};                  // Geschuetz-Geometrie je Skin

  function gradientMap() {
    if (grad) return grad;
    grad = new THREE.DataTexture(new Uint8Array([96, 190, 255]), 3, 1, THREE.RedFormat);
    grad.minFilter = THREE.NearestFilter; grad.magFilter = THREE.NearestFilter;
    grad.needsUpdate = true;
    return grad;
  }

  /* Weicher Licht-Schatten-Verlauf: 16 Stufen, linear interpoliert (kein harter Sprung) */
  let softG = null;
  function softGradient() {
    if (softG) return softG;
    const d = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      const t = i / 15, sm = t * t * (3 - 2 * t);
      d[i] = Math.round(255 * (0.4 + 0.6 * sm));
    }
    softG = new THREE.DataTexture(d, 16, 1, THREE.RedFormat);
    softG.minFilter = THREE.LinearFilter; softG.magFilter = THREE.LinearFilter;
    softG.needsUpdate = true;
    return softG;
  }
  /* Basis-Material je Farbe (nie veraendert). Warmer, heller Schatten ueber Eigenleuchten statt kaltem Dunkel. */
  function baseToon(color) {
    let m = BASE[color];
    if (m) return m;
    m = new THREE.MeshToonMaterial({ color: color, gradientMap: softGradient(), emissive: new THREE.Color('#3a1d33'), emissiveIntensity: 0.65 });
    BASE[color] = m;
    return m;
  }

  /* Eigenes Material je Instanz (Klon), damit Deckkraft und Blitz nur diese Figur betreffen */
  function instMat(key, pal) {
    const color = pal[key] || FIXED[key] || '#8a8a9a';
    const m = baseToon(color).clone();
    m.userData.base = m.emissive.clone();
    if (key === 'glow') { m.emissive.set(color); m.emissiveIntensity = 0.55; m.userData.base.copy(m.emissive); }
    return m;
  }

  function template(id, skinId, lod) {
    const key = id + '|' + skinId + '|' + lod;
    let t = TPL[key];
    if (!t) {
      const mdl = M.build(id, skinId, lod === 'menu' ? 1.6 : 0.7);
      t = TPL[key] = { main: mdl.main, face: mdl.face, height: mdl.height, scale: mdl.scale, palette: mdl.palette };
    }
    return t;
  }

  /* Knochen in Ruheposition aufbauen (Positionen relativ zum Elternknochen, skaliert) */
  function makeBones(s) {
    const bones = P.BONES.map(b => { const bone = new THREE.Bone(); bone.name = b[0]; return bone; });
    const rest = P.BONES.map(b => [b[2][0] * s, b[2][1] * s, b[2][2] * s]);
    P.BONES.forEach((b, i) => {
      const pi = b[1] ? BI[b[1]] : -1;
      const par = pi >= 0 ? rest[pi] : [0, 0, 0];
      bones[i].position.set(rest[i][0] - par[0], rest[i][1] - par[1], rest[i][2] - par[2]);
      if (pi >= 0) bones[pi].add(bones[i]);
    });
    return { bones, rest };
  }

  /* ---------- Bewegungsgruppen (schreiben Offsets in tg; Kanal 0=x 1=y 2=z) ---------- */
  function A(tg, bi, ch, v) { tg[bi * 3 + ch] += v; }
  const I = { hips: BI.hips, chest: BI.chest, head: BI.head, armL: BI.armL, foreL: BI.foreL, armR: BI.armR, foreR: BI.foreR,
    legL: BI.legL, shinL: BI.shinL, legR: BI.legR, shinR: BI.shinR, aux: BI.aux, aux2: BI.aux2 };
  function tri(p) { return p < 0.5 ? p * 2 : (1 - p) * 2; }
  function env(p) { return Math.sin(Math.min(1, Math.max(0, p)) * PI); }

  const G = {
    shoot(tg, p, t) { const r = Math.exp(-t * 16); A(tg, I.armR, 0, -0.55 * r); A(tg, I.foreR, 0, -0.5 * r); A(tg, I.chest, 0, -0.14 * r); A(tg, I.aux, 0, 0.12 * r); },
    punch(tg, p, t, k) { const q = tri(p), r = (k & 1) ? 1 : 0; A(tg, r ? I.armR : I.armL, 0, -1.7 * q); A(tg, r ? I.foreR : I.foreL, 0, -0.5 * q); A(tg, I.chest, 1, (r ? -0.35 : 0.35) * q); A(tg, I.chest, 0, 0.1 * q); },
    throw(tg, p) {
      let x;
      if (p < 0.35) x = 2.0 * (p / 0.35);
      else if (p < 0.65) x = 2.0 - 3.6 * ((p - 0.35) / 0.3);
      else x = -1.6 * (1 - (p - 0.65) / 0.35);
      A(tg, I.armR, 0, x); A(tg, I.foreR, 0, -0.3 * env(p));
      A(tg, I.chest, 1, -0.3 * env(p));
    },
    wave(tg, p, t) { const e = env(p); A(tg, I.armL, 0, -2.5 * e); A(tg, I.armR, 0, -2.5 * e); A(tg, I.foreL, 2, 0.25 * Math.sin(t * 20) * e); A(tg, I.foreR, 2, -0.25 * Math.sin(t * 20) * e); A(tg, I.chest, 0, -0.1 * e); A(tg, I.head, 0, -0.15 * e); },
    slash(tg, p) { const e = env(p); A(tg, I.chest, 0, 0.5 * e); A(tg, I.chest, 1, (p - 0.5) * 1.2 * e); A(tg, I.armR, 0, -1.3 * e); A(tg, I.armR, 2, 0.3 * e); },
    big(tg, p) { const e = env(p); A(tg, I.armL, 0, -2.1 * e); A(tg, I.armR, 0, -2.1 * e); A(tg, I.chest, 0, -0.22 * e); A(tg, I.foreL, 0, -0.2 * e); A(tg, I.foreR, 0, -0.2 * e); },
    barrage(tg, p, t) { const e = env(p); A(tg, I.armR, 0, -1.5 * e); A(tg, I.armR, 1, 0.6 * Math.sin(t * 38) * e); A(tg, I.foreR, 0, (-0.8 + 0.4 * Math.sin(t * 30)) * e); A(tg, I.chest, 1, 0.2 * Math.sin(t * 16) * e); },
    hook(tg, p) { const e = Math.sin(Math.min(1, p * 2) * PI * 0.5); A(tg, I.armR, 0, -1.8 * e); A(tg, I.chest, 1, -0.3 * e); },
    turret(tg, p) { const r = Math.min(1, p * 3); A(tg, I.armR, 0, -1.9 * r); A(tg, I.foreR, 0, -0.9 * r); A(tg, I.chest, 1, 0.12 * r); },
    bolt(tg, p) { const e = env(p); A(tg, I.armR, 0, -2.9 * e); A(tg, I.head, 0, -0.2 * e); A(tg, I.chest, 0, -0.1 * e); },
    cloak(tg, p) { const e = env(p); A(tg, I.armL, 2, 1.0 * e); A(tg, I.armR, 2, -1.0 * e); A(tg, I.chest, 1, p * 6.283); A(tg, I.chest, 0, 0.2 * e); },
    leap(tg, p) {
      const crouch = p < 0.25 ? p / 0.25 : 0;
      const air = p >= 0.25 ? Math.sin((p - 0.25) / 0.75 * PI) : 0;
      tg[HIPY] += -0.05 * crouch + 0.22 * air;
      A(tg, I.legL, 0, -0.9 * air); A(tg, I.legR, 0, -0.9 * air);
      A(tg, I.shinL, 0, 1.2 * air); A(tg, I.shinR, 0, 1.2 * air);
      A(tg, I.armL, 0, -2.0 * air); A(tg, I.armR, 0, -2.0 * air);
    },
    dash(tg, p) { const e = env(p); A(tg, I.chest, 0, 0.7 * e); A(tg, I.armL, 0, 0.9 * e); A(tg, I.armR, 0, 0.9 * e); },
    reload(tg, p, t) { const e = env(p); A(tg, I.armR, 0, -1.3 * e); A(tg, I.foreR, 0, (-1.0 + 0.3 * Math.sin(t * 30)) * e); },
    shield(tg, p) { const e = env(p); tg[HIPY] += -0.06 * e; A(tg, I.armL, 0, -1.0 * e); A(tg, I.armR, 0, -1.0 * e); A(tg, I.chest, 0, 0.2 * e); A(tg, I.foreL, 0, -1.2 * e); A(tg, I.foreR, 0, -1.2 * e); },
    knock(tg, p) { const e = env(p); A(tg, I.armL, 2, -1.5 * e); A(tg, I.armR, 2, 1.5 * e); A(tg, I.chest, 0, -0.2 * e); },
    heal(tg, p, t) { const e = env(p); const pulse = 0.08 * Math.sin(t * 12) * e; A(tg, I.armL, 0, -1.1 * e); A(tg, I.armR, 0, -1.1 * e); A(tg, I.foreL, 0, -0.8 * e + pulse); A(tg, I.foreR, 0, -0.8 * e + pulse); },
    spin(tg, p, t) { const e = env(p); A(tg, I.chest, 1, p * 6.283); A(tg, I.armL, 2, -1.2 * e); A(tg, I.armR, 2, 1.2 * e); A(tg, I.head, 2, 0.1 * Math.sin(t * 20) * e); },
    mine(tg, p) { const e = env(p); A(tg, I.armR, 0, -0.5 * e); A(tg, I.foreR, 0, -0.8 * e); A(tg, I.chest, 0, 0.2 * e); },
    fun(tg, p, t) {
      const e = env(p);
      tg[HIPY] += 0.12 * Math.abs(Math.sin(p * PI * 3)) * e;
      A(tg, I.armL, 2, -0.5 * e * Math.sin(t * 14)); A(tg, I.armR, 2, 0.5 * e * Math.sin(t * 14));
      A(tg, I.head, 1, 0.3 * Math.sin(t * 10) * e);
    }
  };

  /* Zuordnung Angriffsart -> Bewegungsgruppe */
  const ATK = { spread: 'shoot', burst: 'shoot', pierce: 'shoot', bounce: 'shoot', sniper: 'shoot', split: 'shoot',
    melee: 'punch', lob: 'throw', wave: 'wave', dash: 'slash' };
  const SUP = { blast: 'big', barrage: 'barrage', leap: 'leap', rain: 'throw', healwave: 'wave', freezezone: 'throw',
    hook: 'hook', turret: 'turret', cloak: 'cloak', strike: 'bolt' };
  const GAD = { dash: 'dash', reload: 'reload', shield: 'shield', knock: 'knock', healzone: 'heal', iceblock: 'shield',
    spin: 'spin', speedboost: 'dash', overclock: 'reload', mine: 'mine' };

  const EMPTY = {};

  function damp(a, b, lambda, dt) { return a + (b - a) * (1 - Math.exp(-lambda * dt)); }

  /* ---------- Instanz ---------- */
  class Figure {
    constructor(brawlerId, skinId, opts) {
      const lod = opts.lod === 'menu' ? 'menu' : 'match';
      const t = template(brawlerId, skinId, lod);
      const s = t.scale;
      this.brawlerId = brawlerId;
      this.skinId = skinId;
      this.height = t.height;
      this.scale = s;
      this.def = KA.BRAWLERS[brawlerId] || {};
      this.object3D = new THREE.Group();
      this.lift = new THREE.Group();
      this.squash = new THREE.Group();
      this.object3D.add(this.lift);
      this.lift.add(this.squash);

      const rig = makeBones(s);
      this.bones = rig.bones;
      this.restHip = rig.rest[0][1];
      this.mats = t.main.keys.map(k => instMat(k, t.palette));
      this.mesh = new THREE.SkinnedMesh(t.main.geometry, this.mats);
      this.mesh.frustumCulled = false;
      this.mesh.add(this.bones[0]);
      this.squash.add(this.mesh);
      this.mesh.updateMatrixWorld(true);
      this.skel = new THREE.Skeleton(this.bones);
      this.mesh.bind(this.skel);

      this.outlineMat = null; this.outline = null;
      if (opts.outline !== false) {
        this.outlineMat = P.makeOutlineMaterial(OUTLINE_COLOR);
        this.outline = new THREE.SkinnedMesh(t.main.geometry, this.outlineMat);
        this.outline.frustumCulled = false;
        this.outline.bind(this.skel, this.mesh.bindMatrix);
        this.squash.add(this.outline);
      }

      // Gesicht: Atlas-Textur ist gemeinsam; jede Figur hat nur eine eigene Kopie des kleinen Quads (UVs je Ausdruck)
      this.faceMat = null; this.face = null; this.faceGeo = null; this.faceUV0 = null; this.expr = '';
      const atlas = P.faceAtlas(brawlerId);
      if (atlas && t.face) {
        this.faceGeo = t.face.geometry.clone();
        this.faceUV0 = Float32Array.from(this.faceGeo.attributes.uv.array);
        this.faceMat = new THREE.MeshBasicMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide });
        this.face = new THREE.SkinnedMesh(this.faceGeo, this.faceMat);
        this.face.frustumCulled = false;
        this.face.bind(this.skel, this.mesh.bindMatrix);
        this.squash.add(this.face);
        this.expr = '';
        this.setExpr('open');
      }

      // Zustand der Animation
      const n = NB * 3 + 1;
      this.cur = new Float32Array(n);
      this.tgt = new Float32Array(n);
      this.time = 0; this.phase = 0; this.walk = 0; this.aim = 0; this.carry = 0; this.stunAmt = 0;
      this.yaw = 0; this.yawInit = false;
      this.anim = null; this.animT = 0; this.animDur = 0; this.animKind = null; this.atkCount = 0;
      this.persist = null;           // 'win' | 'lose'
      this.expName = null; this.expT = 0; this.hurtT = 0;
      this.blinkT = 2 + Math.random() * 2; this.blinkLeft = 0;
      this.spawnT = 1.0; this.squashHit = 0;
      this.fall = 0; this.deadPlay = false;
      this.flashCol = new THREE.Color(); this.flashT = 0; this.flashDur = 0.12;
      this.opacity = 1;
      this.disposed = false;
      this.object3D.userData.figure = this;
    }

    setExpr(name) {
      if (!this.faceUV0 || this.expr === name) return;
      this.expr = name;
      const c = P.FACE[name] || P.FACE.open;
      const uv = this.faceGeo.attributes.uv.array, b = this.faceUV0;
      const ox = c[0] * 0.25, oy = 1 - (c[1] + 1) * 0.5;
      for (let i = 0; i < b.length; i += 2) { uv[i] = ox + b[i] * 0.25; uv[i + 1] = oy + b[i + 1] * 0.5; }
      this.faceGeo.attributes.uv.needsUpdate = true;
    }

    /* Ereignisse abspielen */
    play(name) {
      const d = this.def;
      switch (name) {
        case 'attack': this.oneShot(ATK[(d.attack || {}).kind] || 'shoot', 0.34); this.atkCount++; break;
        case 'super': this.oneShot(SUP[(d.super || {}).kind] || 'big', 0.62); this.expIn('shout', 0.55); break;
        case 'gadget': this.oneShot(GAD[(d.gadget || {}).kind] || 'reload', 0.5); break;
        case 'hit': this.hurtT = 0.3; this.squashHit = 1; this.expIn('hurt', 0.3); break;
        case 'spawn': this.spawnT = 0; this.deadPlay = false; break;   // Respawn: wieder aufstehen
        case 'win': this.persist = 'win'; this.expIn('happy', 999); break;
        case 'lose': this.persist = 'lose'; this.expIn('sad', 999); break;
        case 'death': this.deadPlay = true; break;
        case 'idleFun': this.oneShot('fun', 1.2); this.expIn('wink', 1.0); break;
        default: break;
      }
    }

    oneShot(group, dur) {
      this.anim = group; this.animT = 0; this.animDur = dur;
    }

    expIn(name, t) { this.expName = name; this.expT = t; }

    /* Aktualisiert Pose, Ausdruck und Drehung. st = Zustand der Einheit (siehe Kopfzeile) */
    update(dt, st) {
      if (this.disposed) return;
      st = st || EMPTY;
      dt = Math.min(0.1, Math.max(0, dt || 0));
      this.time += dt;
      const t = this.time;
      const dead = !!(st.dead || this.deadPlay);
      const sp = dead ? 0 : (st.speed != null ? st.speed : (st.moving ? 2.2 : 0));

      // Drehung: Zielen hat Vorrang vor Laufrichtung
      const ang = (st.aiming && st.aimAngle != null) ? st.aimAngle : (st.facing || 0);
      const want = PI / 2 - ang;
      if (!this.yawInit) { this.yaw = want; this.yawInit = true; }
      this.yaw = U.dampAngle(this.yaw, want, 18, dt);
      this.object3D.rotation.y = this.yaw;

      // Gangphase und Gewichte
      this.phase += dt * sp * 3.0;
      this.walk = damp(this.walk, Math.min(1, sp / 2.0), 10, dt);
      this.aim = damp(this.aim, st.aiming ? 1 : 0, 14, dt);
      this.carry = damp(this.carry, st.carrying ? 1 : 0, 10, dt);
      this.stunAmt = damp(this.stunAmt, st.stunned ? 1 : 0, 12, dt);
      const walk = this.walk, aim = this.aim, carry = this.carry, stun = this.stunAmt;
      const ph = this.phase;

      const tg = this.tgt;
      tg.fill(0);

      // Ruhe: Atmen, leichtes Wiegen
      const br = Math.sin(t * 2.4);
      A(tg, I.chest, 0, 0.035 * br * (1 - walk));
      A(tg, I.head, 0, -0.02 * br);
      A(tg, I.head, 1, 0.05 * Math.sin(t * 0.9));
      A(tg, I.armL, 2, -0.12 + 0.02 * br);
      A(tg, I.armR, 2, 0.12 - 0.02 * br);
      A(tg, I.aux, 0, 0.05 * Math.sin(t * 2.0) + 0.08 * walk);
      A(tg, I.aux2, 2, 0.05 * Math.sin(t * 6));                 // Haare, Flammen und Huete wippen leicht
      A(tg, I.aux2, 0, 0.03 * Math.sin(t * 4.3 + 1));

      // Laufen
      const sn = Math.sin(ph), cs = Math.cos(ph);
      A(tg, I.legL, 0, sn * 0.75 * walk);
      A(tg, I.legR, 0, -sn * 0.75 * walk);
      A(tg, I.shinL, 0, Math.max(0, sn) * 0.9 * walk);
      A(tg, I.shinR, 0, Math.max(0, -sn) * 0.9 * walk);
      A(tg, I.armL, 0, -sn * 0.55 * walk * (1 - aim));
      A(tg, I.armR, 0, sn * 0.55 * walk * (1 - aim));
      A(tg, I.chest, 0, 0.08 * walk);
      tg[HIPY] += Math.abs(cs) * 0.03 * walk;

      // Zielen: beide Arme nach vorn, rechte Hand fuehrt
      A(tg, I.armR, 0, -1.35 * aim);
      A(tg, I.armL, 0, -1.15 * aim);
      A(tg, I.foreR, 0, -0.2 * aim);
      A(tg, I.armR, 2, -0.1 * aim);

      // Tragen (Ball): Arme vor den Koerper
      A(tg, I.armL, 0, -1.1 * carry); A(tg, I.armR, 0, -1.1 * carry);
      A(tg, I.foreL, 0, -0.9 * carry); A(tg, I.foreR, 0, -0.9 * carry);

      // Betaeubung: Kopf wackelt
      A(tg, I.head, 2, 0.14 * Math.sin(t * 18) * stun);
      A(tg, I.head, 1, 0.3 * Math.sin(t * 7) * stun);

      // Luft: Beine anziehen
      const air = Math.min(1, Math.max(0, (st.z || 0) * 2.5));
      if (air > 0) {
        A(tg, I.legL, 0, -0.6 * air); A(tg, I.legR, 0, -0.6 * air);
        A(tg, I.shinL, 0, 1.0 * air); A(tg, I.shinR, 0, 1.0 * air);
        A(tg, I.armL, 0, -0.9 * air); A(tg, I.armR, 0, -0.9 * air);
      }

      // Dauerhafte Posen
      if (this.persist === 'win') {
        tg[HIPY] += Math.abs(Math.sin(t * 6)) * 0.22;
        A(tg, I.armL, 0, -2.6 + 0.2 * Math.sin(t * 10));
        A(tg, I.armR, 0, -2.6 + 0.2 * Math.cos(t * 10));
        A(tg, I.head, 0, -0.1);
      } else if (this.persist === 'lose') {
        A(tg, I.chest, 0, 0.35); A(tg, I.head, 0, 0.5);
        A(tg, I.armL, 0, 0.4); A(tg, I.armR, 0, 0.4);
        A(tg, I.shinL, 0, 0.2); A(tg, I.shinR, 0, 0.2);
      }

      // Einmalige Bewegung
      if (this.anim) {
        this.animT += dt;
        const p = this.animT / this.animDur;
        if (p >= 1) {
          this.anim = null;
        } else {
          const fn = G[this.anim];
          if (fn) fn(tg, p, this.animT, this.atkCount);
        }
      }

      // Treffer-Zucken und Aufploppen
      const hz = this.hurtT > 0 ? this.hurtT / 0.3 : 0;
      if (hz > 0) { A(tg, I.chest, 0, -0.3 * hz); A(tg, I.head, 0, 0.3 * hz); }
      if (this.hurtT > 0) this.hurtT = Math.max(0, this.hurtT - dt);
      this.squashHit = Math.max(0, this.squashHit - dt * 4);

      // Tod: fallen nach hinten, Arme locker
      this.fall = damp(this.fall, dead ? 1 : 0, dead ? 8 : 10, dt);
      if (this.fall > 0.001) {
        A(tg, I.armL, 2, -0.4 * this.fall); A(tg, I.armR, 2, 0.4 * this.fall);
        A(tg, I.legL, 0, 0.2 * this.fall); A(tg, I.legR, 0, 0.2 * this.fall);
      }

      // Gegenseitig mischen und anwenden (sanft)
      const k = 1 - Math.exp(-dt * 16);
      const cur = this.cur;
      for (let i = 0; i < NB * 3 + 1; i++) cur[i] += (tg[i] - cur[i]) * k;
      for (let i = 0; i < NB; i++) this.bones[i].rotation.set(cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]);
      this.bones[0].position.set(0, this.restHip + cur[HIPY], 0);

      // Hebung, Sturz, Aufploppen (easeOutBack: 0 -> 1 mit kleinem Ueberschwingen)
      this.lift.position.y = st.z || 0;
      this.lift.rotation.x = -this.fall * PI / 2;
      if (this.spawnT < 1) this.spawnT = Math.min(1, this.spawnT + dt / 0.5);
      const q = this.spawnT - 1;
      const pop = Math.max(0.001, 1 + 2.70158 * q * q * q + 1.70158 * q * q);
      const breath = 1 + 0.012 * br * (1 - walk);
      const hit = this.squashHit;
      const stretch = 1 + 0.02 * walk * Math.abs(cs);
      this.squash.scale.set(pop * (1 + 0.1 * hit) * breath, pop * (1 - 0.12 * hit) * breath * stretch, pop * (1 + 0.1 * hit) * breath);

      // Gesicht
      if (this.expT > 0) { this.expT -= dt; if (this.expT <= 0) { this.expName = null; } }
      if (this.blinkLeft > 0) this.blinkLeft -= dt; else { this.blinkT -= dt; if (this.blinkT <= 0) { this.blinkLeft = 0.12; this.blinkT = 2.2 + Math.random() * 2.2; } }
      let ex = 'open';
      if (dead) ex = 'dizzy';
      else if (st.stunned || st.frozen) ex = 'dizzy';
      else if (this.hurtT > 0) ex = 'hurt';
      else if (this.expName) ex = this.expName;
      else if (this.blinkLeft > 0) ex = 'blink';
      this.setExpr(ex);

      // Blitz (Treffer, Einfrieren): Emissive-Mischung
      if (this.flashT > 0) {
        this.flashT = Math.max(0, this.flashT - dt);
        const f = this.flashT / this.flashDur * 0.9;
        for (const m of this.mats) m.emissive.copy(m.userData.base).lerp(this.flashCol, f);
      }
    }

    /* Blitz mit Farbe fuer dur Sekunden (z. B. Treffer weiss, Einfrieren hellblau) */
    flash(color, dur) {
      this.flashCol.set(color || '#ffffff');
      this.flashDur = dur || 0.12;
      this.flashT = this.flashDur;
    }

    setOpacity(o) {
      o = Math.max(0, Math.min(1, o));
      if (Math.abs(o - this.opacity) < 0.001) return;
      this.opacity = o;
      const list = this.mats.concat(this.faceMat ? [this.faceMat] : []);
      for (const m of list) { m.transparent = o < 1; m.opacity = o; m.depthWrite = o >= 1; }
      // Kontur nur bei voller Deckkraft: halbtransparent wuerde die dunkle Huelle den Koerper uebermalen (schwarze Silhouette)
      if (this.outline) this.outline.visible = o >= 0.99;
    }

    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      if (this.object3D.parent) this.object3D.parent.remove(this.object3D);
      for (const m of this.mats) m.dispose();
      if (this.outlineMat) this.outlineMat.dispose();
      if (this.faceMat) this.faceMat.dispose();
      if (this.faceGeo) this.faceGeo.dispose();
      // Skelett gibt die Bone-Textur frei, die der Renderer beim ersten Zeichnen angelegt hat
      if (this.skel) this.skel.dispose();
    }
  }

  /* Oeffentliche Schnittstelle */
  C.create = function (brawlerId, skinId, opts) {
    return new Figure(brawlerId, skinId || 'default', opts || {});
  };

  /* Vorwaermen (Geometrie bauen), z. B. beim Start */
  C.warm = function (brawlerId, skinId, lod) { template(brawlerId, skinId || 'default', lod || 'match'); };

  /* ---------- Schraubgeschuetz (Tuefti-Super) ---------- */
  C.createTurret = function (skinId) {
    const tkey = skinId || 'default';
    let t = TURRET_TPL[tkey];                 // Geometrie je Skin einmal bauen und teilen (kein Leck beim Entsorgen)
    if (!t) t = TURRET_TPL[tkey] = M.turret(tkey, 0.7);
    const root = new THREE.Group();
    const base = new THREE.Mesh(t.base.geometry, t.base.keys.map(k => instMat(k, t.palette)));
    const headG = new THREE.Group();
    const headMats = t.head.keys.map(k => instMat(k, t.palette));
    const head = new THREE.Mesh(t.head.geometry, headMats);
    headG.add(head);
    root.add(base); root.add(headG);
    let yaw = null, recoil = 0, disposed = false;
    return {
      object3D: root,
      height: t.height,
      update(dt, st) {
        if (disposed) return;
        st = st || EMPTY;
        dt = Math.min(0.1, Math.max(0, dt || 0));
        const want = PI / 2 - (st.facing || 0);
        if (yaw === null) yaw = want;
        yaw = U.dampAngle(yaw, want, 16, dt);
        headG.rotation.y = yaw;
        if (st.firing) recoil = 0.1;
        recoil = damp(recoil, 0, 12, dt);
        head.position.z = -recoil;
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        if (root.parent) root.parent.remove(root);
        base.material.forEach(m => m.dispose());
        headMats.forEach(m => m.dispose());
      }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
