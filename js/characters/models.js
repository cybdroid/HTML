/* Krawall Arena - Modelle der Kaempfer und Geschuetze (Besitzer: H4).
 * KA.Models.build(brawlerId, skinId, detail) -> { main, face, height, scale, palette, variant, triangles }
 *   main  = { geometry, keys }  Skinning-Geometrie mit Materialgruppen (keys[i] = Palette-Schluessel der Gruppe i)
 *   face  = { geometry }        Gesichts-Quad am Knochen 'head' (Material 'face', Atlas je Kaempfer)
 * KA.Models.turret(skinId, detail) -> { base:{geometry,keys}, head:{geometry,keys}, height, palette }
 * detail: Kampf ca. 0.6, Menue ca. 1.6. Palette-Schluessel: skin skin2 main accent hair dark glow metal; fest: white. */
(function (root) {
  'use strict';
  const KA = root.KA;
  const P = KA.Parts;
  const THREE = root.THREE;
  const M = {};
  KA.Models = M;

  /* Figurhoehe je Kaempfer (Skalierung), Kopfradius je Kaempfer (Basis 0.36 = 45 % der Hoehe) */
  M.HEIGHT = { vega: 1.62, bolzen: 1.56, brumm: 1.74, pyra: 1.6, knolle: 1.5, tuefti: 1.58, frostine: 1.64, zack: 1.6, donna: 1.64, kralle: 1.5 };
  M.HEADR = { brumm: 0.4, bolzen: 0.35, zack: 0.35, kralle: 0.36 };
  const HR = 0.36;

  /* Gemeinsamer Humanoiden-Koerper mit durchgehenden Aermeln (Schulter bis Hand) und verjuengten Beinen */
  function humanoid(b, o) {
    const T = Object.assign({
      bodyM: 'main', sleeve: 'main', armsSkin: false, hand: 'skin', hL: 0.13, hR: 0.13, pants: 'dark', shoe: 'dark',
      hr: HR, torso: [0.27, 0.22, 0.2], torsoC: [0, 0.74, 0], armR: 0.1, legR: 0.12, shoeSz: [0.13, 0.09, 0.17],
      headM: 'skin', skinM: 'skin'
    }, o || {});
    // Huefte, Torso, Hals, Kopf
    b.ball(T.pants, 'hips', [0, 0.56, 0], 0.22, [1.15, 0.7, 1.0]);
    b.ball(T.bodyM, 'chest', T.torsoC, 1, T.torso);
    b.cyl(T.skinM, 'head', [0, 0.84, 0], [0, 1.02, 0], 0.12, 7);
    b.ball(T.headM, 'head', [0, 1.26, 0], T.hr, [1, 0.98, 1.0]);
    for (const sx of [-1, 1]) {
      const s = sx < 0 ? 'L' : 'R';
      const armMat = T.armsSkin ? T.skinM : T.sleeve;
      const hr = s === 'L' ? T.hL : T.hR;
      b.ball(T.sleeve, 'arm' + s, [sx * 0.29, 0.84, 0], T.armR * 1.05, [1, 1, 1]);             // Schulter
      b.taper(T.sleeve, 'arm' + s, [sx * 0.29, 0.84, 0], [sx * 0.36, 0.64, 0], T.armR, T.armR * 0.92);
      b.taper(armMat, 'fore' + s, [sx * 0.36, 0.64, 0], [sx * 0.41, 0.5, 0.03], T.armR * 0.92, T.armR * 0.8);
      b.ball(T.hand, 'hand' + s, [sx * 0.42, 0.45, 0.05], hr);
      b.taper(T.pants, 'leg' + s, [sx * 0.12, 0.5, 0], [sx * 0.12, 0.25, 0], T.legR, T.legR * 0.82);
      b.taper(T.pants, 'shin' + s, [sx * 0.12, 0.25, 0], [sx * 0.12, 0.1, 0], T.legR * 0.82, T.legR * 0.7);
      b.ball(T.shoe, 'foot' + s, [sx * 0.12, 0.08, 0.06], 1, T.shoeSz);
    }
    return T;
  }

  /* Zick-zack-Blitz (Donna) als flache Form */
  function boltShape() {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(0.05, 0); s.lineTo(0.005, 0.09); s.lineTo(0.06, 0.09); s.lineTo(-0.02, 0.22);
    s.lineTo(0.01, 0.12); s.lineTo(-0.045, 0.12); s.closePath();
    return s;
  }

  /* Schild aus Ellipsen: Haarbueschel */
  function tuft(b, mat, bone, c, r, sc, rot) { b.ball(mat, bone, c, r, sc || [1, 0.8, 1], 10, rot); }

  /* ---------- Kaempfer ---------- */
  const BUILDERS = {};

  /* Vega: Sternenjaegerin - Melonenhut -> breite Krempe mit goldenem Stern, wehender Umhang, langes Haar, Doppellauf-Schrotflinte */
  BUILDERS.vega = function (b, p, v) {
    humanoid(b, { sleeve: 'main', bodyM: 'main', pants: 'hair', shoe: 'dark', armR: 0.1, legR: 0.12 });
    b.lathe('main', 'hips', [[0.2, 0.5], [0.27, 0.42], [0.32, 0.3]], [0, 0, 0], null, 12);     // Rock
    b.torus('accent', 'chest', [0, 0.58, 0], 0.24, 0.035, [Math.PI / 2, 0, 0]);                 // Guertel
    // Langes Haar: Straehnen hinten, Pony und Scheitel als Buesche
    tuft(b, 'hair', 'head', [0, 1.34, -0.04], 0.37, [1.0, 0.86, 1.02], [0.1, 0, 0]);
    tuft(b, 'hair', 'head', [0.1, 1.44, 0.2], 0.15, [1.7, 0.4, 0.9], [0.35, 0, -0.4]);
    tuft(b, 'hair', 'head', [-0.2, 1.42, 0.14], 0.12, [1.2, 0.4, 1.0], [0.3, 0, 0.5]);
    for (const x of [-0.2, -0.07, 0.07, 0.2]) b.taper('hair', 'head', [x, 1.2, -0.2], [x * 1.1, 0.46, -0.3], 0.12, 0.06);
    // Hut: geschwungene breite Krempe, Kronenkegel, grosser goldener Stern vorn
    b.lathe('hair', 'aux2', [[0.16, 1.5], [0.34, 1.5], [0.5, 1.53], [0.6, 1.6]], [0, 0, 0], null, 18);
    b.lathe('hair', 'aux2', [[0.34, 1.5], [0.3, 1.6], [0.2, 1.7], [0.0, 1.76]], [0, 0, 0], null, 16);
    b.shape('accent', 'aux2', P.starShape(5, 0.17, 0.075), 0.05, [0, 1.66, 0.28], null, [1, 1, 1], 0.012);
    // Umhang mit welligem Saum
    b.shape('main', 'aux', P.capeShape(0.66, 0.92, 0.08), 0.03, [0, 0.9, -0.24], [0.04, 0, 0]);
    b.shape('accent', 'aux', P.capeShape(0.56, 0.84, 0.08), 0.02, [0, 0.9, -0.26], [0.04, 0, 0]);
    // Doppellauf-Schrotflinte quer vor dem Koerper, beide Haende am Ende
    b.cyl('metal', 'handR', [-0.52, 0.56, 0.3], [0.5, 0.56, 0.3], 0.055);
    b.cyl('metal', 'handR', [-0.52, 0.47, 0.3], [0.5, 0.47, 0.3], 0.055);
    b.box('dark', 'handR', [0.58, 0.5, 0.3], [0.2, 0.22, 0.22]);
    b.ball('glow', 'handL', [-0.56, 0.52, 0.3], 0.09);
    if (v.weapon === 'neon') b.box('glow', 'handR', [0.0, 0.52, 0.3], [1.0, 0.02, 0.02]);
  };

  /* Bolzen: Schrauber-Bot - kantiger Roboterkopf, dicker Nagelkanonen-Arm, Schraubenschluessel */
  BUILDERS.bolzen = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'accent', pants: 'accent', shoe: 'main', hand: 'metal', hL: 0.14, hR: 0.15,
      torso: [0.3, 0.25, 0.23], torsoC: [0, 0.74, 0], armR: 0.12, legR: 0.13, shoeSz: [0.15, 0.1, 0.2], headM: 'skin', hr: 0.35 });
    b.box('accent', 'chest', [0, 0.78, 0.23], [0.3, 0.22, 0.05]);
    b.box('glow', 'chest', [0, 0.8, 0.265], [0.18, 0.1, 0.02]);
    b.box('skin2', 'head', [-0.37, 1.26, 0], [0.07, 0.2, 0.16]);
    b.box('skin2', 'head', [0.37, 1.26, 0], [0.07, 0.2, 0.16]);
    b.ball('metal', 'head', [-0.37, 1.26, 0.04], 0.05);
    b.ball('metal', 'head', [0.37, 1.26, 0.04], 0.05);
    b.box('skin2', 'aux2', [0, 1.6, 0], [0.5, 0.05, 0.4]);
    if (v.antenna) {
      b.cyl('metal', 'aux2', [0, 1.6, 0], [0, 1.82, 0], 0.03);
      b.ball('hair', 'aux2', [0, 1.87, 0], 0.08);
    }
    if (v.glasses === 'goggles') { b.torus('dark', 'head', [-0.12, 1.3, 0.32], 0.08, 0.02); b.torus('dark', 'head', [0.12, 1.3, 0.32], 0.08, 0.02); }
    // Nagelkanone: dicker Arm mit Magazin und Lauf nach vorn
    b.box('metal', 'handR', [0.5, 0.5, 0.26], [0.22, 0.24, 0.52]);
    b.box('dark', 'handR', [0.5, 0.38, 0.24], [0.13, 0.16, 0.22]);
    b.cyl('dark', 'handR', [0.5, 0.5, 0.5], [0.5, 0.5, 1.0], 0.07);
    b.ball('glow', 'handR', [0.5, 0.5, 1.02], 0.08);
    if (v.weapon === 'drill') b.lathe('metal', 'handR', [[0.02, 0.0], [0.11, 0.1], [0.0, 0.42]], [0.5, 0.5, 1.0], [Math.PI / 2, 0, 0], 10);
    // Schraubenschluessel in der linken Hand
    b.cyl('metal', 'handL', [-0.44, 0.44, 0.12], [-0.44, 0.44, 0.7], 0.05);
    b.box('metal', 'handL', [-0.44, 0.44, 0.78], [0.18, 0.2, 0.12]);
    b.box('dark', 'handL', [-0.44, 0.44, 0.84], [0.08, 0.08, 0.04]);
  };

  /* Brumm: Baer-Boxer - runde Ohren, Schnauze, grosse rote Handschuhe */
  BUILDERS.brumm = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'main', pants: 'main', shoe: 'dark', hand: 'accent', hL: 0.2, hR: 0.2, hr: 0.4,
      torso: [0.34, 0.28, 0.28], armR: 0.13, legR: 0.14, shoeSz: [0.17, 0.11, 0.22], headM: 'skin' });
    b.ball('skin2', 'chest', [0, 0.7, 0.2], 1, [0.24, 0.22, 0.15]);
    b.box('metal', 'chest', [0, 0.56, 0.3], [0.26, 0.1, 0.05]);
    b.ball('skin', 'head', [-0.28, 1.62, 0], 0.14);
    b.ball('skin', 'head', [0.28, 1.62, 0], 0.14);
    b.ball('skin2', 'head', [-0.28, 1.62, 0.05], 0.075);
    b.ball('skin2', 'head', [0.28, 1.62, 0.05], 0.075);
    b.ball('skin2', 'head', [0, 1.02, 0.32], 1, [0.2, 0.13, 0.14]);
    b.ball('dark', 'head', [0, 1.1, 0.43], 0.05);
    if (v.hat === 'beanie') {
      b.dome('hair', 'head', [0, 1.36, -0.02], 0.39, [1, 0.6, 1.02], 14, true);
      b.torus('accent', 'head', [0, 1.4, 0], 0.37, 0.05, [Math.PI / 2, 0, 0]);
      b.ball('accent', 'aux2', [0, 1.86, 0], 0.1);
    }
    if (v.glasses === 'shades') { b.ball('dark', 'head', [-0.13, 1.3, 0.36], 1, [0.1, 0.06, 0.04]); b.ball('dark', 'head', [0.13, 1.3, 0.36], 1, [0.1, 0.06, 0.04]); }
    b.torus('hair', 'head', [0, 1.6, 0], 0.22, 0.05, [Math.PI / 2, 0, 0]);
  };

  /* Pyra: Feueralchemistin - loderndes Flammenhaar, Robe, brodelnder Riesenkolben */
  BUILDERS.pyra = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'main', pants: 'dark', shoe: 'dark', torso: [0.25, 0.23, 0.2], armR: 0.09 });
    b.lathe('main', 'hips', [[0.3, 0.36], [0.27, 0.5], [0.22, 0.6]], [0, 0, 0], null, 14);
    b.torus('accent', 'hips', [0, 0.38, 0], 0.3, 0.03, [Math.PI / 2, 0, 0]);
    b.torus('dark', 'chest', [0, 0.6, 0], 0.25, 0.03, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const a = -0.7 + i * 0.7;
      b.lathe('glow', 'hips', [[0.0, 0.56], [0.04, 0.6], [0.05, 0.68], [0.0, 0.72]], [Math.sin(a) * 0.25, 0, Math.cos(a) * 0.25], null, 8);
    }
    // Flammenhaar: fuenf lodernde Zungen von der Schaedeldecke
    const tips = [[-0.36, 1.82, -0.2], [-0.14, 1.98, -0.12], [0.06, 2.0, -0.08], [0.25, 1.9, -0.06], [0.4, 1.74, 0.0]];
    tips.forEach((t, i) => {
      const xb = (i - 2) * 0.1;
      b.taper('hair', 'aux2', [xb, 1.48, -0.06], t, 0.13, 0.02, 7);
      b.taper('accent', 'aux2', [t[0] * 0.8, t[1] * 0.92, t[2] * 0.8], t, 0.04, 0.005, 5);
    });
    tuft(b, 'hair', 'head', [0, 1.4, -0.05], 0.36, [1, 0.7, 1.0]);
    if (v.hat === 'witch') {
      b.lathe('dark', 'aux2', [[0.4, 1.46], [0.3, 1.5], [0.18, 1.8], [0.0, 2.0]], [0, 0, 0], null, 16);
      b.torus('main', 'aux2', [0, 1.46, 0], 0.4, 0.05, [Math.PI / 2, 0, 0]);
    }
    if (v.glasses === 'goggles') { b.torus('metal', 'head', [-0.13, 1.3, 0.34], 0.09, 0.025); b.torus('metal', 'head', [0.13, 1.3, 0.34], 0.09, 0.025); }
    // Riesenkolben in der rechten Hand
    b.lathe('glow', 'handR', [[0.0, 0.0], [0.17, 0.05], [0.22, 0.2], [0.16, 0.34], [0.06, 0.4], [0.05, 0.46], [0.0, 0.48]], [0.5, 0.3, 0.14], null, 14);
    b.cyl('metal', 'handR', [0.5, 0.78, 0.14], [0.5, 0.92, 0.14], 0.06);
    b.ball('accent', 'handR', [0.5, 0.82, 0.14], 0.07);
  };

  /* Knolle: Ruebenbarde - rosa-weisser Ruebenkoerper, Blattschopf, grosse Laute */
  BUILDERS.knolle = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'main', pants: 'dark', shoe: 'dark', hand: 'skin', torso: [0.3, 0.3, 0.27], torsoC: [0, 0.72, 0], armR: 0.09, legR: 0.1 });
    b.ball('skin2', 'chest', [0, 0.5, 0.03], 1, [0.3, 0.2, 0.27]);                        // weisse Rueben-Unterseite
    b.taper('skin2', 'hips', [0, 0.36, -0.12], [0, 0.04, -0.26], 0.05, 0.01, 6);          // Wurzel
    b.torus('accent', 'chest', [0, 0.46, 0], 0.3, 0.03, [Math.PI / 2, 0, 0]);
    // Blattschopf: fuenf grosse Blaetter, nach hinten geneigt
    const leaves = [[-0.5, -0.45, -0.38], [-0.25, -0.12, -0.22], [0, 0, -0.1], [0.25, 0.12, -0.22], [0.5, 0.45, -0.38]];
    leaves.forEach(l => {
      const leaf = P.leafShape(0.55, 0.15);
      b.shape('hair', 'aux2', leaf, 0.03, [0, 1.55, -0.04], [-0.42, l[0] * 0.5, -l[2] * 1.4 + l[0] * 0.2], [1, 1, 1], 0.004);
    });
    if (v.hat === 'beret') b.dome('accent', 'head', [0.06, 1.46, 0.02], 0.3, [1.05, 0.3, 1.0], 14, true);
    if (v.glasses === 'round') { b.torus('dark', 'head', [-0.13, 1.3, 0.34], 0.08, 0.02); b.torus('dark', 'head', [0.13, 1.3, 0.34], 0.08, 0.02); }
    // Grosse Laute in der linken Hand
    b.ball('metal', 'handL', [-0.64, 0.6, 0.14], 1, [0.3, 0.36, 0.09]);
    b.cyl('dark', 'handL', [-0.64, 0.72, 0.14], [-0.5, 1.22, 0.14], 0.045);
    b.box('dark', 'handL', [-0.5, 1.28, 0.14], [0.12, 0.2, 0.05]);
    b.torus('dark', 'handL', [-0.64, 0.62, 0.23], 0.08, 0.02);
  };

  /* Tuefti: Erfinderin - Stirnbrille, Werkzeugrucksack mit Antenne, wuchtige Funkenkanone */
  BUILDERS.tuefti = function (b, p, v) {
    humanoid(b, { bodyM: 'accent', sleeve: 'accent', pants: 'main', shoe: 'dark', torso: [0.27, 0.23, 0.21] });
    b.box('main', 'chest', [0, 0.78, 0.22], [0.3, 0.24, 0.05]);
    b.box('dark', 'chest', [-0.14, 0.92, 0.2], [0.05, 0.1, 0.04]);
    b.box('dark', 'chest', [0.14, 0.92, 0.2], [0.05, 0.1, 0.04]);
    tuft(b, 'hair', 'head', [0, 1.34, -0.03], 0.36, [1.02, 0.85, 1.02]);
    tuft(b, 'hair', 'aux2', [0, 1.5, -0.14], 0.17, [1, 0.9, 1]);
    tuft(b, 'hair', 'head', [0.06, 1.44, 0.2], 0.14, [1.5, 0.5, 0.9], [0.4, 0, 0]);
    if (v.hat === 'cap') { b.dome('accent', 'head', [0, 1.36, 0], 0.37, [1.02, 0.42, 1.04], 14, true); b.box('accent', 'head', [0, 1.36, 0.34], [0.36, 0.04, 0.22]); }
    if (v.goggles) {
      b.torus('dark', 'head', [0, 1.46, 0], 0.37, 0.035, [Math.PI / 2, 0, 0]);
      b.ball('accent', 'head', [-0.14, 1.47, 0.35], 1, [0.12, 0.11, 0.06]);
      b.ball('accent', 'head', [0.14, 1.47, 0.35], 1, [0.12, 0.11, 0.06]);
    }
    if (v.backpack === 'tank') {
      b.cyl('accent', 'aux', [0, 0.52, -0.34], [0, 1.1, -0.34], 0.22, 10);
      b.box('dark', 'aux', [0, 0.92, -0.42], [0.14, 0.22, 0.06]);
    } else {
      b.box('metal', 'aux', [0, 0.82, -0.32], [0.52, 0.5, 0.26]);
      b.box('dark', 'aux', [0, 0.82, -0.46], [0.36, 0.36, 0.04]);
      b.cyl('dark', 'aux', [0.14, 1.06, -0.32], [0.14, 1.4, -0.4], 0.025);
      b.ball('glow', 'aux', [0.14, 1.42, -0.4], 0.06);
    }
    // Wuchtige Funkenkanone (rechte Hand): Gehaeuse, Lauf, Muendung
    b.box('metal', 'handR', [0.5, 0.52, 0.28], [0.32, 0.32, 0.5]);
    b.box('dark', 'handR', [0.5, 0.34, 0.22], [0.12, 0.2, 0.14]);
    b.cyl('dark', 'handR', [0.5, 0.52, 0.55], [0.5, 0.52, 1.02], 0.11);
    b.ball('glow', 'handR', [0.5, 0.52, 1.06], 0.14);
    b.torus('glow', 'handR', [0.5, 0.52, 0.62], 0.13, 0.025);
    if (v.cannon === 'gold') b.box('glow', 'handR', [0.5, 0.52, 0.4], [0.36, 0.1, 0.36]);
  };

  /* Frostine: Eisprinzessin - Eiskrone, grosse Eislanze, langer Haarvorhang, Umhang mit Fellkragen */
  BUILDERS.frostine = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'main', pants: 'main', shoe: 'dark', armR: 0.09, legR: 0.1, hR: 0.12, hL: 0.12 });
    b.lathe('main', 'hips', [[0.2, 0.2], [0.3, 0.36], [0.34, 0.5], [0.24, 0.58]], [0, 0, 0], null, 16);
    b.torus('accent', 'hips', [0, 0.22, 0], 0.32, 0.03, [Math.PI / 2, 0, 0]);
    b.shape('main', 'aux', P.capeShape(0.8, 0.86, 0.05), 0.03, [0, 0.9, -0.2], [0.03, 0, 0]);
    for (let i = 0; i < 9; i++) {                                                             // Fellkragen
      const a = i / 9 * Math.PI * 2;
      b.ball('accent', 'chest', [Math.sin(a) * 0.26, 0.92, Math.cos(a) * 0.22], 0.08, [1, 0.9, 1]);
    }
    tuft(b, 'hair', 'head', [0, 1.34, -0.03], 0.37, [1, 0.85, 1.02]);
    tuft(b, 'hair', 'head', [0.1, 1.42, 0.2], 0.16, [1.4, 0.5, 0.9], [0.3, 0, -0.3]);
    for (const sx of [-1, 1]) {
      b.taper('hair', 'head', [sx * 0.31, 1.22, 0.02], [sx * 0.36, 0.7, 0.06], 0.11, 0.06, 8);
      b.ball('accent', 'head', [sx * 0.36, 0.66, 0.06], 0.08);
    }
    for (const x of [-0.14, 0.14]) b.taper('hair', 'head', [x, 1.16, -0.28], [x, 0.56, -0.34], 0.1, 0.05, 7);
    // Eiskrone mit hohen Zacken
    b.torus('accent', 'aux2', [0, 1.6, 0], 0.33, 0.03, [Math.PI / 2, 0, 0]);
    const n = v.crown === 'tall' ? 5 : 4, h = v.crown === 'tall' ? 0.42 : 0.3;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + 0.3;
      const x = Math.sin(a) * 0.3, z = Math.cos(a) * 0.3;
      b.taper('glow', 'aux2', [x, 1.58, z], [x * 1.1, 1.6 + h, z * 1.1], 0.07, 0.01, 6);
    }
    // Riesige Eislanze, nach vorn gerichtet
    b.cyl('metal', 'handR', [0.44, 0.5, 0.1], [0.44, 0.5, 1.38], 0.045);
    b.lathe('glow', 'handR', [[0.0, 0.0], [0.13, 0.08], [0.22, 0.2], [0.13, 0.34], [0.0, 0.44]], [0.44, 0.5, 1.36], [Math.PI / 2, 0, 0], 8);
    b.torus('metal', 'handR', [0.44, 0.5, 0.36], 0.09, 0.02, [Math.PI / 2, 0, 0]);
    if (v.lance === 'rose') b.cyl('accent', 'handR', [0.44, 0.5, 0.12], [0.44, 0.5, 0.32], 0.052);
  };

  /* Zack: Schattenkurier - spitze Kapuze mit Gesichtsschatten, gruene Augen, Halstuch, Kuriertasche, zwei Klingen */
  BUILDERS.zack = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'main', pants: 'dark', shoe: 'dark', torso: [0.25, 0.22, 0.2], armR: 0.09, legR: 0.1, hr: 0.35, hL: 0.12, hR: 0.12 });
    // Spitze Kapuze, nach hinten versetzt, damit das Gesicht vorn frei bleibt
    b.lathe('hair', 'aux2', [[0.36, 1.1], [0.37, 1.28], [0.3, 1.5], [0.18, 1.7], [0.0, 1.95]], [0, 0, -0.16], null, 16);
    b.ball('hair', 'head', [0, 1.4, 0.22], 1, [0.3, 0.14, 0.14]);                          // Schatten auf der Stirn
    b.torus('accent', 'chest', [0, 0.96, 0], 0.2, 0.05, [Math.PI / 2, 0, 0]);             // Halstuch
    b.box('accent', 'chest', [0.14, 0.72, 0.22], [0.1, 0.38, 0.04], [0, 0, 0.2]);
    if (v.mask) b.ball('dark', 'head', [0, 1.12, 0.3], 1, [0.22, 0.09, 0.12]);
    // Kuriertasche quer ueber die Brust mit Riemen
    b.taper('accent', 'chest', [-0.26, 1.0, 0.16], [0.24, 0.5, 0.2], 0.035, 0.035, 6);
    b.box('dark', 'hips', [0.26, 0.6, 0.22], [0.34, 0.26, 0.16], [0, 0, -0.5]);
    b.box('accent', 'hips', [0.26, 0.68, 0.22], [0.36, 0.05, 0.17], [0, 0, -0.5]);
    // Zwei lange leuchtende Klingen
    b.box('metal', 'handL', [-0.44, 0.36, 0.1], [0.08, 0.1, 0.16]);
    b.box('metal', 'handR', [0.44, 0.36, 0.1], [0.08, 0.1, 0.16]);
    b.box('glow', 'handL', [-0.46, 0.3, 0.62], [0.07, 0.03, 1.0], [0.2, 0, 0]);
    b.box('glow', 'handR', [0.46, 0.3, 0.62], [0.07, 0.03, 1.0], [0.2, 0, 0]);
  };

  /* Donna Donner: Wetterfee - Wolkenfrisur mit Blitzen, langes Blitzgewehr */
  BUILDERS.donna = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'main', pants: 'dark', shoe: 'dark', torso: [0.25, 0.23, 0.2] });
    b.lathe('main', 'hips', [[0.2, 0.5], [0.28, 0.4], [0.32, 0.24]], [0, 0, 0], null, 16);
    b.torus('accent', 'hips', [0, 0.24, 0], 0.31, 0.03, [Math.PI / 2, 0, 0]);
    b.dome('hair', 'head', [0, 1.36, -0.04], 0.36, [1.02, 0.8, 1.02], 14, true);
    // Wolkenfrisur: weiche Buesche
    b.ball('hair', 'aux2', [0, 1.6, 0.0], 0.2);
    b.ball('hair', 'aux2', [-0.2, 1.52, 0.02], 0.17);
    b.ball('hair', 'aux2', [0.2, 1.52, 0.02], 0.17);
    b.ball('hair', 'aux2', [-0.1, 1.7, 0.06], 0.14);
    b.ball('hair', 'aux2', [0.12, 1.72, 0.04], 0.14);
    b.ball('hair', 'head', [-0.34, 1.3, -0.05], 0.14);
    b.ball('hair', 'head', [0.34, 1.3, -0.05], 0.14);
    b.ball('hair', 'aux', [0, 1.3, -0.32], 0.22);
    if (v.cloud === 'storm') {
      b.shape('accent', 'aux2', boltShape(), 0.025, [-0.42, 1.56, 0.1], [0, 0, -0.3], [1.4, 1.4, 1], 0.0);
      b.shape('accent', 'aux2', boltShape(), 0.025, [0.42, 1.6, 0.06], [0, 0, 0.3], [1.4, 1.4, 1], 0.0);
    }
    if (v.cloud === 'sun') b.torus('accent', 'aux2', [0, 1.6, 0], 0.3, 0.025, [Math.PI / 2, 0, 0]);
    // Langes Blitzgewehr quer nach vorn, Zielfernrohr und Muendung leuchtend
    b.box(v.rifle === 'gold' ? 'metal' : 'metal', 'handR', [0.44, 0.5, 0.62], [0.11, 0.13, 1.3]);
    b.box('dark', 'handR', [0.44, 0.61, 0.66], [0.08, 0.09, 0.34]);
    b.box('dark', 'handR', [0.44, 0.42, 0.2], [0.12, 0.2, 0.2]);
    b.torus('accent', 'handR', [0.44, 0.5, 0.92], 0.1, 0.025);
    b.torus('accent', 'handR', [0.44, 0.5, 0.52], 0.1, 0.025);
    b.ball('glow', 'handR', [0.44, 0.5, 1.3], 0.08);
  };

  /* Kaept'n Kralle: Krabbe - breiter Panzer, Stielaugen, drei Beine je Seite, riesige Schere, Kanone, Piratenhut */
  BUILDERS.kralle = function (b, p, v) {
    humanoid(b, { bodyM: 'main', sleeve: 'skin', armsSkin: true, pants: 'skin', shoe: 'dark', hand: 'skin', hL: 0.25, hR: 0.13,
      torso: [0.36, 0.16, 0.3], torsoC: [0, 0.7, 0], armR: 0.085, legR: 0.07, shoeSz: [0.08, 0.06, 0.1], headM: 'skin', hr: 0.34 });
    b.ball('skin2', 'chest', [0, 0.6, 0.12], 1, [0.3, 0.1, 0.18]);
    for (const sx of [-1, 1]) for (const z of [-0.14, 0, 0.14]) {
      b.taper('skin', 'hips', [sx * 0.22, 0.58, z], [sx * 0.44, 0.12, z], 0.05, 0.03, 6);
      b.ball('dark', 'hips', [sx * 0.44, 0.1, z], 0.045);
    }
    // Stielaugen auf dem Kopf
    for (const sx of [-1, 1]) {
      b.taper('skin', 'aux2', [sx * 0.14, 1.54, 0.12], [sx * 0.16, 1.78, 0.18], 0.04, 0.03, 6);
      b.ball('white', 'aux2', [sx * 0.16, 1.8, 0.2], 0.09);
      b.ball('dark', 'aux2', [sx * 0.16, 1.8, 0.28], 0.045);
    }
    // Eine riesige Schere links
    b.ball('skin', 'handL', [-0.62, 0.42, 0.14], 1, [0.2, 0.13, 0.26]);
    b.cone('skin', 'handL', [-0.7, 0.42, 0.34], [-0.9, 0.4, 0.5], 0.12, 0.03);
    b.cone('skin', 'handL', [-0.5, 0.42, 0.36], [-0.7, 0.4, 0.58], 0.11, 0.03);
    // Kanonenarm rechts
    b.box('metal', 'handR', [0.5, 0.48, 0.24], [0.24, 0.24, 0.36]);
    b.cyl('dark', 'handR', [0.5, 0.48, 0.42], [0.5, 0.48, 1.0], 0.09);
    b.torus('metal', 'handR', [0.5, 0.48, 0.98], 0.1, 0.025);
    if (v.cannon === 'gold') b.ball('glow', 'handR', [0.5, 0.48, 1.0], 0.06);
    // Piratenhut mit Totenkopf (oder Dreispitz)
    if (v.hat === 'tricorn') {
      b.lathe('dark', 'aux2', [[0.26, 1.42], [0.32, 1.52], [0.22, 1.64], [0.0, 1.7]], [0, 0, 0], null, 12);
      b.torus('dark', 'aux2', [0, 1.5, 0], 0.4, 0.05, [Math.PI / 2, 0, 0]);
      b.box('accent', 'aux2', [0, 1.5, 0.12], [0.14, 0.05, 0.22]);
    } else {
      b.lathe('dark', 'aux2', [[0.3, 1.42], [0.34, 1.5], [0.26, 1.6], [0.0, 1.66]], [0, 0, 0], null, 12);
      b.torus('dark', 'aux2', [0, 1.48, 0], 0.4, 0.045, [Math.PI / 2, 0, 0]);
      b.ball('white', 'aux2', [0, 1.54, 0.3], 0.07, [1, 1, 0.8]);
    }
    if (v.glasses === 'eyepatch') b.ball('dark', 'aux2', [-0.16, 1.8, 0.27], 0.1);
  };

  /* Form der Figur zusammensetzen: Atlas-Textur und Kopfradius kommen aus dem Kaempfer */
  M.build = function (brawlerId, skinId, detail) {
    const skins = KA.SKINS[brawlerId] || [];
    const skin = skins.find(s => s.id === skinId) || skins[0] || { palette: {}, variant: {} };
    const p = skin.palette, v = skin.variant || {};
    const f = detail || 1;
    const H = M.HEIGHT[brawlerId] || 1.6;
    const s = H / 1.6;
    const b = new P.Builder(s, f);
    (BUILDERS[brawlerId] || BUILDERS.vega)(b, p, v);
    const main = b.finish();
    const fb = P.buildFace(s, f, M.HEADR[brawlerId] || HR);
    return { main, face: fb, height: H, scale: s, palette: p, variant: v, triangles: b.triangles() };
  };

  /* ---------- Tuefti-Geschuetz (Schraubgeschuetz) ---------- */
  M.turret = function (skinId, detail) {
    const skins = KA.SKINS.tuefti || [];
    const skin = skins.find(s => s.id === skinId) || skins[0] || { palette: {}, variant: {} };
    const p = skin.palette;
    const f = detail || 1;
    const s = 0.62;
    const base = new P.Builder(s, f);
    base.cyl('dark', 'hips', [0, 0, 0], [0, 0.16, 0], 0.42, 12);
    base.cyl('accent', 'hips', [0, 0.16, 0], [0, 0.22, 0], 0.36, 12);
    base.cyl('metal', 'hips', [0, 0.22, 0], [0, 0.55, 0], 0.12, 8);
    const bb = base.finish();
    const head = new P.Builder(s, f);
    head.box('main', 'hips', [0, 0.72, 0], [0.5, 0.3, 0.46]);
    head.box('accent', 'hips', [0, 0.9, 0], [0.34, 0.12, 0.36]);
    head.cyl('metal', 'hips', [0, 0.72, 0.2], [0, 0.72, 0.78], 0.07, 10);
    head.ball('glow', 'hips', [0, 0.72, 0.82], 0.1);
    if (skin.id === 'turbo') head.box('glow', 'hips', [0, 0.72, 0.24], [0.3, 0.07, 0.03]);
    const hd = head.finish();
    return { base: bb, head: hd, palette: p, height: 0.95 * s, scale: s };
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
