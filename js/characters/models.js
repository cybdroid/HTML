/* Krawall Arena - Modelle der Kaempfer und Geschuetze (Besitzer: H4).
 * KA.Models.build(brawlerId, skinId, detail) -> { main, face, height, scale, palette, variant }
 *   main  = { geometry, keys }  Skinning-Geometrie mit Materialgruppen (keys[i] = Palette-Schluessel der Gruppe i)
 *   face  = { geometry }        Gesichts-Quad am Knochen 'head' (Material 'face')
 * KA.Models.turret(skinId, detail) -> { base:{geometry,keys}, head:{geometry,keys}, height }
 * detail: 1 = Kampf (wenige Dreiecke), 1.6 = Menue (feiner). Geteilt: ein Modell je Kaempfer + Skin + detail.
 * Palette-Schluessel: skin skin2 main accent hair dark glow metal; fest: white (Augenweiss). Form-Parameter in v (variant). */
(function (root) {
  'use strict';
  const KA = root.KA;
  const P = KA.Parts;
  const THREE = root.THREE;
  const M = {};
  KA.Models = M;

  /* Kopfradius je Kaempfer (Basis 0.32), damit die Gesichtsebene vor der Kopfkugel liegt */
  M.HEADR = { brumm: 0.36, bolzen: 0.31 };

  /* Figurhoehe je Kaempfer relativ zur Basis (1.6): bestimmt die Skalierung */
  M.HEIGHT = { vega: 1.62, bolzen: 1.56, brumm: 1.74, pyra: 1.58, knolle: 1.50, tuefti: 1.56, frostine: 1.62, zack: 1.60, donna: 1.64, kralle: 1.50 };

  const DEF = {
    torso: [0.27, 0.22, 0.21], torsoM: 'main', pantsM: 'dark', shoeM: 'dark',
    sleeveM: 'main', skinM: 'skin', handM: 'skin', headM: 'skin',
    armR: 0.085, legR: 0.10, handR: 0.11, shoeR: 0.12, headR: 0.32
  };

  /* Gemeinsamer Humanoiden-Koerper: Huefte, Torso, Hals, Kopf, Arme, Haende, Beine, Fuesse */
  function body(b, o) {
    const T = Object.assign({}, DEF, o || {});
    b.ball(T.pantsM, 'hips', [0, 0.66, 0], 1, [0.23, 0.14, 0.2]);
    b.ball(T.torsoM, 'chest', [0, 0.88, 0], 1, T.torso);
    b.cyl(T.skinM, 'head', [0, 0.97, 0], [0, 1.08, 0], 0.1);
    const hr = T.headR;
    b.ball(T.headM, 'head', [0, 1.2, 0], 1, [hr, hr * 0.96, hr * 0.98]);
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'L' : 'R';
      const sx = side;
      b.limb(T.sleeveM, 'arm' + s, [sx * 0.36, 0.95, 0], [sx * 0.42, 0.79, 0], T.armR);
      b.limb(T.skinM, 'fore' + s, [sx * 0.42, 0.79, 0], [sx * 0.46, 0.66, 0.02], T.armR * 0.9);
      b.ball(T.handM, 'hand' + s, [sx * 0.46, 0.645, 0.05], T.handR);
      b.limb(T.pantsM, 'leg' + s, [sx * 0.13, 0.62, 0], [sx * 0.13, 0.3, 0], T.legR);
      b.limb(T.pantsM, 'shin' + s, [sx * 0.13, 0.3, 0], [sx * 0.13, 0.08, 0], T.legR * 0.9);
      b.ball(T.shoeM, 'foot' + s, [sx * 0.13, 0.075, 0.06], T.shoeR, [1, 0.72, 1.35]);
    }
    return T;
  }

  /* Standard-Haarkappe (Halbkugel oben + Pony) */
  function hairCap(b, mat, extra) {
    b.dome(mat, 'head', [0, 1.25, -0.03], 0.335, [1, 0.9, 1.02], 16, true);
    b.ball(mat, 'head', [0, 1.36, 0.16], 0.13, [1.8, 0.5, 0.9]);
    if (extra) extra();
  }

  /* Gesicht im Kopf-Mittelpunkt: Brillen-Ringe (goggles/round) */
  function goggleRings(b, mat, y, z, r) {
    b.torus(mat, 'head', [-0.11, y, z], r || 0.075, 0.018, [0, 0, 0]);
    b.torus(mat, 'head', [0.11, y, z], r || 0.075, 0.018, [0, 0, 0]);
  }

  /* Gemeinsame Sonnenbrille */
  function shades(b) {
    b.ball('dark', 'head', [-0.11, 1.22, 0.3], 1, [0.085, 0.055, 0.04]);
    b.ball('dark', 'head', [0.11, 1.22, 0.3], 1, [0.085, 0.055, 0.04]);
    b.box('dark', 'head', [0, 1.22, 0.3], [0.06, 0.03, 0.04]);
  }

  /* ---------- Kaempfer ---------- */
  const BUILDERS = {};

  /* Vega: Sternenjaegerin - Umhang, Sternenhut, Schrotflinte */
  BUILDERS.vega = function (b, p, v) {
    body(b, { torsoM: 'main', skinM: 'skin', sleeveM: 'main', pantsM: 'hair', shoeM: 'dark' });
    b.lathe('accent', 'hips', [[0.31, 0.46], [0.27, 0.56], [0.23, 0.68]], [0, 0, 0]);
    b.torus('accent', 'chest', [0, 0.7, 0], 0.25, 0.03, [Math.PI / 2, 0, 0]);
    if (v.cape) b.box('hair', 'aux', [0, 0.82, -0.14], [0.52, 0.66, 0.05]);
    hairCap(b, 'hair', () => {
      if (v.hat === 'stern') {
        b.torus('hair', 'aux2', [0, 1.38, 0], 0.34, 0.045, [Math.PI / 2, 0, 0]);
        b.lathe('hair', 'aux2', [[0.33, 1.38], [0.27, 1.46], [0.18, 1.56], [0, 1.66]], [0, 0, 0]);
        b.shape('accent', 'aux2', P.starShape(5, 0.13, 0.055), 0.03, [0, 1.67, 0.0], [-Math.PI / 2, 0, 0], [1, 1, 1], 0.01);
      } else if (v.hat === 'crown') {
        b.torus('accent', 'aux2', [0, 1.4, 0], 0.27, 0.035, [Math.PI / 2, 0, 0]);
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * Math.PI * 2;
          b.lathe('glow', 'aux2', [[0.05, 1.4], [0.04, 1.5], [0, 1.6]], [Math.sin(a) * 0.22, 0, Math.cos(a) * 0.22], [0, 0, 0], 6);
        }
      }
    });
    if (v.glasses === 'shades') shades(b);
    // Schrotflinte in der rechten Hand, Lauf zeigt nach vorn (+z)
    b.cyl(v.weapon === 'gold' ? 'metal' : 'metal', 'handR', [0.46, 0.64, 0.1], [0.46, 0.64, 0.95], 0.045);
    b.box('dark', 'handR', [0.46, 0.66, -0.02], [0.1, 0.15, 0.24]);
    b.ball('glow', 'handR', [0.46, 0.64, 0.98], 0.07);
    if (v.weapon === 'neon') b.cyl('glow', 'handR', [0.46, 0.64, 0.3], [0.46, 0.64, 0.8], 0.02);
  };

  /* Bolzen: Schrauber-Bot - Nagelkanone, Antenne */
  BUILDERS.bolzen = function (b, p, v) {
    body(b, { torso: [0.3, 0.26, 0.24], torsoM: 'main', skinM: 'accent', sleeveM: 'accent', handM: 'metal', headM: 'skin',
      pantsM: 'accent', shoeM: 'main', armR: 0.075, legR: 0.09, handR: 0.12, shoeR: 0.13, headR: 0.31 });
    b.box('accent', 'chest', [0, 0.9, 0.23], [0.3, 0.22, 0.05]);
    b.box('glow', 'chest', [0, 0.92, 0.26], [0.14, 0.08, 0.02]);
    b.box('dark', 'head', [0, 1.1, 0.28], [0.42, 0.04, 0.03]);
    b.ball('glow', 'head', [-0.1, 1.24, 0.3], 1, [0.045, 0.045, 0.03]);
    b.ball('glow', 'head', [0.1, 1.24, 0.3], 1, [0.045, 0.045, 0.03]);
    if (v.antenna) {
      b.cyl('metal', 'aux2', [0, 1.3, 0], [0, 1.56, 0], 0.02);
      b.ball('hair', 'aux2', [0, 1.6, 0], 0.07);
    }
    if (v.glasses === 'goggles') goggleRings(b, 'dark', 1.25, 0.3, 0.09);
    // Nagelkanone (rechte Hand)
    b.box('metal', 'handR', [0.52, 0.66, 0.32], [0.18, 0.16, 0.5]);
    b.cyl('dark', 'handR', [0.52, 0.66, 0.56], [0.52, 0.66, 0.9], 0.05);
    b.ball('glow', 'handR', [0.52, 0.66, 0.92], 0.06);
    // Bohrer (Rostrot-Skin): Profil laeuft entlang der Lauf-Achse (+z) ab der Muendung
    if (v.weapon === 'drill') b.lathe('metal', 'handR', [[0.02, 0.0], [0.09, 0.06], [0.0, 0.32]], [0.52, 0.66, 0.9], [Math.PI / 2, 0, 0], 8);
  };

  /* Brumm: Baer-Boxer - grosse Pfoten, Ohren, Boxhandschuhe */
  BUILDERS.brumm = function (b, p, v) {
    body(b, { torso: [0.34, 0.27, 0.3], torsoM: 'main', pantsM: 'main', shoeM: 'dark', sleeveM: 'main', skinM: 'skin',
      handM: 'accent', headM: 'skin', armR: 0.12, legR: 0.13, handR: 0.18, shoeR: 0.15, headR: 0.36 });
    b.ball('skin2', 'chest', [0, 0.84, 0.24], 1, [0.22, 0.2, 0.14]);
    b.ball('metal', 'chest', [0, 0.72, 0.32], 0.05);
    b.ball('skin', 'head', [-0.26, 1.5, 0], 0.13);
    b.ball('skin', 'head', [0.26, 1.5, 0], 0.13);
    b.ball('skin2', 'head', [-0.26, 1.5, 0.03], 0.07);
    b.ball('skin2', 'head', [0.26, 1.5, 0.03], 0.07);
    b.ball('skin2', 'head', [0, 1.0, 0.24], 1, [0.2, 0.1, 0.13]);
    b.ball('dark', 'head', [0, 1.05, 0.37], 0.05);
    if (v.hat === 'beanie') {
      b.dome('hair', 'head', [0, 1.28, -0.02], 0.37, [1, 0.85, 1.03], 16, true);
      b.torus('accent', 'head', [0, 1.3, 0], 0.355, 0.04, [Math.PI / 2, 0, 0]);
    } else {
      b.dome('hair', 'head', [0, 1.3, -0.04], 0.34, [1, 0.5, 1], 14, true);
    }
    if (v.glasses === 'shades') shades(b);
    b.box('metal', 'hips', [0, 0.66, 0.2], [0.26, 0.12, 0.06]);
  };

  /* Pyra: Feueralchemistin - Kolben-Guertel, Flammenhaar, Kolbenwerfer */
  BUILDERS.pyra = function (b, p, v) {
    body(b, { torso: [0.25, 0.23, 0.2], torsoM: 'main', pantsM: 'dark', shoeM: 'dark', sleeveM: 'main', skinM: 'skin', armR: 0.08 });
    b.lathe('main', 'hips', [[0.34, 0.16], [0.3, 0.42], [0.22, 0.62], [0.26, 0.7]], [0, 0, 0]);
    b.torus('dark', 'hips', [0, 0.66, 0], 0.235, 0.03, [Math.PI / 2, 0, 0]);
    if (v.belt === 'flasks') {
      for (let i = 0; i < 3; i++) {
        const a = -0.6 + i * 0.6;
        b.lathe('glow', 'hips', [[0, 0.56], [0.05, 0.6], [0.06, 0.7], [0.02, 0.76]], [Math.sin(a) * 0.24, 0, Math.cos(a) * 0.24], [0, 0, 0], 8);
      }
    }
    hairCap(b, 'hair', () => {
      b.cyl('hair', 'aux2', [0.1, 1.42, -0.02], [0.2, 1.62, 0.02], 0.1, 6, 0.01);
      b.lathe('accent', 'aux2', [[0.0, 1.5], [0.07, 1.6], [0.0, 1.78]], [-0.12, -0.02, 0.0], [0, 0, 0.2], 6);
      b.lathe('hair', 'aux2', [[0.0, 1.48], [0.1, 1.6], [0.0, 1.76]], [0.1, 0, -0.06], [0, 0, -0.15], 6);
    });
    b.lathe('hair', 'aux', [[0.0, 0.92], [0.12, 0.7], [0.1, 0.46], [0.0, 0.3]], [0, 0, -0.2], [0.4, 0, 0], 6);
    if (v.hat === 'witch') {
      b.lathe('dark', 'aux2', [[0.36, 1.36], [0.3, 1.42], [0.14, 1.7], [0.0, 1.9]], [0, 0, 0], [0, 0, 0], 16);
      b.torus('main', 'aux2', [0, 1.37, 0], 0.37, 0.04, [Math.PI / 2, 0, 0]);
    }
    if (v.glasses === 'goggles') goggleRings(b, 'metal', 1.26, 0.3, 0.085);
    // Kolbenwerfer
    b.lathe('glow', 'handR', [[0, 0.62], [0.08, 0.66], [0.11, 0.78], [0.04, 0.84]], [0.46, 0, 0.06], [0, 0, 0], 10);
    b.cyl('metal', 'handR', [0.46, 0.78, 0.06], [0.46, 0.92, 0.06], 0.028);
  };

  /* Knolle: Ruebenbarde - Blattschopf, Laute, Beret */
  BUILDERS.knolle = function (b, p, v) {
    body(b, { torso: [0.3, 0.27, 0.27], torsoM: 'main', pantsM: 'dark', sleeveM: 'main', skinM: 'skin', headM: 'skin',
      armR: 0.085, legR: 0.095, handR: 0.115 });
    b.torus('accent', 'hips', [0, 0.66, 0], 0.3, 0.035, [Math.PI / 2, 0, 0]);
    b.box('accent', 'chest', [0, 0.9, 0.26], [0.06, 0.26, 0.04]);
    hairCap(b, 'hair', () => {
      // Blaetter: flache Spitzen, nach hinten geneigt und gefaecht ausgerichtet
      const n = v.leaves === 'big' ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2);
        const leaf = P.leafShape(0.42, 0.12);
        b.shape('hair', 'aux2', leaf, 0.03, [a * 0.1, 1.5, -0.04], [-0.35, 0, -a * 0.35], [1, 1, 1], 0.004);
      }
      if (v.hat === 'beret') b.dome('accent', 'head', [0.06, 1.44, 0.02], 0.27, [1.05, 0.3, 1.0], 14, true);
    });
    if (v.glasses === 'round') goggleRings(b, 'dark', 1.22, 0.31, 0.08);
    // Laute in der linken Hand
    b.ball('metal', 'handL', [-0.6, 0.78, 0.14], 1, [0.22, 0.25, 0.07]);
    b.cyl('metal', 'handL', [-0.6, 0.78, 0.14], [-0.6, 1.12, 0.14], 0.035);
    b.ball('accent', 'handL', [-0.6, 0.78, 0.2], 0.05);
  };

  /* Tuefti: Erfinderin - Schutzbrille, Werkzeugrucksack, Funkenkanone */
  BUILDERS.tuefti = function (b, p, v) {
    body(b, { torso: [0.26, 0.23, 0.21], torsoM: 'accent', pantsM: 'main', sleeveM: 'accent', skinM: 'skin', headM: 'skin' });
    b.box('main', 'chest', [0, 0.92, 0.22], [0.26, 0.22, 0.04]);
    b.box('dark', 'chest', [-0.14, 1.0, 0.2], [0.05, 0.08, 0.03]);
    b.box('dark', 'chest', [0.14, 1.0, 0.2], [0.05, 0.08, 0.03]);
    hairCap(b, 'hair', () => {
      b.ball('hair', 'aux2', [0, 1.5, -0.1], 0.16);
      if (v.hat === 'cap') { b.dome('accent', 'head', [0, 1.3, 0], 0.34, [1.02, 0.45, 1.04], 14, true); b.box('accent', 'head', [0, 1.3, 0.3], [0.36, 0.04, 0.2]); }
    });
    if (v.goggles) {
      // Brille auf der Stirn, damit die Augen darunter frei bleiben
      b.torus('dark', 'head', [0, 1.36, 0], 0.335, 0.03, [Math.PI / 2, 0, 0]);
      b.ball('accent', 'head', [-0.12, 1.36, 0.3], 1, [0.095, 0.075, 0.05]);
      b.ball('accent', 'head', [0.12, 1.36, 0.3], 1, [0.095, 0.075, 0.05]);
    }
    if (v.backpack === 'tank') {
      b.cyl('accent', 'aux', [-0.0, 0.7, -0.26], [0, 1.02, -0.26], 0.2, 10);
      b.box('dark', 'aux', [0, 0.92, -0.34], [0.12, 0.2, 0.06]);
    } else {
      b.box('metal', 'aux', [0, 0.86, -0.26], [0.42, 0.42, 0.2]);
      b.box('dark', 'aux', [0, 0.86, -0.37], [0.3, 0.3, 0.04]);
    }
    // Funkenkanone (rechte Hand)
    b.box('metal', 'handR', [0.5, 0.66, 0.2], [0.18, 0.16, 0.36]);
    b.cyl('metal', 'handR', [0.5, 0.66, 0.36], [0.5, 0.66, 0.85], 0.07);
    b.ball('glow', 'handR', [0.5, 0.66, 0.9], 0.09);
    if (v.cannon === 'gold') b.cyl('glow', 'handR', [0.5, 0.66, 0.42], [0.5, 0.66, 0.5], 0.09);
  };

  /* Frostine: Eisprinzessin - Eiskrone, Eislanze, langer Haarvorhang */
  BUILDERS.frostine = function (b, p, v) {
    body(b, { torso: [0.23, 0.23, 0.19], torsoM: 'main', pantsM: 'main', sleeveM: 'accent', skinM: 'skin', headM: 'skin',
      armR: 0.075, legR: 0.09, handR: 0.1 });
    b.lathe('main', 'hips', [[0.34, 0.14], [0.31, 0.46], [0.22, 0.66]], [0, 0, 0], [0, 0, 0], 16);
    b.torus('accent', 'hips', [0, 0.16, 0], 0.33, 0.03, [Math.PI / 2, 0, 0]);
    hairCap(b, 'hair', () => {
      b.ball('hair', 'aux', [-0.29, 0.98, -0.02], 0.13, [0.7, 2.1, 0.7]);
      b.ball('hair', 'aux', [0.29, 0.98, -0.02], 0.13, [0.7, 2.1, 0.7]);
      b.ball('hair', 'aux2', [0, 1.4, -0.14], 0.13, [1, 0.9, 1.1]);
    });
    // Eiskrone
    b.torus('accent', 'aux2', [0, 1.45, 0], 0.27, 0.03, [Math.PI / 2, 0, 0]);
    const spikes = v.crown === 'tall' ? 5 : 4, sh = v.crown === 'tall' ? 0.26 : 0.16;
    for (let i = 0; i < spikes; i++) {
      const a = i / spikes * Math.PI * 2 + 0.3;
      b.lathe('glow', 'aux2', [[0.045, 1.43], [0.03, 1.43 + sh * 0.5], [0, 1.45 + sh]], [Math.sin(a) * 0.26, 0, Math.cos(a) * 0.26], [0, 0, 0], 6);
    }
    // Eislanze, nach vorn gerichtet
    b.cyl(v.lance === 'rose' ? 'metal' : 'metal', 'handR', [0.5, 0.66, 0.1], [0.5, 0.66, 1.2], 0.03);
    b.lathe('glow', 'handR', [[0, 1.2], [0.05, 1.22], [0.02, 1.32], [0, 1.4]], [0.5, 0.66, 0], [Math.PI / 2, 0, 0], 6);
  };

  /* Zack: Schattenkurier - Kapuze, Kuriertasche, leuchtende Klingen */
  BUILDERS.zack = function (b, p, v) {
    body(b, { torso: [0.24, 0.24, 0.18], torsoM: 'main', pantsM: 'dark', sleeveM: 'main', skinM: 'skin', headM: 'skin',
      armR: 0.075, legR: 0.09, handR: 0.1 });
    b.box('accent', 'hips', [0, 0.7, 0.19], [0.44, 0.05, 0.02]);
    b.box('main', 'aux', [0, 0.8, -0.16], [0.5, 0.7, 0.05]);
    if (v.hood) {
      // Kapuze nach hinten versetzt, damit das Gesicht vorn frei bleibt
      b.dome('hair', 'head', [0, 1.25, -0.13], 0.355, [1.02, 1.0, 1.06], 16, true);
      b.lathe('hair', 'head', [[0.25, 1.16], [0.3, 1.26], [0.22, 1.36]], [0, 0, -0.1], [0, 0, 0], 12);
    }
    if (v.mask) b.ball('dark', 'head', [0, 1.2, 0.2], 1, [0.2, 0.05, 0.1]);
    if (v.bag) {
      b.box('dark', 'hips', [-0.32, 0.66, 0.02], [0.16, 0.18, 0.24]);
      b.box('accent', 'hips', [-0.32, 0.74, 0.02], [0.18, 0.04, 0.25]);
      b.cyl('dark', 'chest', [-0.2, 0.96, 0.02], [-0.32, 0.72, 0.02], 0.02);
    }
    // Zwei leuchtende Klingen
    b.box('glow', 'handR', [0.5, 0.66, 0.36], [0.04, 0.04, 0.56]);
    b.box('glow', 'handL', [-0.5, 0.66, 0.36], [0.04, 0.04, 0.56]);
    b.box('metal', 'handR', [0.5, 0.66, 0.08], [0.1, 0.06, 0.06]);
    b.box('metal', 'handL', [-0.5, 0.66, 0.08], [0.1, 0.06, 0.06]);
  };

  /* Donna Donner: Wetterfee - Wolkenfrisur, Blitzgewehr */
  BUILDERS.donna = function (b, p, v) {
    body(b, { torso: [0.24, 0.23, 0.2], torsoM: 'main', pantsM: 'dark', sleeveM: 'main', skinM: 'skin', headM: 'skin' });
    b.lathe('main', 'hips', [[0.34, 0.14], [0.28, 0.46], [0.22, 0.68]], [0, 0, 0], [0, 0, 0], 16);
    b.torus('accent', 'hips', [0, 0.14, 0], 0.33, 0.025, [Math.PI / 2, 0, 0]);
    b.dome('hair', 'head', [0, 1.26, -0.05], 0.34, [1.02, 0.82, 1.02], 16, true);
    b.ball('hair', 'aux2', [0, 1.52, 0.0], 0.2);
    b.ball('hair', 'aux2', [-0.22, 1.44, 0.0], 0.16);
    b.ball('hair', 'aux2', [0.22, 1.44, 0.0], 0.16);
    b.ball('hair', 'aux2', [0, 1.64, 0.0], 0.14);
    b.ball('hair', 'aux', [0, 1.24, -0.3], 0.2);
    if (v.cloud === 'storm') { b.ball('accent', 'aux2', [0.14, 1.66, 0.06], 0.035); b.ball('accent', 'aux2', [-0.2, 1.56, 0.1], 0.035); }
    if (v.cloud === 'sun') { b.torus('accent', 'aux2', [0, 1.56, 0], 0.3, 0.025, [Math.PI / 2, 0, 0]); }
    // Blitzgewehr (rechte Hand, Lauf nach vorn)
    b.box(v.rifle === 'gold' ? 'metal' : 'metal', 'handR', [0.5, 0.66, 0.55], [0.11, 0.12, 0.92]);
    b.box('dark', 'handR', [0.5, 0.66, 0.02], [0.12, 0.18, 0.18]);
    b.torus('accent', 'handR', [0.5, 0.66, 0.6], 0.09, 0.02, [0, 0, 0]);
    b.ball('glow', 'handR', [0.5, 0.66, 1.05], 0.06);
  };

  /* Kaept'n Kralle: Krabbenpirat - Scheren, Kanone, Piratenhut */
  BUILDERS.kralle = function (b, p, v) {
    body(b, { torso: [0.3, 0.23, 0.26], torsoM: 'main', pantsM: 'main', shoeM: 'dark', sleeveM: 'main', skinM: 'skin', handM: 'skin',
      headM: 'skin', armR: 0.075, legR: 0.09, handR: 0.12, headR: 0.32 });
    b.ball('skin2', 'chest', [0, 0.78, 0.2], 1, [0.24, 0.12, 0.16]);
    // Scheren links
    b.ball('skin', 'handL', [-0.6, 0.64, 0.1], 1, [0.16, 0.1, 0.2]);
    b.cone('skin', 'handL', [-0.7, 0.66, 0.26], [-0.56, 0.64, 0.26], 0.1, 0.03);
    b.cone('skin', 'handL', [-0.5, 0.66, 0.3], [-0.6, 0.64, 0.4], 0.09, 0.03);
    // Kanone rechts
    b.cyl('metal', 'handR', [0.5, 0.66, 0.14], [0.5, 0.66, 0.85], 0.07);
    b.ball('metal', 'handR', [0.5, 0.66, 0.86], 0.08);
    b.box('dark', 'handR', [0.5, 0.56, 0.14], [0.2, 0.14, 0.26]);
    if (v.cannon === 'gold') b.cyl('glow', 'handR', [0.5, 0.66, 0.84], [0.5, 0.66, 0.9], 0.06);
    // Piratenhut
    if (v.hat === 'tricorn') {
      b.lathe('dark', 'head', [[0.22, 1.5], [0.27, 1.56], [0.2, 1.66]], [0, 0, 0], [0, 0, 0], 12);
      b.torus('dark', 'head', [0, 1.52, 0], 0.34, 0.05, [Math.PI / 2, 0, 0]);
      b.box('accent', 'head', [0, 1.52, 0.08], [0.12, 0.05, 0.2]);
    } else {
      b.lathe('dark', 'head', [[0.25, 1.5], [0.3, 1.55], [0.22, 1.64], [0.0, 1.7]], [0, 0, 0], [0, 0, 0], 12);
      b.torus('dark', 'head', [0, 1.52, 0], 0.355, 0.035, [Math.PI / 2, 0, 0]);
      b.ball('white', 'head', [0, 1.6, 0.2], 0.06, [1, 1, 0.8]);
    }
    if (v.glasses === 'eyepatch') b.ball('dark', 'head', [-0.11, 1.22, 0.3], 1, [0.07, 0.07, 0.03]);
  };

  /* Erweiterung des Builders: Kegel von Basis (Radius rBase) zur Spitze (Radius rTip) */
  P.Builder.prototype.cone = function (mat, bone, base, tip, rBase, rTip) {
    const dx = tip[0] - base[0], dy = tip[1] - base[1], dz = tip[2] - base[2];
    const len = Math.hypot(dx, dy, dz);
    const g = new THREE.CylinderGeometry(rTip || 0.001, rBase, len, 6, 1);
    const mid = [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2];
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(mid[0], mid[1], mid[2]), q, new THREE.Vector3(1, 1, 1));
    return this.add(g, mat, bone, m);
  };

  /* Baut ein Modell fuer Kaempfer + Skin */
  M.build = function (brawlerId, skinId, detail) {
    const skins = KA.SKINS[brawlerId] || [];
    const skin = skins.find(s => s.id === skinId) || skins[0] || { palette: {}, variant: {} };
    const p = skin.palette, v = skin.variant || {};
    const f = detail || 1;
    const H = M.HEIGHT[brawlerId] || 1.6;
    const s = H / 1.6;
    const b = new P.Builder(s, f);
    const fn = BUILDERS[brawlerId] || BUILDERS.vega;
    fn(b, p, v);
    const main = b.finish();
    const fb = P.buildFace(s, f, M.HEADR[brawlerId] || 0.32);
    return { main, face: fb, height: H, scale: s, palette: p, variant: v, triangles: b.triangles() };
  };

  /* ---------- Tuefti-Geschuetz (Schraubgeschuetz) ---------- */
  M.turret = function (skinId, detail) {
    const skins = KA.SKINS.tuefti || [];
    const skin = skins.find(s => s.id === skinId) || skins[0] || { palette: {}, variant: {} };
    const p = skin.palette;
    const f = detail || 1;
    const s = 0.62;
    // Sockel
    const base = new P.Builder(s, f);
    base.cyl('dark', 'hips', [0, 0, 0], [0, 0.16, 0], 0.42, 12);
    base.cyl('accent', 'hips', [0, 0.16, 0], [0, 0.22, 0], 0.36, 12);
    base.cyl('metal', 'hips', [0, 0.22, 0], [0, 0.55, 0], 0.12, 8);
    const bb = base.finish();
    // Kopf (dreht sich)
    const head = new P.Builder(s, f);
    head.box('main', 'hips', [0, 0.72, 0], [0.5, 0.3, 0.46]);
    head.box('accent', 'hips', [0, 0.9, 0], [0.34, 0.12, 0.36]);
    head.cyl('metal', 'hips', [0, 0.72, 0.2], [0, 0.72, 0.78], 0.07, 10);
    head.ball('glow', 'hips', [0, 0.72, 0.82], 1, [0.1, 0.1, 0.1]);
    if (skin.id === 'turbo') head.box('glow', 'hips', [0, 0.72, 0.24], [0.3, 0.07, 0.03]);
    const hd = head.finish();
    return { base: bb, head: hd, palette: p, height: 0.95 * s, scale: s };
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
