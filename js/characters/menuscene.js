/* Krawall Arena - 3D-Lobby hinter den Menues (Besitzer: H4).
 * KA.MenuScene.init()                    einmal nach dem Start (KA.Gfx.renderer, sonst eigener Fallback)
 * KA.MenuScene.show({brawlerId, skinId, view:'lobby'|'detail'})   zeigt die Szene
 * KA.MenuScene.set({brawlerId?, skinId?, view?})                 wechselt Figur, Skin oder Ansicht (weich)
 * KA.MenuScene.hide()                    stoppt Rendering und Animation (kein GPU-Aufwand)
 * KA.MenuScene.render(dt)                vom Hauptschleifen-Frame aufgerufen, zeichnet nur wenn sichtbar
 * KA.MenuScene.rotate(dx)                dreht die Figur um dx Radiant (Wischen)
 * KA.MenuScene.celebrate()               Siegespose der Figur
 * Layout: Figur ca. 70 Prozent der Bildhoehe, unten bleibt Platz fuer Knoepfe. 'detail' schiebt Podest und Figur nach links. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const THREE = root.THREE;
  const MS = KA.MenuScene = {};
  const U = KA.util;
  const PI = Math.PI;
  const FOV = 30, TANH = Math.tan(FOV * PI / 360), DIST = 5.0;
  const FOCUS_Y = 1.1, PODIUM_H = 0.3;

  let inited = false, visible = false;
  let scene = null, cam = null, ownR = null;
  let figure = null, figKey = '';
  const fig = { brawlerId: 'vega', skinId: 'default' };
  let spin = 0, spinVel = 0, spinTarget = 0, view = 'lobby', shiftX = 0, shiftTarget = 0;
  let stage = null, bursts = null, parts = null, partPos = null, partSeed = null, rings = [], banners = [], beams = [], crowd = null;
  let time = 0, gestureT = 4;
  let gradMap = null, circleTex = null;

  function renderer() {
    if (KA.Gfx && KA.Gfx.renderer) return KA.Gfx.renderer;
    if (!ownR && typeof document !== 'undefined') {
      ownR = new THREE.WebGLRenderer({ canvas: document.getElementById('gl') || document.createElement('canvas'), antialias: true });
      ownR.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    }
    return ownR;
  }

  function toonGrad() {
    if (gradMap) return gradMap;
    gradMap = new THREE.DataTexture(new Uint8Array([96, 190, 255]), 3, 1, THREE.RedFormat);
    gradMap.minFilter = THREE.NearestFilter; gradMap.magFilter = THREE.NearestFilter; gradMap.needsUpdate = true;
    return gradMap;
  }
  function toonMat(color, extra) { return new THREE.MeshToonMaterial(Object.assign({ color: color, gradientMap: toonGrad() }, extra || {})); }

  /* Himmel: dunkles Violett oben, warmer Horizont */
  function skyTexture() {
    const cv = document.createElement('canvas');
    cv.width = 4; cv.height = 256;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#0d0624');
    gr.addColorStop(0.45, '#3a1a63');
    gr.addColorStop(0.62, '#8a3a7a');
    gr.addColorStop(0.7, '#ff8a5c');
    gr.addColorStop(1, '#2a1140');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace || t.colorSpace;
    return t;
  }
  /* Weicher runder Partikel-Sprite */
  function softCircle() {
    if (circleTex) return circleTex;
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    circleTex = new THREE.CanvasTexture(cv);
    return circleTex;
  }

  function init() {
    if (inited) return;
    inited = true;
    scene = new THREE.Scene();
    scene.background = skyTexture();
    cam = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 200);

    scene.add(new THREE.HemisphereLight(0xfff0e0, 0x2a1b4d, 1.0));
    const key = new THREE.DirectionalLight(0xffd9a0, 2.4); key.position.set(-3, 6, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(0xff5ad0, 1.4); rim.position.set(4, 3, -4); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0x5ff0ff, 0.8); rim2.position.set(-4, 2, -3); scene.add(rim2);

    stage = new THREE.Group();
    scene.add(stage);

    // Arena-Boden mit Ringen
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 56), toonMat(0x2e1d52));
    floor.rotation.x = -PI / 2; floor.position.y = -0.01; scene.add(floor);
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.RingGeometry(2.1 + i * 1.6, 2.22 + i * 1.6, 72),
        new THREE.MeshBasicMaterial({ color: i === 1 ? 0xff5ad0 : 0x5ff0ff, transparent: true, opacity: 0.28 - i * 0.06, side: THREE.DoubleSide, depthWrite: false }));
      r.rotation.x = -PI / 2; r.position.y = 0.004; scene.add(r); rings.push(r);
    }

    // Arena-Raenge: drei Stufen im Hintergrund (offene Zylinder), darauf Zuschauer als Instanzen
    const tierCols = [0x3b2466, 0x2d1a52, 0x241542];
    for (let i = 0; i < 3; i++) {
      const tier = new THREE.Mesh(new THREE.CylinderGeometry(10 + i * 1.8, 10.8 + i * 1.8, 1.4, 56, 1, true), toonMat(tierCols[i], { side: THREE.DoubleSide }));
      tier.position.set(0, 0.7 + i * 1.3, -16); scene.add(tier);
    }
    const cg = new THREE.SphereGeometry(0.2, 6, 5);
    const cm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const N = 240;
    crowd = new THREE.InstancedMesh(cg, cm, N);
    const cc = new THREE.Color(), pal = [0xff5ad0, 0x5ff0ff, 0xffd21f, 0xa67cff, 0xff8a5c, 0xffffff];
    for (let i = 0; i < N; i++) {
      const tier = i % 3, a = Math.random() * PI * 2;
      const rr = 10.4 + tier * 1.8 - 0.2;
      const x = Math.cos(a) * rr, z = -16 + Math.sin(a) * rr, y = 1.5 + tier * 1.3 + Math.random() * 0.3;
      const m = new THREE.Matrix4().makeTranslation(x, y, z);
      crowd.setMatrixAt(i, m);
      cc.set(pal[i % pal.length]).multiplyScalar(0.35 + Math.random() * 0.25);
      crowd.setColorAt(i, cc);
    }
    crowd.instanceColor.needsUpdate = true;
    scene.add(crowd);

    // Banner an der Vorderkante der Raenge
    const bcol = [0xff5ad0, 0x5ff0ff, 0xffd21f, 0xa67cff];
    [-6.6, -3.4, 3.4, 6.6].forEach((x, i) => {
      const bg = new THREE.Group();
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.6), new THREE.MeshBasicMaterial({ color: bcol[i], side: THREE.DoubleSide }));
      cloth.position.y = 0;
      const star = new THREE.Mesh(new THREE.ShapeGeometry(P_star(5, 0.36, 0.16)), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
      star.position.set(0, 0.3, 0.01);
      bg.add(cloth); bg.add(star);
      bg.position.set(x, 1.9, -6.2);
      scene.add(bg); banners.push(bg);
    });

    // Scheinwerferkegel von oben
    [[-5.5, 7.5, -4, -0.22], [5.5, 7.5, -4, 0.22]].forEach(s => {
      const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 2.6, 9, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      bm.position.set(s[0], s[1] - 4.5, s[2]);
      bm.rotation.z = s[3];
      scene.add(bm); beams.push(bm);
    });

    // Sockel: kleines Podest mit goldenem Ring und Leuchtring darunter
    const base = new THREE.Group();
    const podium = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, PODIUM_H, 40), toonMat(0x6442c4));
    podium.position.y = PODIUM_H / 2; base.add(podium);
    const pTop = new THREE.Mesh(new THREE.CircleGeometry(1.12, 40), toonMat(0x8a6cf0));
    pTop.rotation.x = -PI / 2; pTop.position.y = PODIUM_H + 0.005; base.add(pTop);
    const pRing = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.05, 10, 48), toonMat(0xffd21f, { emissive: 0x553300 }));
    pRing.rotation.x = PI / 2; pRing.position.y = PODIUM_H; base.add(pRing);
    stage.add(base);
    stage.userData.base = base;

    // Schwebende weiche Partikel
    const PN = 60;
    partPos = new Float32Array(PN * 3); partSeed = new Float32Array(PN * 3);
    for (let i = 0; i < PN; i++) {
      const a = Math.random() * PI * 2, r = 1.4 + Math.random() * 4.2;
      partSeed[i * 3] = a; partSeed[i * 3 + 1] = r; partSeed[i * 3 + 2] = Math.random() * 6.28;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(partPos, 3));
    parts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffe8ff, size: 0.2, map: softCircle(), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    scene.add(parts);

    // Sonnenstrahlen hinter der Figur (eine Zeichnung, langsam drehend)
    const N2 = 14, pos = [], col = [];
    const c1 = new THREE.Color(0xff5ad0), c2 = new THREE.Color(0x5ff0ff), cc2 = new THREE.Color();
    for (let i = 0; i < N2; i++) {
      const a0 = i / N2 * PI * 2, a1 = (i + 0.5) / N2 * PI * 2, rr = 16;
      pos.push(0, 0, 0, Math.cos(a0) * rr, 0, Math.sin(a0) * rr, Math.cos(a1) * rr, 0, Math.sin(a1) * rr);
      cc2.copy(i % 2 ? c1 : c2);
      for (let k = 0; k < 3; k++) col.push(cc2.r, cc2.g, cc2.b);
    }
    const bg2 = new THREE.BufferGeometry();
    bg2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg2.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    bursts = new THREE.Mesh(bg2, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
    bursts.position.set(0, 0.2, -9);
    bursts.rotation.x = -0.2;
    scene.add(bursts);

    spawnFigure(fig.brawlerId, fig.skinId);
  }

  /* Stern-Umriss fuer die Banner */
  function P_star(n, ro, ri) {
    const s = new THREE.Shape();
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? ri : ro, a = PI / 2 + i * PI / n;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    return s;
  }

  function spawnFigure(brawlerId, skinId) {
    if (figure) { stage.remove(figure.object3D); figure.dispose(); }
    figure = KA.Characters.create(brawlerId, skinId, { lod: 'menu', outline: true });
    figure.object3D.position.set(0, PODIUM_H, 0);
    stage.add(figure.object3D);
    figure.play('spawn');
    figKey = brawlerId + '|' + skinId;
    fig.brawlerId = brawlerId; fig.skinId = skinId;
  }

  /* Kamera: Figur ca. 70 Prozent der Bildhoehe, Breite fuer Detailansicht. Liefert halbe Bildbreite in der Fokusebene. */
  function frame(aspect) {
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    const dW = 3.2 / (2 * TANH * aspect);
    const d = Math.max(DIST, dW);
    cam.position.set(0, FOCUS_Y + 0.3, d);
    cam.lookAt(0, FOCUS_Y, 0);
    return TANH * d * aspect;
  }

  function fitAspect() {
    const w = (KA.viewport && KA.viewport.w) || root.innerWidth || 16;
    const h = (KA.viewport && KA.viewport.h) || root.innerHeight || 9;
    return Math.max(0.5, w / h);
  }

  MS.init = function () { init(); };

  MS.show = function (p) {
    init();
    p = p || {};
    if (p.view) view = p.view;
    if (p.brawlerId && p.skinId) {
      if (p.brawlerId + '|' + p.skinId !== figKey) spawnFigure(p.brawlerId, p.skinId);
    } else if (p.brawlerId) {
      spawnFigure(p.brawlerId, 'default');
    }
    if (figure.persist) figure.persist = null;
    figure.play('spawn');
    spin = 0; spinVel = 0; spinTarget = 0;
    shiftX = view === 'detail' ? -1 : 0; shiftTarget = shiftX;
    gestureT = 4;
    visible = true;
    stage.visible = true;
  };

  MS.set = function (p) {
    init();
    p = p || {};
    if (p.view && p.view !== view) view = p.view;
    if ((p.brawlerId && p.brawlerId !== fig.brawlerId) || (p.skinId && p.skinId !== fig.skinId)) {
      spawnFigure(p.brawlerId || fig.brawlerId, p.skinId || fig.skinId);
      figure.play('spawn');
    }
  };

  MS.hide = function () {
    visible = false;
    if (stage) stage.visible = false;
  };

  MS.rotate = function (dx) {
    spinVel += (dx || 0) * 8;
    spinTarget += dx || 0;
  };

  MS.celebrate = function () {
    if (figure) { figure.play('win'); figure.play('idleFun'); }
  };

  MS.render = function (dt) {
    if (!visible || !inited) return;
    const r = renderer();
    if (!r) return;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    time += dt;

    // Drehung mit Schwung, sanftes Rueckfedern; leichtes Wiegen
    spinVel *= Math.exp(-dt * 4);
    spinTarget += spinVel * dt;
    spinTarget = U.damp(spinTarget, 0, 0.35, dt);
    spin = U.damp(spin, spinTarget + Math.sin(time * 0.6) * 0.12, 8, dt);

    // Zufaellige kleine Gesten in Ruhephasen
    gestureT -= dt;
    if (gestureT <= 0 && !figure.anim) { figure.play('idleFun'); gestureT = 6 + Math.random() * 8; }
    figure.update(dt, { facing: PI / 2 - spin, moving: false });

    const aspect = fitAspect();
    const halfW = frame(aspect);
    shiftX = U.damp(shiftX, shiftTarget, 6, dt);
    shiftTarget = view === 'detail' ? -1 : 0;
    stage.userData.base.position.x = shiftX * halfW * 0.42;
    figure.object3D.position.x = shiftX * halfW * 0.42;

    bursts.rotation.y = time * 0.05;
    for (let i = 0; i < rings.length; i++) rings[i].rotation.z = time * 0.1 * (i % 2 ? -1 : 1);
    for (let i = 0; i < banners.length; i++) banners[i].rotation.z = Math.sin(time * 1.3 + i) * 0.03;
    for (let i = 0; i < beams.length; i++) beams[i].material.opacity = 0.08 + 0.03 * Math.sin(time * 0.9 + i * 2);

    // Partikel steigen langsam auf und kreisen
    const n = partPos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = partSeed[i * 3] + time * 0.12 * (i % 2 ? 1 : -1);
      const rr = partSeed[i * 3 + 1];
      partPos[i * 3] = Math.cos(a) * rr;
      partPos[i * 3 + 2] = Math.sin(a) * rr;
      partPos[i * 3 + 1] = 0.4 + ((partSeed[i * 3 + 2] + time * 0.3 + i * 0.07) % 3.4);
    }
    parts.geometry.attributes.position.needsUpdate = true;

    r.render(scene, cam);
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
