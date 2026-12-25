/* Krawall Arena - Grafik-Kern (Besitzer: H3).
 * Ein einziger WebGLRenderer fuer die ganze App: H3 rendert das Match, H4 Menue und Portraets damit.
 * Qualitaet low / mid / high; 'auto' regelt anhand der gemessenen FPS stufenweise (mit Hysterese).
 * Toon-Materialien sind geteilt (KA.Gfx.toon), Konturen per Inverted Hull (KA.Gfx.outline). */
(function () {
  'use strict';
  const KA = window.KA;
  const THREE = window.THREE;

  const ORDER = ['low', 'mid', 'high'];
  const LEVELS = {
    low:  { pr: 1.0, shadows: false },   // Blob-Schatten, kein Shadow-Map
    mid:  { pr: 1.5, shadows: false },
    high: { pr: 2.0, shadows: true }     // echte Schattenkarte
  };

  let renderer = null, canvas = null, toonGradient = null;
  const toonCache = new Map(), outlineCache = new Map(), restoreCbs = new Set();
  let lastNow = 0, fpsEma = 60, lowT = 0, highT = 0, lastChange = 0;

  const Gfx = KA.Gfx = {
    renderer: null,
    quality: 'auto',        // Einstellung: 'auto' | 'low' | 'mid' | 'high'
    level: 'mid',           // wirksame Stufe
    pixelRatio: 1,
    shadows: false,         // nur auf high: Schattenkarte; sonst Blob-Schatten
    anisotropy: 1,
    revision: 0,            // zaehlt Stufenwechsel, damit der Renderer nur bei Bedarf umstellt
    w: 1, h: 1,
    fps: 60,
    contextLost: false,
    toonGradient: null,
    init, resize, setQuality, frame, info, onRestored, toon, outlineMaterial, outline
  };

  /* ---------- Initialisierung ---------- */
  function init(el) {
    if (renderer) return renderer;
    canvas = el;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      throw new Error('WebGL ist auf diesem Geraet nicht verfuegbar.');
    }
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x1a1038, 1);
    Gfx.renderer = renderer;
    Gfx.anisotropy = Math.max(1, Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1));
    toonGradient = makeGradient();
    Gfx.toonGradient = toonGradient;

    // Kontextverlust: Browser erlauben die Wiederherstellung, danach werden geteilte GPU-Objekte neu hochgeladen
    el.addEventListener('webglcontextlost', e => { e.preventDefault(); Gfx.contextLost = true; if (KA.App && KA.App.setPaused) KA.App.setPaused(true); });
    el.addEventListener('webglcontextrestored', () => {
      Gfx.contextLost = false;
      toonCache.forEach(m => m.dispose());
      outlineCache.forEach(m => m.dispose());
      restoreCbs.forEach(fn => { try { fn(); } catch (err) { console.error(err); } });
    });

    const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
    applyLevel(coarse ? 'mid' : 'high');
    return renderer;
  }

  /* 3 Stufen Gradient fuer Cel-Shading; NearestFilter, damit die Schattenkanten hart bleiben */
  function makeGradient() {
    const data = new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
    const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }

  /* ---------- Qualitaet ---------- */
  function setQuality(q) {
    Gfx.quality = ORDER.includes(q) ? q : 'auto';
    lowT = highT = 0;
    if (Gfx.quality !== 'auto') applyLevel(Gfx.quality);
  }

  function applyLevel(l) {
    if (!renderer || !LEVELS[l]) return;
    const changed = l !== Gfx.level;
    Gfx.level = l;
    Gfx.shadows = LEVELS[l].shadows;
    Gfx.pixelRatio = Math.min(window.devicePixelRatio || 1, LEVELS[l].pr);
    renderer.shadowMap.enabled = Gfx.shadows;
    renderer.setPixelRatio(Gfx.pixelRatio);
    renderer.setSize(Gfx.w, Gfx.h, false);
    if (changed) Gfx.revision++;
  }

  /* Wird pro Frame aufgerufen. Misst echte Frame-Zeit; regelt im Modus 'auto' stufenweise.
   * Runter nach 1,5 s unter 46 FPS, rauf nach 8 s ueber 57 FPS, mindestens 3 s bzw. 6 s Abstand. */
  function frame(now) {
    if (typeof now !== 'number') now = performance.now();
    const dt = lastNow ? now - lastNow : 16;
    lastNow = now;
    if (dt <= 0 || dt > 300) return;                    // Hintergrund/Pause nicht werten
    fpsEma = KA.util.lerp(fpsEma, 1000 / dt, 0.06);
    Gfx.fps = fpsEma;
    if (Gfx.quality !== 'auto') return;
    if (fpsEma < 46) { lowT += dt; highT = 0; }
    else if (fpsEma > 57) { highT += dt; lowT = 0; }
    else { lowT = 0; highT = 0; }
    const idx = ORDER.indexOf(Gfx.level);
    if (lowT > 1500 && idx > 0 && now - lastChange > 3000) {
      applyLevel(ORDER[idx - 1]); lastChange = now; lowT = 0;
    } else if (highT > 8000 && idx < ORDER.length - 1 && now - lastChange > 6000) {
      applyLevel(ORDER[idx + 1]); lastChange = now; highT = 0;
    }
  }

  /* Groessen einer Stufe: Buehnen-Pixel in CSS-Pixel, Canvas wird ueber pixelRatio skaliert */
  function resize(w, h) {
    Gfx.w = Math.max(1, Math.round(w));
    Gfx.h = Math.max(1, Math.round(h));
    if (renderer) {
      renderer.setPixelRatio(Gfx.pixelRatio);
      renderer.setSize(Gfx.w, Gfx.h, false);
    }
  }

  /* Kennzahlen fuer Tests und Diagnose (nach einem Render-Aufruf gueltig) */
  function info() {
    if (!renderer) return null;
    const i = renderer.info;
    return {
      calls: i.render.calls, triangles: i.render.triangles,
      geometries: i.memory.geometries, textures: i.memory.textures,
      programs: i.programs ? i.programs.length : 0,
      level: Gfx.level, pixelRatio: Gfx.pixelRatio, fps: Math.round(fpsEma)
    };
  }

  function onRestored(fn) { restoreCbs.add(fn); return () => restoreCbs.delete(fn); }

  /* ---------- Toon-Materialien (geteilt) ---------- */
  /* opts: { emissive, emissiveIntensity, transparent, opacity, side, map, vertexColors } */
  function toon(color, opts) {
    opts = opts || {};
    const key = [String(color), opts.emissive || '', opts.emissiveIntensity || '', opts.transparent ? 1 : 0,
      opts.opacity == null ? 1 : opts.opacity, opts.side || 0, opts.map ? opts.map.uuid : '', opts.vertexColors ? 1 : 0].join('|');
    let m = toonCache.get(key);
    if (!m) {
      m = new THREE.MeshToonMaterial({
        color: new THREE.Color(color),
        gradientMap: toonGradient,
        side: opts.side == null ? THREE.FrontSide : opts.side,
        transparent: !!opts.transparent,
        opacity: opts.opacity == null ? 1 : opts.opacity,
        map: opts.map || null,
        vertexColors: !!opts.vertexColors
      });
      if (opts.emissive) {
        m.emissive = new THREE.Color(opts.emissive);
        m.emissiveIntensity = opts.emissiveIntensity == null ? 0.6 : opts.emissiveIntensity;
      }
      m.userData.shared = true;
      toonCache.set(key, m);
    }
    return m;
  }

  /* ---------- Konturen (Inverted Hull): Rueckseiten werden entlang der Normalen aufgeblasen ---------- */
  function outlineMaterial(color, width, skinned) {
    width = width == null ? 0.04 : width;
    const key = [String(color), width, skinned ? 1 : 0].join('|');
    let m = outlineCache.get(key);
    if (!m) {
      m = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(color) }, uWidth: { value: width } },
        vertexShader: [
          '#include <skinning_pars_vertex>',
          'uniform float uWidth;',
          'void main() {',
          '  #include <beginnormal_vertex>',
          '  #include <skinbase_vertex>',
          '  #include <skinnormal_vertex>',
          '  #include <begin_vertex>',
          '  transformed += normalize(objectNormal) * uWidth;',
          '  #include <skinning_vertex>',
          '  #include <project_vertex>',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uColor;',
          'void main() {',
          '  gl_FragColor = vec4(uColor, 1.0);',
          '  #include <colorspace_fragment>',
          '}'
        ].join('\n'),
        side: THREE.BackSide
      });
      m.skinning = !!skinned;
      m.userData.shared = true;
      outlineCache.set(key, m);
    }
    return m;
  }

  /* Haengt an jedes Mesh unter obj einen Konturkoerper. Instanced Meshes werden uebersprungen (Kosten). */
  function outline(obj, width, color) {
    if (!obj) return obj;
    const list = [];
    obj.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.userData.isOutline && !o.userData.outlined) list.push(o); });
    list.forEach(o => {
      const skinned = !!o.isSkinnedMesh;
      const mat = outlineMaterial(color || '#1b0c3f', width, skinned);
      const hull = skinned ? new THREE.SkinnedMesh(o.geometry, mat) : new THREE.Mesh(o.geometry, mat);
      if (skinned) hull.bind(o.skeleton, o.bindMatrix);
      hull.userData.isOutline = true;
      hull.castShadow = false;
      hull.receiveShadow = false;
      o.add(hull);
      o.userData.outlined = true;
    });
    return obj;
  }

  KA.Gfx = Gfx;
})();
