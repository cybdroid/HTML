/* Krawall Arena - Brustbilder der Kaempfer (Besitzer: H4).
 * KA.Portraits.generate(onProgress) async: erzeugt alle Standard-Skins (Skin 'default').
 * KA.Portraits.get(brawlerId, skinId) -> dataURL (PNG, transparent, 256 px); fehlende Skins werden sofort erzeugt.
 * Rendert mit dem gemeinsamen KA.Gfx.renderer in ein RenderTarget und stellt dessen Zustand danach wieder her. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const THREE = root.THREE;
  const PT = KA.Portraits = {};
  const SIZE = 256;
  const cache = {};
  let rt = null, scene = null, cam = null, ownRenderer = null;
  let lut = null;

  /* Lineares Licht -> sRGB (Rendertargets bleiben linear in three r159) */
  function srgbLut() {
    if (lut) return lut;
    lut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const x = i / 255;
      const e = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
      lut[i] = Math.max(0, Math.min(255, Math.round(e * 255)));
    }
    return lut;
  }

  function renderer() {
    if (KA.Gfx && KA.Gfx.renderer) return KA.Gfx.renderer;
    if (!ownRenderer && typeof document !== 'undefined') {
      // Fallback nur ohne H3-Renderer (Testseiten)
      const cv = document.createElement('canvas');
      ownRenderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: true });
      ownRenderer.setSize(SIZE, SIZE, false);
    }
    return ownRenderer;
  }

  function setup() {
    if (scene) return;
    rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: true });
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xe8e0ff, 0x3a2a60, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-2.5, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(0xffb3e6, 1.1); rim.position.set(3.5, 2.5, -3); scene.add(rim);
    const fill = new THREE.DirectionalLight(0x9fe9ff, 0.5); fill.position.set(4, 0.5, 3); scene.add(fill);
    cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  }

  /* Rendert ein Brustbild und liefert dataURL */
  function render(brawlerId, skinId) {
    const R = renderer();
    if (!R || typeof document === 'undefined') return null;
    setup();
    const fig = KA.Characters.create(brawlerId, skinId, { lod: 'menu', outline: true });
    const H = fig.height;
    fig.update(0.0001, { facing: Math.PI / 2 - 0.35 });  // leichte Dreiviertelansicht, beide Augen im Bild
    fig.spawnT = 1;
    scene.add(fig.object3D);
    // Kamera nach der tatsaechlichen Figurenbox: Oberkoerper von 0.45 bis zum hoechsten Punkt, Breite mit Reserve.
    // So fuellt jede Figur die Kachel, auch Kralle mit Stielaugen und breiten Scheren.
    fig.object3D.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(fig.object3D);
    const lo = 0.45, top = bb.max.y, wid = bb.max.x - bb.min.x;
    const vis = Math.max((top - lo) * 1.15, wid * 1.12);     // sichtbare Hoehe der Kachel (Kamera-FOV 24 Grad)
    const look = lo + (top - lo) / 2;
    const dist = vis / (2 * Math.tan(12 * Math.PI / 180));
    cam.position.set(0, look + 0.14, dist);
    cam.lookAt(0, look, 0);
    cam.updateMatrixWorld(true);

    // Renderer-Zustand sichern
    const prevRT = R.getRenderTarget();
    const prevAuto = R.autoClear;
    const prevClear = R.getClearColor(new THREE.Color());
    const prevAlpha = R.getClearAlpha();
    const prevVp = R.getViewport(new THREE.Vector4());
    const prevScissorTest = R.getScissorTest();
    const prevTone = R.toneMapping;
    try {
      R.toneMapping = THREE.NoToneMapping;
      R.setRenderTarget(rt);
      R.setViewport(0, 0, SIZE, SIZE);
      R.setScissorTest(false);
      R.autoClear = true;
      R.setClearColor(0x000000, 0);
      R.clear(true, true, true);
      R.render(scene, cam);
      const buf = new Uint8Array(SIZE * SIZE * 4);
      R.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, buf);
      return toDataURL(buf);
    } finally {
      R.setRenderTarget(prevRT);
      R.setViewport(prevVp);
      R.setScissorTest(prevScissorTest);
      R.setClearColor(prevClear, prevAlpha);
      R.autoClear = prevAuto;
      R.toneMapping = prevTone;
      scene.remove(fig.object3D);
      fig.dispose();
    }
  }

  /* RGBA-Puffer (unten links) -> PNG-dataURL mit Zeilenspiegelung und sRGB-Kodierung */
  function toDataURL(buf) {
    const cv = document.createElement('canvas');
    cv.width = SIZE; cv.height = SIZE;
    const g = cv.getContext('2d');
    const img = g.createImageData(SIZE, SIZE);
    const out = img.data, L = srgbLut();
    for (let y = 0; y < SIZE; y++) {
      const src = (SIZE - 1 - y) * SIZE * 4, dst = y * SIZE * 4;
      for (let x = 0; x < SIZE * 4; x += 4) {
        const a = buf[src + x + 3];
        out[dst + x] = L[buf[src + x]];
        out[dst + x + 1] = L[buf[src + x + 1]];
        out[dst + x + 2] = L[buf[src + x + 2]];
        out[dst + x + 3] = a;
      }
    }
    g.putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  }

  PT.get = function (brawlerId, skinId) {
    const key = brawlerId + '|' + (skinId || 'default');
    if (cache[key] === undefined) {
      try { cache[key] = render(brawlerId, skinId || 'default') || ''; } catch (e) { console.error('[KA] Portrait fehlgeschlagen', e); cache[key] = ''; }
    }
    return cache[key];
  };

  /* Alle Standard-Skins vorab erzeugen, zwischendurch Zeit fuer die Oberflaeche lassen */
  PT.generate = async function (onProgress) {
    const list = KA.BRAWLER_ORDER;
    for (let i = 0; i < list.length; i++) {
      PT.get(list[i], 'default');
      if (onProgress) onProgress((i + 1) / list.length);
      await new Promise(r => setTimeout(r, 0));
    }
  };

  /* Ob ein Eintrag schon erzeugt ist (fuer Vorladeanzeigen) */
  PT.has = function (brawlerId, skinId) { return cache[brawlerId + '|' + (skinId || 'default')] !== undefined; };
})(typeof globalThis !== 'undefined' ? globalThis : window);
