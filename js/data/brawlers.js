/* Krawall Arena - Datenblaetter aller Kaempfer (Werte fuer Power-Level 1).
 * Einheiten: 1 Kachel = 1 Welt-Einheit, Zeit in Sekunden, Winkel in Grad.
 * Skalierung: hp und jeder Schaden/Heilung * KA.levelMul(level).
 * Besitzer der Datei: Engine-Agent (H1). Neue Felder immer in docs/ARCHITECTURE.md nachtragen. */
(function (root) {
  'use strict';
  const KA = root.KA;

  KA.MAX_LEVEL = 11;
  KA.GADGET_LEVEL = 3;   // ab diesem Power-Level ist das Gadget nutzbar
  KA.STAR_LEVEL = 7;     // ab diesem Power-Level ist die Sternkraft aktiv
  KA.levelMul = lvl => 1 + 0.05 * (KA.util.clamp(lvl | 0, 1, KA.MAX_LEVEL) - 1);

  KA.RARITIES = {
    starter:   { id: 'starter',   name: 'Starter',       color: '#8fd3ff', order: 0 },
    rare:      { id: 'rare',      name: 'Selten',        color: '#4be36a', order: 1 },
    superrare: { id: 'superrare', name: 'Super-Selten',  color: '#3f8dff', order: 2 },
    epic:      { id: 'epic',      name: 'Episch',        color: '#c04bff', order: 3 },
    mythic:    { id: 'mythic',    name: 'Mythisch',      color: '#ff3d5e', order: 4 },
    legendary: { id: 'legendary', name: 'Legendär',      color: '#ffd21f', order: 5 }
  };

  KA.BRAWLERS = {
    vega: {
      id: 'vega', name: 'Vega', title: 'Sternenjägerin', role: 'Schaden', rarity: 'starter',
      color: '#7a4dff', color2: '#ffcf3a',
      desc: 'Aus der Nähe verteilt Vega eine volle Ladung Sternenstaub. Ihr Super räumt Gegner und Mauern aus dem Weg.',
      hp: 3900, speed: 2.55, radius: 0.42,
      attack: { kind: 'spread', name: 'Sternenschrot', desc: 'Ein Fächer aus fünf Sternsplittern. Je näher, desto härter.', damage: 350, count: 5, spread: 30, range: 7.2, projSpeed: 12, projRadius: 0.2, reload: 1.5, cooldown: 0.35, charge: 0.1, style: 'star' },
      super: { kind: 'blast', name: 'Supernova', desc: 'Neun schwere Splitter schleudern Gegner zurück und zertrümmern Deckung.', damage: 310, count: 9, spread: 44, range: 7.8, projSpeed: 13, projRadius: 0.26, knockback: 2.6, breaksWalls: true, charge: 0.05, style: 'starBig' },
      gadget: { kind: 'dash', name: 'Kometenschritt', desc: 'Vega saust ein Stück nach vorn.', uses: 3, cd: 5, dist: 3 },
      star: { kind: 'superSlow', name: 'Schwerkraftfalle', desc: 'Vom Super getroffene Gegner sind 2,5 s verlangsamt.', slow: 0.4, time: 2.5 }
    },
    bolzen: {
      id: 'bolzen', name: 'Bolzen', title: 'Schrauber-Bot', role: 'Scharfschütze', rarity: 'rare',
      color: '#ff8a1f', color2: '#4a5568',
      desc: 'Ein Werkstattroboter mit Dauerfeuer. Wer stillsteht, wird vernagelt.',
      hp: 6500, speed: 2.55, radius: 0.42,
      attack: { kind: 'burst', name: 'Nagelsalve', desc: 'Sechs schnelle Nägel in gerader Linie.', damage: 190, count: 6, interval: 0.065, range: 9.2, projSpeed: 16, projRadius: 0.16, reload: 1.7, cooldown: 0.65, charge: 0.05, style: 'nail' },
      super: { kind: 'barrage', name: 'Bohrsturm', desc: 'Zwölf Bohrer durchschlagen Gegner und Mauern.', damage: 140, count: 12, interval: 0.06, range: 11, projSpeed: 17, projRadius: 0.2, pierce: true, breaksWalls: true, charge: 0.02, style: 'drill' },
      gadget: { kind: 'reload', name: 'Schnelllader', desc: 'Füllt sofort die ganze Munition auf.', uses: 3, cd: 6 },
      star: { kind: 'speed', name: 'Geölte Gelenke', desc: 'Bolzen läuft dauerhaft 12 % schneller.', mul: 1.12 }
    },
    brumm: {
      id: 'brumm', name: 'Brumm', title: 'Bären-Boxer', role: 'Tank', rarity: 'rare',
      color: '#a5673f', color2: '#ff4040',
      desc: 'Dickes Fell, dicke Handschuhe. Brumm springt mitten ins Getümmel.',
      hp: 5900, speed: 2.8, radius: 0.5,
      attack: { kind: 'melee', name: 'Tatzenhagel', desc: 'Vier Schläge auf kurze Distanz.', damage: 390, count: 4, interval: 0.09, range: 2.9, width: 1.1, reload: 0.95, cooldown: 0.45, charge: 0.08, style: 'punch' },
      super: { kind: 'leap', name: 'Bärenbombe', desc: 'Springt über Mauern und kracht auf den Zielort.', damage: 790, range: 9, radius: 2.4, time: 0.95, knockback: 1.8, breaksWalls: true, charge: 0.12, style: 'slam' },
      gadget: { kind: 'shield', name: 'Dickes Fell', desc: '3 s lang 45 % weniger Schaden.', uses: 3, cd: 7, reduce: 0.45, time: 3 },
      star: { kind: 'lowHpArmor', name: 'Letztes Gebrüll', desc: 'Unter 40 % Leben 30 % weniger Schaden.', below: 0.4, reduce: 0.3 }
    },
    pyra: {
      id: 'pyra', name: 'Pyra', title: 'Feueralchemistin', role: 'Werferin', rarity: 'superrare',
      color: '#ff5a2a', color2: '#ffd23a',
      desc: 'Wirft brodelnde Kolben über Mauern und lässt den Boden brennen.',
      hp: 3400, speed: 2.5, radius: 0.42,
      attack: { kind: 'lob', name: 'Glutkolben', desc: 'Fliegt über Mauern und hinterlässt eine Feuerpfütze.', damage: 520, range: 7.6, radius: 1.35, flight: 0.85, puddle: { time: 1.6, tick: 0.4, dps: 340 }, reload: 1.9, cooldown: 0.5, charge: 0.22, style: 'flask' },
      super: { kind: 'rain', name: 'Glutregen', desc: 'Fünf Kolben prasseln auf ein großes Gebiet.', damage: 530, count: 5, range: 8.6, radius: 1.5, scatter: 2.1, flight: 1.0, puddle: { time: 2.4, tick: 0.4, dps: 360 }, charge: 0.05, style: 'flaskBig' },
      gadget: { kind: 'knock', name: 'Stichflamme', desc: 'Stößt alle nahen Gegner weg.', uses: 3, cd: 6, radius: 3.4, knockback: 3.2, damage: 300 },
      star: { kind: 'burnLonger', name: 'Zähe Glut', desc: 'Feuerpfützen brennen 1 s länger.', time: 1 }
    },
    knolle: {
      id: 'knolle', name: 'Knolle', title: 'Rübenbarde', role: 'Unterstützung', rarity: 'superrare',
      color: '#58c23c', color2: '#f06fae',
      desc: 'Spielt auf der Blattlaute. Schmerzt den Gegnern in den Ohren und heilt das Team.',
      hp: 4400, speed: 2.55, radius: 0.44,
      attack: { kind: 'wave', name: 'Schiefer Akkord', desc: 'Breite Klangwelle, trifft alle Gegner auf dem Weg.', damage: 760, range: 7, width: 1.3, widthEnd: 2.8, projSpeed: 10, reload: 1.6, cooldown: 0.5, charge: 0.18, style: 'note' },
      super: { kind: 'healwave', name: 'Erntelied', desc: 'Riesige Welle, die Verbündete und Knolle selbst heilt.', heal: 2100, range: 9.5, width: 2.4, widthEnd: 5, projSpeed: 11, charge: 0, style: 'harvest' },
      gadget: { kind: 'healzone', name: 'Kräuterbeet', desc: 'Pflanzt ein Beet, das 5 s lang heilt.', uses: 3, cd: 8, radius: 2.6, time: 5, hps: 420 },
      star: { kind: 'healDamage', name: 'Bittere Ernte', desc: 'Das Super fügt Gegnern zusätzlich 800 Schaden zu.', damage: 800 }
    },
    frostine: {
      id: 'frostine', name: 'Frostine', title: 'Eisprinzessin a. D.', role: 'Kontrolle', rarity: 'epic',
      color: '#53d8ff', color2: '#e9fbff',
      desc: 'Ihre Eislanzen durchbohren ganze Reihen und bremsen jeden aus.',
      hp: 4100, speed: 2.55, radius: 0.42,
      attack: { kind: 'pierce', name: 'Eislanze', desc: 'Durchdringt Gegner und verlangsamt sie.', damage: 920, range: 8.6, projSpeed: 12, projRadius: 0.24, slow: 0.35, slowTime: 1.1, reload: 1.8, cooldown: 0.45, charge: 0.2, style: 'ice' },
      super: { kind: 'freezezone', name: 'Blitzeis', desc: 'Friert Gegner im Zielgebiet ein, danach bleibt eine Eisfläche.', damage: 450, range: 7.4, radius: 3, flight: 0.6, stun: 1.1, zoneTime: 4, slow: 0.4, charge: 0.05, style: 'frost' },
      gadget: { kind: 'iceblock', name: 'Eisblock', desc: '1,5 s unverwundbar und 1.000 Heilung, aber unbeweglich.', uses: 3, cd: 9, time: 1.5, heal: 1000 },
      star: { kind: 'regen', name: 'Kühler Kopf', desc: 'Natürliche Heilung ist 60 % stärker.', mul: 1.6 }
    },
    zack: {
      id: 'zack', name: 'Zack', title: 'Schattenkurier', role: 'Assassine', rarity: 'epic',
      color: '#23263a', color2: '#27f5a4',
      desc: 'Liefert schneller als erlaubt. Zack flitzt durch Gegner hindurch.',
      hp: 4800, speed: 2.8, radius: 0.4,
      attack: { kind: 'dash', name: 'Eilzustellung', desc: 'Sprintet vorwärts und trifft alle auf der Strecke.', damage: 1120, range: 2.9, width: 1.0, dashTime: 0.17, reload: 2.1, cooldown: 0.55, charge: 0.25, style: 'slash' },
      super: { kind: 'cloak', name: 'Unsichtbare Fracht', desc: '5 s unsichtbar und schneller. Der erste Treffer danach sitzt um die Hälfte härter.', time: 5, speedMul: 1.25, nextDamageMul: 1.5, revealRange: 2, charge: 0, style: 'smoke' },
      gadget: { kind: 'spin', name: 'Wirbelklinge', desc: 'Trifft alle nahen Gegner und heilt Zack um denselben Wert.', uses: 3, cd: 6, radius: 2.1, damage: 600 },
      star: { kind: 'killHeal', name: 'Trinkgeld', desc: 'Besiegt Zack jemanden, heilt er 1.600.', heal: 1600 }
    },
    tuefti: {
      id: 'tuefti', name: 'Tüfti', title: 'Geniale Erfinderin', role: 'Schaden', rarity: 'superrare',
      color: '#ff4fa0', color2: '#38d0c8',
      desc: 'Ihre Funkenkugeln springen von Gegner zu Gegner. Ihr Geschütz macht den Rest.',
      hp: 4800, speed: 2.55, radius: 0.42,
      attack: { kind: 'bounce', name: 'Funkenkugel', desc: 'Springt auf bis zu zwei weitere Gegner über.', damage: 640, range: 8.6, projSpeed: 11, projRadius: 0.24, bounces: 2, bounceRange: 4.5, reload: 1.8, cooldown: 0.45, charge: 0.2, style: 'spark' },
      super: { kind: 'turret', name: 'Schraubgeschütz', desc: 'Stellt ein Geschütz auf, das Gegner automatisch beschießt.', range: 4.5, hp: 4300, damage: 150, rate: 0.32, turretRange: 8, projSpeed: 14, projRadius: 0.14, charge: 0.02, style: 'turret' },
      gadget: { kind: 'overclock', name: 'Überspannung', desc: 'Geschütz wird voll repariert und feuert 5 s doppelt so schnell. Ohne Geschütz: 1 Munition.', uses: 3, cd: 7, time: 5 },
      star: { kind: 'turretHp', name: 'Panzerplatten', desc: 'Das Geschütz hat 50 % mehr Leben.', mul: 1.5 }
    },
    donna: {
      id: 'donna', name: 'Donna Donner', title: 'Wetterfee', role: 'Scharfschützin', rarity: 'mythic',
      color: '#3557ff', color2: '#fff04a',
      desc: 'Ein Blitz, ein Treffer. Je weiter weg das Ziel, desto lauter kracht es.',
      hp: 5700, speed: 2.5, radius: 0.42,
      attack: { kind: 'sniper', name: 'Blitzschlag', desc: 'Schaden steigt mit der Entfernung.', damage: 1240, minDamage: 990, range: 10.4, projSpeed: 19, projRadius: 0.17, reload: 1.7, cooldown: 0.6, charge: 0.34, style: 'bolt' },
      super: { kind: 'strike', name: 'Gewitterfront', desc: 'Drei Blitze schlagen nacheinander im Zielgebiet ein.', damage: 720, count: 3, interval: 0.35, delay: 0.55, range: 12, radius: 1.7, scatter: 1.1, breaksWalls: true, charge: 0.1, style: 'lightning' },
      gadget: { kind: 'speedboost', name: 'Rückenwind', desc: '2,5 s lang 45 % schneller.', uses: 3, cd: 6, mul: 1.45, time: 2.5 },
      star: { kind: 'bushDamage', name: 'Aus heiterem Himmel', desc: 'Angriffe aus dem Gebüsch machen 500 mehr Schaden.', damage: 500 }
    },
    kralle: {
      id: 'kralle', name: 'Käpt\'n Kralle', title: 'Krabbenpirat', role: 'Kämpfer', rarity: 'legendary',
      color: '#e8372c', color2: '#1fb6a6',
      desc: 'Kanone links, Schere rechts. Wer am Haken hängt, geht von Bord.',
      hp: 7900, speed: 2.6, radius: 0.48,
      attack: { kind: 'split', name: 'Kartätsche', desc: 'Die Kugel zerplatzt beim Aufprall in sechs Splitter.', damage: 840, range: 7.8, projSpeed: 11, projRadius: 0.28, splitCount: 6, splitDamage: 340, splitRange: 2.6, splitSpeed: 12, reload: 1.85, cooldown: 0.45, charge: 0.16, splitCharge: 0.05, style: 'cannon' },
      super: { kind: 'hook', name: 'Enterhaken', desc: 'Zieht den ersten Gegner heran und betäubt ihn.', damage: 600, range: 9, projSpeed: 16, projRadius: 0.34, stun: 0.7, charge: 0.2, style: 'hook' },
      gadget: { kind: 'mine', name: 'Pulverfass', desc: 'Legt ein Fass, das bei Berührung explodiert.', uses: 3, cd: 6, damage: 1300, radius: 2, trigger: 1.3, life: 20 },
      star: { kind: 'superShield', name: 'Harte Schale', desc: 'Nach dem Super 3 s lang 30 % weniger Schaden.', reduce: 0.3, time: 3 }
    }
  };

  KA.BRAWLER_ORDER = ['vega', 'bolzen', 'brumm', 'pyra', 'knolle', 'tuefti', 'frostine', 'zack', 'donna', 'kralle'];
})(typeof globalThis !== 'undefined' ? globalThis : window);
