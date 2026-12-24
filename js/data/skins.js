/* Krawall Arena - Skins (Besitzer: H4).
 * KA.SKINS[brawlerId] = [{ id, name, price, palette, variant }, ...]  - je Kaempfer 3 Skins, der erste ist immer 'default'.
 * palette: Farben fuer die Figur (Hex). Schluessel:
 *   skin   Grundfarbe Haut/Fell/Metall      skin2  Zweitfarbe (Ohren, Bauch, Schnauze)
 *   main   Hauptfarbe Kleidung/Koerper      accent Akzentfarbe (Details, Umhang, Muster)
 *   hair   Haare/Hut/Federn                 dark   dunkle Details (Schuhe, Tinte, Gurte)
 *   glow   leuchtende Teile (Waffe, Magie)  metal  Waffen und Metallteile
 * variant: Anbauteile, die sich pro Skin aendern (Hut, Brille, Waffe ...). Werte und Bedeutung
 * sind in js/characters/models.js dokumentiert. price in Juwelen (0 = gratis). */
(function (root) {
  'use strict';
  const KA = root.KA;

  const skin = (id, name, price, palette, variant) => ({ id, name, price, palette, variant: variant || {} });

  KA.SKINS = {
    vega: [
      skin('default', 'Sternenjägerin', 0,
        { skin: '#f5c39a', skin2: '#e8a77c', main: '#7a4dff', accent: '#ffcf3a', hair: '#2b1450', dark: '#1d1033', glow: '#ffe27a', metal: '#c9d3e6' },
        { hat: 'stern', cape: true, weapon: 'default' }),
      skin('nachtstern', 'Nachtstern', 150,
        { skin: '#e9b48e', skin2: '#d89a72', main: '#1f2a6b', accent: '#7ee8ff', hair: '#0b0f2e', dark: '#0a0f24', glow: '#8ff3ff', metal: '#7f8fb8' },
        { hat: 'crown', cape: true, weapon: 'neon' }),
      skin('goldstaub', 'Goldstaub', 300,
        { skin: '#f7cf9f', skin2: '#f0b77f', main: '#f4c430', accent: '#fff3b0', hair: '#7a4a1c', dark: '#4a2e10', glow: '#fff3b0', metal: '#ffd21f' },
        { hat: 'none', cape: false, weapon: 'gold', glasses: 'shades' })
    ],
    bolzen: [
      skin('default', 'Schrauber-Bot', 0,
        { skin: '#9aa7b8', skin2: '#6b7689', main: '#ff8a1f', accent: '#4a5568', hair: '#ff4a4a', dark: '#23272f', glow: '#ffe066', metal: '#d7dde6' },
        { antenna: true, weapon: 'nails' }),
      skin('rostrot', 'Rostrot', 150,
        { skin: '#b07a5a', skin2: '#8a5a40', main: '#d9482b', accent: '#4a5568', hair: '#ffb347', dark: '#2a1a14', glow: '#ff9f40', metal: '#c9b08a' },
        { antenna: true, weapon: 'drill' }),
      skin('goldschraube', 'Goldschraube', 300,
        { skin: '#e4dac0', skin2: '#c9bd9c', main: '#e5b63a', accent: '#7a6a3a', hair: '#fff3b0', dark: '#3a3220', glow: '#fff3b0', metal: '#ffd21f' },
        { antenna: false, weapon: 'gold', glasses: 'goggles' })
    ],
    brumm: [
      skin('default', 'Bären-Boxer', 0,
        { skin: '#a5673f', skin2: '#e9c49c', main: '#3d6fb5', accent: '#ff4040', hair: '#6b3c20', dark: '#2a170c', glow: '#ffb347', metal: '#ffd21f' },
        { gloves: 'red', hat: 'none' }),
      skin('eisbaer', 'Eisbär', 150,
        { skin: '#e6f2ff', skin2: '#ffffff', main: '#2c4f8a', accent: '#ff4040', hair: '#bcd6f0', dark: '#1a2a3a', glow: '#bff4ff', metal: '#cfe3f5' },
        { gloves: 'red', hat: 'beanie' }),
      skin('schwarzbaer', 'Schwarzbär', 300,
        { skin: '#3b2a22', skin2: '#7a5a46', main: '#c9a227', accent: '#ffd21f', hair: '#1c140f', dark: '#120b07', glow: '#ffd21f', metal: '#ffd21f' },
        { gloves: 'gold', hat: 'none', glasses: 'shades' })
    ],
    pyra: [
      skin('default', 'Feueralchemistin', 0,
        { skin: '#f2b88c', skin2: '#ffd9b8', main: '#ff5a2a', accent: '#ffd23a', hair: '#ff8a1f', dark: '#3a1a10', glow: '#ffb020', metal: '#8a8f9c' },
        { hair: 'flame', belt: 'flasks', hat: 'none' }),
      skin('blaueflamme', 'Blaue Flamme', 150,
        { skin: '#f2c3a0', skin2: '#ffe0c8', main: '#2a6bff', accent: '#8fe8ff', hair: '#3ad0ff', dark: '#102a4a', glow: '#7ff3ff', metal: '#8a8f9c' },
        { hair: 'flame', belt: 'flasks', hat: 'witch' }),
      skin('schwarzerbrand', 'Schwarzer Brand', 300,
        { skin: '#d9a07c', skin2: '#eabb9a', main: '#2a1d2e', accent: '#ff3a6b', hair: '#1a1020', dark: '#0f0a14', glow: '#ff3a6b', metal: '#5a5f6c' },
        { hair: 'flame', belt: 'flasks', hat: 'none', glasses: 'goggles' })
    ],
    knolle: [
      skin('default', 'Rübenbarde', 0,
        { skin: '#f7c4d8', skin2: '#fff6fa', main: '#ff8fc0', accent: '#ffb3d6', hair: '#3fbf4a', dark: '#1e3d18', glow: '#ffe066', metal: '#c58d55' },
        { lute: true, leaves: 'big', hat: 'none' }),
      skin('rotebete', 'Rote Bete', 150,
        { skin: '#f0b8c8', skin2: '#ffd1e8', main: '#c2185b', accent: '#ffd1e8', hair: '#5fbf4a', dark: '#3a0c22', glow: '#ffd1e8', metal: '#8d5a3a' },
        { lute: true, leaves: 'big', hat: 'beret' }),
      skin('goldruebe', 'Goldrübe', 300,
        { skin: '#f7d9a6', skin2: '#fff0cc', main: '#e8b730', accent: '#fff3b0', hair: '#ffdf6b', dark: '#4a3a10', glow: '#fff3b0', metal: '#ffd21f' },
        { lute: true, leaves: 'big', hat: 'none', glasses: 'round' })
    ],
    tuefti: [
      skin('default', 'Geniale Erfinderin', 0,
        { skin: '#f5c39a', skin2: '#ffd9b8', main: '#ff4fa0', accent: '#38d0c8', hair: '#5a2e7a', dark: '#2a1d33', glow: '#ffe85c', metal: '#b8c2cc' },
        { goggles: true, backpack: 'pack', cannon: 'spark' }),
      skin('turbo', 'Turbo-Tüfti', 150,
        { skin: '#e0ac82', skin2: '#f2c7a0', main: '#38d0c8', accent: '#ff4fa0', hair: '#ff9f1c', dark: '#1a2a30', glow: '#fff07a', metal: '#9aa8b4' },
        { goggles: true, backpack: 'tank', cannon: 'spark' }),
      skin('goldschrauber', 'Goldschrauber', 300,
        { skin: '#f7d7b3', skin2: '#ffe8cf', main: '#e8b730', accent: '#7a4a1c', hair: '#8a5a2a', dark: '#3a2510', glow: '#fff3b0', metal: '#ffd21f' },
        { goggles: false, backpack: 'pack', cannon: 'gold', hat: 'cap' })
    ],
    frostine: [
      skin('default', 'Eisprinzessin', 0,
        { skin: '#f7e6e0', skin2: '#ffffff', main: '#53d8ff', accent: '#e9fbff', hair: '#dff6ff', dark: '#1a3b52', glow: '#bff4ff', metal: '#a8e8ff' },
        { crown: 'ice', lance: 'ice' }),
      skin('winterkoenigin', 'Winterkönigin', 150,
        { skin: '#f2dcd6', skin2: '#ffffff', main: '#c9b6ff', accent: '#ffffff', hair: '#f5f0ff', dark: '#2a2046', glow: '#e4d9ff', metal: '#e6ddff' },
        { crown: 'tall', lance: 'ice' }),
      skin('eisrose', 'Eisrose', 300,
        { skin: '#fbe6ea', skin2: '#fff0f5', main: '#ff8fb8', accent: '#fff0f5', hair: '#ffd6e6', dark: '#4a1a30', glow: '#ffd6e6', metal: '#ffc2d8' },
        { crown: 'ice', lance: 'rose' })
    ],
    zack: [
      skin('default', 'Schattenkurier', 0,
        { skin: '#e8b890', skin2: '#ffd0a8', main: '#23263a', accent: '#27f5a4', hair: '#14151f', dark: '#0a0b12', glow: '#27f5a4', metal: '#c8d2dc' },
        { hood: true, bag: true, blades: 'neon' }),
      skin('neonfuchs', 'Neonfuchs', 150,
        { skin: '#f0c09a', skin2: '#ffd8b8', main: '#4b1fa0', accent: '#ff3bd4', hair: '#ff3bd4', dark: '#1a0a33', glow: '#ff3bd4', metal: '#e8c8ff' },
        { hood: true, bag: true, blades: 'pink' }),
      skin('mitternacht', 'Mitternacht', 300,
        { skin: '#d8ae88', skin2: '#e8c4a4', main: '#0d0f1f', accent: '#c8d2ff', hair: '#050610', dark: '#050610', glow: '#c8d2ff', metal: '#dfe6ff' },
        { hood: true, bag: false, blades: 'neon', mask: true })
    ],
    donna: [
      skin('default', 'Donna Donner', 0,
        { skin: '#f5d0b8', skin2: '#ffe6d6', main: '#3557ff', accent: '#fff04a', hair: '#eef2ff', dark: '#132048', glow: '#fff04a', metal: '#cbd5f7' },
        { cloud: 'fluffy', rifle: 'bolt' }),
      skin('sturmfront', 'Sturmfront', 150,
        { skin: '#e9c2a8', skin2: '#f5d4bf', main: '#2b1a6b', accent: '#ffd24a', hair: '#8ea1d6', dark: '#0c0a24', glow: '#ffd24a', metal: '#9aa8d0' },
        { cloud: 'storm', rifle: 'bolt' }),
      skin('sonnenschein', 'Sonnenschein', 300,
        { skin: '#f8d6bd', skin2: '#fff0e0', main: '#ffb703', accent: '#ffffff', hair: '#fff3a1', dark: '#4a3010', glow: '#fff3a1', metal: '#ffd21f' },
        { cloud: 'sun', rifle: 'gold' })
    ],
    kralle: [
      skin('default', 'Käpt\'n Kralle', 0,
        { skin: '#e8372c', skin2: '#ff7a6f', main: '#e8372c', accent: '#1fb6a6', hair: '#1fb6a6', dark: '#3a0d0a', glow: '#ffe066', metal: '#c9d3dc' },
        { hat: 'pirate', cannon: 'iron' }),
      skin('goldkrebs', 'Goldkrebs', 150,
        { skin: '#f0c040', skin2: '#fff0a0', main: '#e8b730', accent: '#1fb6a6', hair: '#1fb6a6', dark: '#4a3010', glow: '#fff3b0', metal: '#ffd21f' },
        { hat: 'pirate', cannon: 'gold' }),
      skin('blauerpanzer', 'Blauer Panzer', 300,
        { skin: '#2f7fd8', skin2: '#7fb8ff', main: '#2f7fd8', accent: '#ffffff', hair: '#152c4d', dark: '#0c1c33', glow: '#bff4ff', metal: '#c9d3dc' },
        { hat: 'tricorn', cannon: 'iron', glasses: 'eyepatch' })
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
