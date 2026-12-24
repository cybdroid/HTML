/* Krawall Arena - 3D-Lobby hinter den Menues (Besitzer: H4).
 * KA.MenuScene.init()                    einmal nach dem Start (KA.Gfx.renderer, sonst eigener Fallback)
 * KA.MenuScene.show({brawlerId, skinId, view:'lobby'|'detail'})   zeigt die Szene
 * KA.MenuScene.set({brawlerId?, skinId?, view?})                 wechselt Figur, Skin oder Ansicht (weich)
 * KA.MenuScene.hide()                    stoppt Rendering und Animation (kein GPU-Aufwand)
 * KA.MenuScene.render(dt)                vom Hauptschleifen-Frame aufgerufen, zeichnet nur wenn sichtbar
 * KA.MenuScene.rotate(dx)                dreht die Figur um dx Radiant (Wischen)
 * KA.MenuScene.celebrate()               Siegespose der Figur
 * Kulisse: EIN gemaltes Canvas-Bild (2048 x 1024) auf einer Ebene weit hinten. Figur ca. 70 Prozent der Bildhoehe,
 * unten Platz fuer Knoepfe. 'detail' schiebt Podest und Figur nach links. */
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
  let stage = null, parts = null, partPos = null, partSeed = null, backdrop = null, bgTex = null;
  let time = 0, gestureT = 4;
  let gradMap = null, circleTex = null, softG = null;

  function renderer() {
    if (KA.Gfx && KA.Gfx.renderer) return KA.Gfx.renderer;
    if (!ownR && typeof document !== 'undefined') {
      ownR = new THREE.WebGLRenderer({ canvas: document.getElementById('gl') || document.createElement('canvas'), antialias: true });
      ownR.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    }
    return ownR;
  }

  /* Weicher Licht-Schatten-Verlauf fuer die Podest-Materialien */
  function softGradient() {
    if (softG) return softG;
    const d = new Uint8Array(16);
    for (let i = 0; i < 16; i++) { const t = i / 15, sm = t * t * (3 - 2 * t); d[i] = Math.round(255 * (0.4 + 0.6 * sm)); }
    softG = new THREE.DataTexture(d, 16, 1, THREE.RedFormat);
    softG.minFilter = THREE.LinearFilter; softG.magFilter = THREE.LinearFilter; softG.needsUpdate = true;
    return softG;
  }
  function toonMat(color, extra) {
    return new THREE.MeshToonMaterial(Object.assign({ color: color, gradientMap: softGradient(), emissive: new THREE.Color('#2a1530'), emissiveIntensity: 0.5 }, extra || {}));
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

  /* Die gemalte Kulisse: Verlauf, Lichter, Stadion mit Zuschauerpunkten, Wimpelketten, Lichtstrahlen, Vignette */
  function paintBackdrop() {
    const W = 2048, H = 1024;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    // Himmel: Violett oben, Magenta in der Mitte, warmes Orange am Horizont
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1a0a3a');
    sky.addColorStop(0.3, '#4a1a7a');
    sky.addColorStop(0.5, '#a0307e');
    sky.addColorStop(0.64, '#ff7a4d');
    sky.addColorStop(0.7, '#ffb36b');
    sky.addColorStop(1, '#2a1040');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // Lichtstrahlen von oben (weich, transparent)
    g.globalCompositeOperation = 'lighter';
    [[380, 0, 260, 0.1], [1024, 0, 300, 0.08], [1680, 0, 260, 0.1]].forEach(b => {
      const gr = g.createLinearGradient(b[0], 0, b[0], 720);
      gr.addColorStop(0, 'rgba(255,220,255,' + (b[3] * 1.6) + ')'); gr.addColorStop(1, 'rgba(255,220,255,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(b[0] - 40, 0); g.lineTo(b[0] + 40, 0); g.lineTo(b[0] + b[2], 720); g.lineTo(b[0] - b[2], 720); g.closePath(); g.fill();
    });
    // Unscharfe Lichter (Glow)
    [[260, 470, 150], [1790, 460, 150], [1024, 300, 220], [560, 380, 90], [1480, 390, 90]].forEach(l => {
      const gr = g.createRadialGradient(l[0], l[1], 0, l[0], l[1], l[2]);
      gr.addColorStop(0, 'rgba(255,240,200,0.55)'); gr.addColorStop(0.4, 'rgba(255,170,220,0.2)'); gr.addColorStop(1, 'rgba(255,120,200,0)');
      g.fillStyle = gr; g.fillRect(l[0] - l[2], l[1] - l[2], l[2] * 2, l[2] * 2);
    });
    g.globalCompositeOperation = 'source-over';
    // Stadion-Raenge: drei Stufen als dunkle Silhouette mit Zuschauerpunkten
    const tiers = [[520, '#3a1660'], [580, '#2c0f4e'], [650, '#1f0a3a']];
    tiers.forEach((t, i) => {
      g.fillStyle = t[1];
      g.beginPath(); g.moveTo(-10, H); g.lineTo(-10, t[0] + 60);
      for (let x = 0; x <= W + 10; x += 64) g.lineTo(x, t[0] - 14 + Math.sin(x / 260 + i) * 10);
      g.lineTo(W + 10, t[0] + 60); g.lineTo(W + 10, H); g.closePath(); g.fill();
    });
    let seed = 99;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const dots = ['#ff7ad9', '#7ef0ff', '#ffd21f', '#c7a6ff', '#ffb36b', '#ffffff'];
    for (let k = 0; k < 2600; k++) {
      const tier = Math.floor(rnd() * 3), top = tiers[tier][0];
      const x = rnd() * W, y = top - 6 + rnd() * 46;
      g.globalAlpha = 0.25 + rnd() * 0.45;
      g.fillStyle = dots[Math.floor(rnd() * dots.length)];
      g.beginPath(); g.arc(x, y, 2 + rnd() * 2.4, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // Wimpelketten: drei durchhaengende Girlanden mit Dreiecken
    const cols = ['#ff5ad0', '#5ff0ff', '#ffd21f', '#ffffff'];
    [[300, 360], [560, 420]].forEach(gl => {
      const y0 = gl[0], sag = gl[1];
      g.strokeStyle = 'rgba(40,10,60,0.6)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, y0 - 40); g.quadraticCurveTo(W / 2, y0 + sag, W, y0 - 40); g.stroke();
      for (let i = 0; i <= 42; i++) {
        const t = i / 42, x = t * W;
        const y = (1 - t) * (1 - t) * (y0 - 40) + 2 * (1 - t) * t * (y0 + sag) + t * t * (y0 - 40);
        g.fillStyle = cols[i % cols.length];
        g.beginPath(); g.moveTo(x - 20, y); g.lineTo(x + 20, y); g.lineTo(x, y + 52); g.closePath(); g.fill();
      }
    });
    // Vignette: Ecken abdunkeln, weiche Kanten
    const vg = g.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, W * 0.62);
    vg.addColorStop(0, 'rgba(10,4,20,0)'); vg.addColorStop(1, 'rgba(10,4,20,0.78)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace || tex.colorSpace;
    return tex;
  }

  function init() {
    if (inited) return;
    inited = true;
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#2a1040');
    cam = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 200);

    scene.add(new THREE.HemisphereLight(0xfff0e0, 0x2a1b4d, 1.0));
    const key = new THREE.DirectionalLight(0xffd9a0, 2.4); key.position.set(-3, 6, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(0xff5ad0, 1.4); rim.position.set(4, 3, -4); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0x5ff0ff, 0.8); rim2.position.set(-4, 2, -3); scene.add(rim2);

    // Gemalte Kulisse: eine Ebene weit hinten (2:1 wie die Textur), deckt 4:3 bis 21:9 ab
    bgTex = paintBackdrop();
    backdrop = new THREE.Mesh(new THREE.PlaneGeometry(36, 18), new THREE.MeshBasicMaterial({ map: bgTex, depthWrite: false, fog: false }));
    backdrop.position.set(0, 1.5, -20);
    scene.add(backdrop);

    stage = new THREE.Group();
    scene.add(stage);

    // Dunkle Arena-Flaeche unter dem Podest
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 56), toonMat(0x2a1447));
    floor.rotation.x = -PI / 2; floor.position.y = -0.01; scene.add(floor);

    // Podest: klein, mit goldenem Ring
    const base = new THREE.Group();
    const podium = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, PODIUM_H, 40), toonMat(0x6442c4));
    podium.position.y = PODIUM_H / 2; base.add(podium);
    const pTop = new THREE.Mesh(new THREE.CircleGeometry(1.12, 40), toonMat(0x8a6cf0));
    pTop.rotation.x = -PI / 2; pTop.position.y = PODIUM_H + 0.005; base.add(pTop);
    const pRing = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.05, 10, 48), toonMat(0xffd21f, { emissive: new THREE.Color('#553300') }));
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

    spawnFigure(fig.brawlerId, fig.skinId);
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

  /* Kamera: Figur ca. 70 Prozent der Bildhoehe; liefert halbe Bildbreite in der Fokusebene */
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

    spinVel *= Math.exp(-dt * 4);
    spinTarget += spinVel * dt;
    spinTarget = U.damp(spinTarget, 0, 0.35, dt);
    spin = U.damp(spin, spinTarget + Math.sin(time * 0.6) * 0.12, 8, dt);

    gestureT -= dt;
    if (gestureT <= 0 && !figure.anim) { figure.play('idleFun'); gestureT = 6 + Math.random() * 8; }
    figure.update(dt, { facing: PI / 2 - spin, moving: false });

    const aspect = fitAspect();
    const halfW = frame(aspect);
    shiftX = U.damp(shiftX, shiftTarget, 6, dt);
    shiftTarget = view === 'detail' ? -1 : 0;
    stage.userData.base.position.x = shiftX * halfW * 0.42;
    figure.object3D.position.x = shiftX * halfW * 0.42;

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
