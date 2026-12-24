/* Krawall Arena - 3D-Lobby hinter den Menues (Besitzer: H4).
 * KA.MenuScene.init()                         einmal nach dem Start (braucht KA.Gfx.renderer oder eigenen Fallback)
 * KA.MenuScene.show({brawlerId, skinId, view:'lobby'|'detail'})   zeigt die Szene
 * KA.MenuScene.set({brawlerId?, skinId?, view?})                 wechselt Figur, Skin oder Ansicht (weich)
 * KA.MenuScene.hide()                         stoppt Rendering und Animation (kein GPU-Aufwand)
 * KA.MenuScene.render(dt)                     vom Hauptschleifen-Frame aufgerufen, zeichnet nur wenn sichtbar
 * KA.MenuScene.rotate(dx)                     dreht die Figur um dx Radiant (Wischen)
 * KA.MenuScene.celebrate()                    Siegespose der Figur
 * 'detail' schiebt die Figur nach links, damit rechts Panels Platz haben. Figur bleibt immer im Bild. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const THREE = root.THREE;
  const MS = KA.MenuScene = {};
  const U = KA.util;
  const PI = Math.PI;

  let inited = false, visible = false;
  let scene = null, cam = null, R = null, ownR = null;
  let figure = null, figKey = '', fig = { brawlerId: 'vega', skinId: 'default' };
  let spin = 0, spinVel = 0, spinTarget = 0, view = 'lobby', shiftX = 0, shiftTarget = 0;
  let stage = null, bursts = null, parts = null, partPos = null, partSeed = null, rings = null;
  let camW = 0, camH = 0, camAspect = 0;
  let time = 0, gestureT = 4;
  const FOV = 30;
  const FOCUS = new THREE.Vector3(0, 1.0, 0);
  const DIST = 8.2;

  function renderer() {
    if (KA.Gfx && KA.Gfx.renderer) return KA.Gfx.renderer;
    if (!ownR && typeof document !== 'undefined') {
      ownR = new THREE.WebGLRenderer({ canvas: document.getElementById('gl') || document.createElement('canvas'), antialias: true });
      ownR.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    }
    return ownR;
  }

  /* Himmel-Verlauf als Hintergrundbild */
  function gradientTexture() {
    const cv = document.createElement('canvas');
    cv.width = 4; cv.height = 256;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#1b0f3d');
    gr.addColorStop(0.55, '#4a2a8a');
    gr.addColorStop(1, '#8a4ab8');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace || t.colorSpace;
    return t;
  }

  function init() {
    if (inited) return;
    inited = true;
    scene = new THREE.Scene();
    scene.background = gradientTexture();
    cam = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 200);

    scene.add(new THREE.HemisphereLight(0xefe6ff, 0x2a1b4d, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-3, 7, 6); scene.add(key);
    const rim = new THREE.DirectionalLight(0xff7ad9, 1.0); rim.position.set(5, 3, -5); scene.add(rim);
    const warm = new THREE.DirectionalLight(0xffd27a, 0.5); warm.position.set(4, 1, 4); scene.add(warm);

    stage = new THREE.Group();
    scene.add(stage);

    // Boden und Arena-Ringe
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshToonMaterial({ color: 0x3d2a6b, gradientMap: makeGrad() }));
    ground.rotation.x = -PI / 2; ground.position.y = -0.01; stage.add(ground);
    rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.RingGeometry(4.6 + i * 2.2, 4.85 + i * 2.2, 64), new THREE.MeshBasicMaterial({ color: i === 1 ? 0xff7ad9 : 0x7ef0ff, transparent: true, opacity: 0.22 - i * 0.05, side: THREE.DoubleSide }));
      r.rotation.x = -PI / 2; r.position.y = 0.005; stage.add(r); rings.push(r);
    }

    // Podest: Zylinder mit Akzentring
    const podium = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.35, 0.38, 48), new THREE.MeshToonMaterial({ color: 0x5b3fb8, gradientMap: makeGrad() }));
    podium.position.y = 0.19; stage.add(podium);
    const pRing = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.07, 10, 56), new THREE.MeshToonMaterial({ color: 0xffd21f, gradientMap: makeGrad(), emissive: 0x553300 }));
    pRing.rotation.x = PI / 2; pRing.position.y = 0.38; stage.add(pRing);
    const pTop = new THREE.Mesh(new THREE.CircleGeometry(1.95, 48), new THREE.MeshToonMaterial({ color: 0x7c5ad6, gradientMap: makeGrad() }));
    pTop.rotation.x = -PI / 2; pTop.position.y = 0.385; stage.add(pTop);

    // Sonnenstrahlen: ein Dreiecksfaecher mit Farbwechsel (eine Zeichnung)
    const N = 16, pos = [], col = [];
    const c1 = new THREE.Color(0xff7ad9), c2 = new THREE.Color(0x7ef0ff), cc = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const a0 = i / N * PI * 2, a1 = (i + 0.5) / N * PI * 2;
      const rr = 24;
      pos.push(0, 0, 0, Math.cos(a0) * rr, 0, Math.sin(a0) * rr, Math.cos(a1) * rr, 0, Math.sin(a1) * rr);
      cc.copy(i % 2 ? c1 : c2);
      for (let k = 0; k < 3; k++) col.push(cc.r, cc.g, cc.b);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    bursts = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide }));
    bursts.position.set(0, -0.02, 0);
    scene.add(bursts);

    // Schwebende Partikel
    const PN = 70;
    partPos = new Float32Array(PN * 3); partSeed = new Float32Array(PN * 3);
    for (let i = 0; i < PN; i++) {
      const a = Math.random() * PI * 2, r = 1.2 + Math.random() * 4.5;
      partSeed[i * 3] = a; partSeed[i * 3 + 1] = r; partSeed[i * 3 + 2] = Math.random() * 6.28;
      partPos[i * 3] = Math.cos(a) * r; partPos[i * 3 + 1] = 0.5 + Math.random() * 3; partPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(partPos, 3));
    parts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.11, transparent: true, opacity: 0.75, depthWrite: false }));
    scene.add(parts);

    stage.visible = false;
    if (KA.viewport && KA.viewport.onResize) KA.viewport.onResize(() => { camAspect = 0; });
    spawnFigure(fig.brawlerId, fig.skinId);
  }

  let gradMap = null;
  function makeGrad() {
    if (gradMap) return gradMap;
    gradMap = new THREE.DataTexture(new Uint8Array([96, 190, 255]), 3, 1, THREE.RedFormat);
    gradMap.minFilter = THREE.NearestFilter; gradMap.magFilter = THREE.NearestFilter; gradMap.needsUpdate = true;
    return gradMap;
  }

  /* Figur neu aufbauen (Skin oder Kaempfer wechseln) */
  function spawnFigure(brawlerId, skinId) {
    if (figure) { scene.remove(figure.object3D); figure.dispose(); }
    figure = KA.Characters.create(brawlerId, skinId, { lod: 'menu', outline: true });
    figure.object3D.position.set(0, 0.38, 0);
    scene.add(figure.object3D);
    figure.play('spawn');
    figKey = brawlerId + '|' + skinId;
    fig.brawlerId = brawlerId; fig.skinId = skinId;
  }

  /* Kamera so, dass Figur mit Podest ganz im Bild bleibt, unabhaengig vom Seitenverhaeltnis.
   * Liefert die halbe Bildbreite in der Fokusebene (z = 0). */
  function frame(aspect) {
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    const t = Math.tan(FOV * PI / 360);
    // Sichtbereich in der Fokusebene: Hoehe 2.9, Breite 3.6 (inkl. Detailversatz)
    const dH = 2.9 / (2 * t), dW = 3.6 / (2 * t * aspect);
    const d = Math.max(DIST, dH, dW);
    cam.position.set(0, FOCUS.y + 0.9, d);
    cam.lookAt(0, FOCUS.y - 0.05, 0);
    return t * d * aspect;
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
    visible = true;
    stage.visible = true;
    camAspect = 0;
  };

  MS.set = function (p) {
    init();
    p = p || {};
    if (p.view && p.view !== view) { view = p.view; }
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

    // Drehung mit Schwung, sanftes Rueckfedern zur Ausgangsposition
    spinVel *= Math.exp(-dt * 4);
    spinTarget += spinVel * dt;
    spinTarget = U.damp(spinTarget, 0, 0.35, dt);
    spin = U.damp(spin, spinTarget + Math.sin(time * 0.6) * 0.12, 8, dt);
    shiftX = U.damp(shiftX, shiftTarget, 6, dt);

    // Zufaellige kleine Gesten (Huepfer, Zwinkern, Tanz) in Ruhephasen
    gestureT -= dt;
    if (gestureT <= 0 && !figure.anim) { figure.play('idleFun'); gestureT = 6 + Math.random() * 8; }
    figure.update(dt, { facing: PI / 2 - spin, moving: false });
    figure.object3D.position.x = shiftX * 1.2;
    bursts.rotation.y = time * 0.05;
    for (let i = 0; i < rings.length; i++) rings[i].rotation.z = time * 0.1 * (i % 2 ? -1 : 1);
    // Partikel schweben
    const n = partPos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = partSeed[i * 3] + time * 0.15 * (i % 2 ? 1 : -1) * 0.5;
      const rr = partSeed[i * 3 + 1];
      partPos[i * 3] = Math.cos(a) * rr;
      partPos[i * 3 + 2] = Math.sin(a) * rr;
      partPos[i * 3 + 1] = 0.6 + ((partSeed[i * 3 + 2] + time * 0.35 + i * 0.07) % 3.2);
    }
    parts.geometry.attributes.position.needsUpdate = true;

    // Kamera: Seitenverhaeltnis; Detailansicht verschiebt die Figur nach links, die Kamera gleicht etwas aus
    const halfW = frame(fitAspect());
    const camX = -shiftX * halfW * 0.22;
    cam.position.x = camX;
    cam.lookAt(camX, FOCUS.y - 0.05, 0);
    shiftTarget = view === 'detail' ? -0.85 : 0;

    r.render(scene, cam);
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
