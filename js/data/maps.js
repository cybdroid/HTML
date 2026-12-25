/* Krawall Arena - Karten (Besitzer: H2). Generiert aus dem Entwurf der oberen Haelfte, die untere ist punktgespiegelt.
 * Zeichen: . Boden, # Mauer, X Rand (unzerstoerbar), B Gebuesch, W Wasser, C Kiste (Mauer), 1/2 Startplaetze Team 0/1,
 * P Showdown-Start, K Kraftwuerfel-Kiste, G Kristallmine, O Ball-Start, S/T Tresor Team 0/1, a/b Tor Team 0/1.
 * 3v3: 21 x 33, punktsymmetrisch. Showdown: 44 x 44, 10 P, 16 K. */
(function (root) {
  'use strict';
  const KA = root.KA;
  KA.MAPS = KA.MAPS || {};
  KA.MAP_LIST = KA.MAP_LIST || [];
  function def(m) { KA.MAPS[m.id] = m; KA.MAP_LIST.push(m); }

  // Kristallwald: Basis mit Gebuschinseln, Lanes links/Mitte/rechts, Mine im Zentrum zwischen Buschwerk und L-Mauern.
  def({ id: 'kristallwald', name: 'Kristallwald', mode: 'gemgrab', theme: 'forest', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'XBB....C.....C....BBX',  // 1
    'XBB2......2......2BBX',  // 2
    'X...................X',  // 3
    'X######..BBB..######X',  // 4
    'XBB........C......BBX',  // 5
    'XBB..#.....C...#..BBX',  // 6
    'XBB..#..C...C..#..BBX',  // 7
    'X....#.........#....X',  // 8
    'X..CC...BBBBB...CC..X',  // 9
    'X......C.....C......X',  // 10
    'X....C#.......#C....X',  // 11
    'X....C###...###C....X',  // 12
    'X.BB...C.....C...BB.X',  // 13
    'X.BB....C...C....BB.X',  // 14
    'X.BB.............BB.X',  // 15
    'XBBB......G......BBBX',  // 16
    'X.BB.............BB.X',  // 17
    'X.BB....C...C....BB.X',  // 18
    'X.BB...C.....C...BB.X',  // 19
    'X....C###...###C....X',  // 20
    'X....C#.......#C....X',  // 21
    'X......C.....C......X',  // 22
    'X..CC...BBBBB...CC..X',  // 23
    'X....#.........#....X',  // 24
    'XBB..#..C...C..#..BBX',  // 25
    'XBB..#...C.....#..BBX',  // 26
    'XBB......C........BBX',  // 27
    'X######..BBB..######X',  // 28
    'X...................X',  // 29
    'XBB1......1......1BBX',  // 30
    'XBB....C.....C....BBX',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Wüstenmine: Mine in einem Mauerring mit vier Eingaengen, Duenenmauern und Kistenfelder an den Seiten.
  def({ id: 'wuestenmine', name: 'Wüstenmine', mode: 'gemgrab', theme: 'desert', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X...2.....2.....2...X',  // 2
    'X...................X',  // 3
    'XC.######...######.CX',  // 4
    'XC....BBB.....###..CX',  // 5
    'X....CBBBBBB...C....X',  // 6
    'X...BBB.....BBB.....X',  // 7
    'XBBBBBB..CCCBBB..BBBX',  // 8
    'X.C....#.....#.BBB..X',  // 9
    'X.C....#.....#.BBB..X',  // 10
    'X..BB....CC.....BB..X',  // 11
    'X..BB..##...##..BB..X',  // 12
    'X......#.BBB.#.C....X',  // 13
    'X...C..#.....#.CC...X',  // 14
    'X...................X',  // 15
    'XCC.....B.G.B.....CCX',  // 16
    'X...................X',  // 17
    'X...CC.#.....#..C...X',  // 18
    'X....C.#.BBB.#......X',  // 19
    'X..BB..##...##..BB..X',  // 20
    'X..BB.....CC....BB..X',  // 21
    'X..BBB.#.....#....C.X',  // 22
    'X..BBB.#.....#....C.X',  // 23
    'XBBB..BBBCCC..BBBBBBX',  // 24
    'X.....BBB.....BBB...X',  // 25
    'X....C...BBBBBBC....X',  // 26
    'XC..###.....BBB....CX',  // 27
    'XC.######...######.CX',  // 28
    'X...................X',  // 29
    'X...1.....1.....1...X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Eisbruch: Zwei Teiche als Sichtschneisen an den Flanken, Mauerkanal in der Mitte, Mine im offenen Zentrum.
  def({ id: 'eisbruch', name: 'Eisbruch', mode: 'gemgrab', theme: 'ice', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X..2......2......2..X',  // 2
    'X...................X',  // 3
    'XBB.###...C...###.BBX',  // 4
    'X....###.....###....X',  // 5
    'XBWW...#.....#...WWBX',  // 6
    'XBWW...#.....#...WWBX',  // 7
    'XB....BB.BBB.B.....BX',  // 8
    'XB###.BB.....B.....BX',  // 9
    'X.....BBBBBBBBB.###.X',  // 10
    'X..BBB.###.....BBB..X',  // 11
    'X..BBB..C...C..BBB..X',  // 12
    'X...CC..###.....C...X',  // 13
    'XCC.............C.CCX',  // 14
    'XCC...B.......B...CCX',  // 15
    'X.....B...G...B.....X',  // 16
    'XCC...B.......B...CCX',  // 17
    'XCC.C.............CCX',  // 18
    'X...C.....###..CC...X',  // 19
    'X..BBB..C...C..BBB..X',  // 20
    'X..BBB.....###.BBB..X',  // 21
    'X.###.BBBBBBBBB.....X',  // 22
    'XB.....B.....BB.###BX',  // 23
    'XB.....B.BBB.BB....BX',  // 24
    'XBWW...#.....#...WWBX',  // 25
    'XBWW...#.....#...WWBX',  // 26
    'X....###.....###....X',  // 27
    'XBB.###...C...###.BBX',  // 28
    'X...................X',  // 29
    'X..1......1......1..X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Krawallplatz: Tore hinter L-Mauern, Stadtbloecke mit Kisten, Ball im Zentrum, Gebuschflanken.
  def({ id: 'krawallplatz', name: 'Krawallplatz', mode: 'ball', theme: 'city', w: 21, h: 33, rows: [
    'XXXXXXXXXbbbXXXXXXXXX',  // 0
    'X......##...##......X',  // 1
    'X......#.....#......X',  // 2
    'X.........2.........X',  // 3
    'X..2.#.........#.2..X',  // 4
    'X....#.C.....CC#....X',  // 5
    'XBB..#.CCC.CC..#..BBX',  // 6
    'XBB..#..CC..C..#..BBX',  // 7
    'XBB..#BB.C...BB#..BBX',  // 8
    'X.....BB.BBB.BB.....X',  // 9
    'X..BB.BB.....BB.BB..X',  // 10
    'X.CBB..C.....C..BBC.X',  // 11
    'X..BB....CC.....BB..X',  // 12
    'X.....#.BB.BB.#.....X',  // 13
    'X.....#.......#...C.X',  // 14
    'X.................C.X',  // 15
    'X.....C...O...C.....X',  // 16
    'X.C.................X',  // 17
    'X.C...#.......#.....X',  // 18
    'X.....#.BB.BB.#.....X',  // 19
    'X..BB.....CC....BB..X',  // 20
    'X.CBB..C.....C..BBC.X',  // 21
    'X..BB.BB.....BB.BB..X',  // 22
    'X.....BB.BBB.BB.....X',  // 23
    'XBB..#BB...C.BB#..BBX',  // 24
    'XBB..#..C..CC..#..BBX',  // 25
    'XBB..#..CC.CCC.#..BBX',  // 26
    'X....#CC.....C.#....X',  // 27
    'X..1.#.........#.1..X',  // 28
    'X.........1.........X',  // 29
    'X......#.....#......X',  // 30
    'X......##...##......X',  // 31
    'XXXXXXXXXaaaXXXXXXXXX'  // 32
  ] });

  // Eiskicker: Eisteiche als Huerden, Tore am Rand, Engstellen zwischen den Teichen und Buschflanken.
  def({ id: 'eiskicker', name: 'Eiskicker', mode: 'ball', theme: 'ice', w: 21, h: 33, rows: [
    'XXXXXXXXXbbbXXXXXXXXX',  // 0
    'X.....###...###.....X',  // 1
    'X...................X',  // 2
    'X.2...............2.X',  // 3
    'X.........2.........X',  // 4
    'XBB..###.....###.BB.X',  // 5
    'XBB.....#...#....BB.X',  // 6
    'X###WW..#...#BBWW...X',  // 7
    'X...WWBB.....BBWW...X',  // 8
    'XC....BB.....BB.....X',  // 9
    'XC###.BBBBBBB.######X',  // 10
    'X...CC..C..BB..CC...X',  // 11
    'X....BWWC..BBWWCC...X',  // 12
    'XBB..B.....BB.....BBX',  // 13
    'XBB..BB...........BBX',  // 14
    'X.###...............X',  // 15
    'X.BB......O......BB.X',  // 16
    'X...............###.X',  // 17
    'XBB...........BB..BBX',  // 18
    'XBB.....BB.....B..BBX',  // 19
    'X...CCWWBB..CWWB....X',  // 20
    'X...CC..BB..C..CC...X',  // 21
    'X######.BBBBBBB.###CX',  // 22
    'X.....BB.....BB....CX',  // 23
    'X...WWBB.....BBWW...X',  // 24
    'X...WWBB#...#..WW###X',  // 25
    'X.BB....#...#.....BBX',  // 26
    'X.BB.###.....###..BBX',  // 27
    'X.........1.........X',  // 28
    'X.1...............1.X',  // 29
    'X...................X',  // 30
    'X.....###...###.....X',  // 31
    'XXXXXXXXXaaaXXXXXXXXX'  // 32
  ] });

  // Dschungelpass: Enger Pass mit Toroeffnungen in der Mauer, dichter Dschungel links und rechts.
  def({ id: 'dschungelpass', name: 'Dschungelpass', mode: 'ball', theme: 'forest', w: 21, h: 33, rows: [
    'XXXXXXXXXbbbXXXXXXXXX',  // 0
    'X.......B...B.......X',  // 1
    'X.......B...B.......X',  // 2
    'X...2.....2.....2...X',  // 3
    'X.....#.......#.....X',  // 4
    'X.....#C.....C#.....X',  // 5
    'XBB...#C.C.CBC#...BBX',  // 6
    'XBB....###..B.....BBX',  // 7
    'XBB###...CC.BB.###BBX',  // 8
    'X.....#CCBBB..#.....X',  // 9
    'X.....#..BBB..#.C...X',  // 10
    'XBB...C###..C...C.BBX',  // 11
    'XBB...C.....C.....BBX',  // 12
    'XBB.....C...C.CC..BBX',  // 13
    'X...................X',  // 14
    'X...BBB.......BBB...X',  // 15
    'X.........O.........X',  // 16
    'X...BBB.......BBB...X',  // 17
    'X...................X',  // 18
    'XBB..CC.C...C.....BBX',  // 19
    'XBB.....C.....C...BBX',  // 20
    'XBB.C...C..###C...BBX',  // 21
    'X...C.#..BBB..#.....X',  // 22
    'X.....#..BBBCC#.....X',  // 23
    'XBB###.BB.CC...###BBX',  // 24
    'XBB.....B..###....BBX',  // 25
    'XBB...#CBC.C.C#...BBX',  // 26
    'X.....#C.....C#.....X',  // 27
    'X.....#.......#.....X',  // 28
    'X...1.....1.....1...X',  // 29
    'X.......B...B.......X',  // 30
    'X.......B...B.......X',  // 31
    'XXXXXXXXXaaaXXXXXXXXX'  // 32
  ] });

  // Tresortal: Tresor in einer U-foermigen Nische, drei Durchgaenge, T-Mauer davor.
  def({ id: 'tresortal', name: 'Tresortal', mode: 'heist', theme: 'city', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X.......#####.......X',  // 1
    'X.......#.T.#.......X',  // 2
    'X...................X',  // 3
    'X..2..C...2......2..X',  // 4
    'X.....CB.....CC.....X',  // 5
    'X..####B.....C####..X',  // 6
    'X...C..BB....CBBB...X',  // 7
    'XBB.C..BB.....BBBBBBX',  // 8
    'XBB....BB###.....BBBX',  // 9
    'X.C....BB...BB..CC..X',  // 10
    'X.CBBB...BBBBB.....CX',  // 11
    'XCCBBBCC....BB.....CX',  // 12
    'XCC...C...CC..C.....X',  // 13
    'X.......#####.......X',  // 14
    'X...................X',  // 15
    'X.......B...B.......X',  // 16
    'X...................X',  // 17
    'X.......#####.......X',  // 18
    'X.....C..CC...C...CCX',  // 19
    'XC.....BB....CCBBBCCX',  // 20
    'XC.....BBBBB...BBBC.X',  // 21
    'X..CC..BB...BB....C.X',  // 22
    'XBBB.....###BB....BBX',  // 23
    'XBBBBBB.....BB..C.BBX',  // 24
    'X...BBBC....BB..C...X',  // 25
    'X..####C.....B####..X',  // 26
    'X.....CC.....BC.....X',  // 27
    'X..1......1...C..1..X',  // 28
    'X...................X',  // 29
    'X.......#.S.#.......X',  // 30
    'X.......#####.......X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Sandfestung: Tresor in einer Festung mit Tuer nach Sueden, Mauern und Gebuesch drumherum.
  def({ id: 'sandfestung', name: 'Sandfestung', mode: 'heist', theme: 'desert', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X.2....#######...2..X',  // 2
    'XBB..2.#..T..#....BBX',  // 3
    'XBB....#.....#....BBX',  // 4
    'X.C....##...##CC....X',  // 5
    'X.C....BB....C....BBX',  // 6
    'X..####BB....C.###BBX',  // 7
    'XCC....BB...BBB...BBX',  // 8
    'X..BB.###...BBB.BB..X',  // 9
    'X..BB....###....BB..X',  // 10
    'X...C....BBB....C...X',  // 11
    'X....C...BBB...C....X',  // 12
    'X....C...BBB...C....X',  // 13
    'X...................X',  // 14
    'X...................X',  // 15
    'X.....CC.....CC.....X',  // 16
    'X...................X',  // 17
    'X...................X',  // 18
    'X....C...BBB...C....X',  // 19
    'X....C...BBB...C....X',  // 20
    'X...C....BBB....C...X',  // 21
    'X..BB....###....BB..X',  // 22
    'X..BB.BBB...###.BB..X',  // 23
    'XBB...BBB...BB....CCX',  // 24
    'XBB###.C....BB####..X',  // 25
    'XBB....C....BB....C.X',  // 26
    'X....CC##...##....C.X',  // 27
    'XBB....#.....#....BBX',  // 28
    'XBB....#..S..#.1..BBX',  // 29
    'X..1...#######....1.X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Oase: Tresor im Wasserkranz einer Oase, Schuesse gehen ueber das Wasser, zwei Zugaenge.
  def({ id: 'oase', name: 'Oase', mode: 'heist', theme: 'desert', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X.........2.........X',  // 1
    'X..2..CCWWWWWCC..2..X',  // 2
    'X.......W.T.W.......X',  // 3
    'X.......W...W.......X',  // 4
    'X.....BBWW..WBB.....X',  // 5
    'XBB..#BB.....BB#..BBX',  // 6
    'XBB..#BB.....BB#..BBX',  // 7
    'X..CC#.C.....C.#C...X',  // 8
    'X###.....BBBBBB.C...X',  // 9
    'X.....BBB...BBB..###X',  // 10
    'X..CC.BBB.....B.CCC.X',  // 11
    'X..CC..#.....#B.CCC.X',  // 12
    'X...CCC#.WWW.#BB....X',  // 13
    'X...CC..............X',  // 14
    'XBB..C............BBX',  // 15
    'XBB.......B.......BBX',  // 16
    'XBB............C..BBX',  // 17
    'X..............CC...X',  // 18
    'X....BB#.WWW.#CCC...X',  // 19
    'X.CCC.B#.....#..CC..X',  // 20
    'X.CCC.B.....BBB.CC..X',  // 21
    'X###..BBB...BBB.....X',  // 22
    'X...C.BBBBBB.....###X',  // 23
    'X...C#.C.....C.#CC..X',  // 24
    'XBB..#BB.....BB#..BBX',  // 25
    'XBB..#BB.....BB#..BBX',  // 26
    'X.....BBW..WWBB.....X',  // 27
    'X.......W...W.......X',  // 28
    'X.......W.S.W.......X',  // 29
    'X..1..CCWWWWWCC..1..X',  // 30
    'X.........1.........X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Dschungelkessel: Offene Schale mit Pfeilern, Gebuschinseln und Deckung auf allen Hoehen.
  def({ id: 'dschungelkessel', name: 'Dschungelkessel', mode: 'knockout', theme: 'forest', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X.........2.........X',  // 2
    'X..2.............2..X',  // 3
    'X...................X',  // 4
    'XBBBB...###.....BBBBX',  // 5
    'XCC#####.....##.....X',  // 6
    'X###C.##.###.##.....X',  // 7
    'X###C....BBB..BB....X',  // 8
    'X.....BBB.CC..BB....X',  // 9
    'X.....BBB...BBBB....X',  // 10
    'X.BBBBB.....BB..BBBCX',  // 11
    'X....BB.....BB....CCX',  // 12
    'X....BBCCBBB....C.C.X',  // 13
    'XCC.###.C...C...C...X',  // 14
    'X...................X',  // 15
    'X....#.........#....X',  // 16
    'X...................X',  // 17
    'X...C...C...C.###.CCX',  // 18
    'X.C.C....BBBCCBB....X',  // 19
    'XCC....BB.....BB....X',  // 20
    'XCBBB..BB.....BBBBB.X',  // 21
    'X....BBBB...BBB.....X',  // 22
    'X....BB..CC.BBB.....X',  // 23
    'X....BB..BBB....C###X',  // 24
    'X.....##.###.##.C###X',  // 25
    'X.....##.....#####CCX',  // 26
    'XBBBB.....###...BBBBX',  // 27
    'X...................X',  // 28
    'X..1.............1..X',  // 29
    'X.........1.........X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Eisschlucht: Gefrorener Teich in der Mitte, Sichtschneise ueber das Eis, Zugaenge links und rechts.
  def({ id: 'eisschlucht', name: 'Eisschlucht', mode: 'knockout', theme: 'ice', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X..2......2..C...2..X',  // 2
    'X............C......X',  // 3
    'X...................X',  // 4
    'X.....#BB..CCC#..###X',  // 5
    'X..CC.#BB....C#.....X',  // 6
    'X...###BB...C.BBB...X',  // 7
    'XBBBC....C.CC.BBBBBBX',  // 8
    'XBBBC...###.....CBBBX',  // 9
    'X....BBB....BB..C...X',  // 10
    'X....BBB....BB..C..CX',  // 11
    'X...BBB.....BB..C..CX',  // 12
    'X...BBB.CC..###.....X',  // 13
    'X........###........X',  // 14
    'X.....WWWWWWWWW.....X',  // 15
    'X.....WWWWWWWWW.....X',  // 16
    'X.....WWWWWWWWW.....X',  // 17
    'X........###........X',  // 18
    'X.....###..CC.BBB...X',  // 19
    'XC..C..BB.....BBB...X',  // 20
    'XC..C..BB....BBB....X',  // 21
    'X...C..BB....BBB....X',  // 22
    'XBBBC.....###...CBBBX',  // 23
    'XBBBBBB.CC.C....CBBBX',  // 24
    'X...BBB.C...BB###...X',  // 25
    'X.....#C....BB#.CC..X',  // 26
    'X###..#CCC..BB#.....X',  // 27
    'X...................X',  // 28
    'X......C............X',  // 29
    'X..1...C..1......1..X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Kakteengasse: Enge Gassen mit Kistenreihen, Torbogen und Kakteen-Buschwerk.
  def({ id: 'kakteengasse', name: 'Kakteengasse', mode: 'knockout', theme: 'desert', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X.2.......2.......2.X',  // 2
    'X...#...........#...X',  // 3
    'X...#..CC...CC..#...X',  // 4
    'X...C..BB.BBB.....C.X',  // 5
    'X..CC..BB.BBB....CC.X',  // 6
    'XBBC#..BB.###...#CBBX',  // 7
    'XBB.#BBB.....BBB#.BBX',  // 8
    'X....BBB.....BBB....X',  // 9
    'X.....#..CCC..#.....X',  // 10
    'X.....#...C...#.....X',  // 11
    'X.....#.BBBBB.#.....X',  // 12
    'X..C.....###.....C..X',  // 13
    'X..C.............C..X',  // 14
    'XBBC.B.........B.CBBX',  // 15
    'XBB...............BBX',  // 16
    'XBBC.B.........B.CBBX',  // 17
    'X..C.............C..X',  // 18
    'X..C.....###.....C..X',  // 19
    'X.....#.BBBBB.#.....X',  // 20
    'X.....#...C...#.....X',  // 21
    'X.....#..CCC..#.....X',  // 22
    'X....BBB.....BBB....X',  // 23
    'XBB.#BBB.....BBB#.BBX',  // 24
    'XBBC#...###.BB..#CBBX',  // 25
    'X.CC....BBB.BB..CC..X',  // 26
    'X.C.....BBB.BB..C...X',  // 27
    'X...#..CC...CC..#...X',  // 28
    'X...#...........#...X',  // 29
    'X.1.......1.......1.X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Scherbenfeld: Ruinen mit vielen kleinen Raeumen, Tueren, Gebuschzonen und verteilten Kisten.
  def({ id: 'scherbenfeld', name: 'Scherbenfeld', mode: 'showdown', theme: 'desert', w: 44, h: 44, rows: [
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',  // 0
    'X.#######.....######BBB...#######....BBBBB.X',  // 1
    'X.#.....#.....#.....BBB.P.#.....#....B...B.X',  // 2
    'X.#..P..#.....#.....#...........#....B...B.X',  // 3
    'X.#K......BBB.#.....#.....#.....#..P.B...B.X',  // 4
    'X.#.....#.....###.###.....#.....#....B...B.X',  // 5
    'X.#######K..BB...........B#######....BB.BB.X',  // 6
    'X...........BB...........B.......BBB.......X',  // 7
    'X...........BB..BBBBBBK..BB......BBB....C..X',  // 8
    'X...#####BB#....B.....B.BBB.BBBBB.BBBBB....X',  // 9
    'X...#....BB#............BBB.B.........B....X',  // 10
    'X...#....BB#....B.....B.....B.........B....X',  // 11
    'X...#..K...#....BBBBBBB.......C.......B..P.X',  // 12
    'X...#......#.......C........B..K......B....X',  // 13
    'X..P###.####..........BBB.K.BBBBBBBBBBB....X',  // 14
    'X............K........BBB..........BBB.....X',  // 15
    'X.###.###....#######..BBB..........BKB..BBBX',  // 16
    'X.#K....#....#.....#K....####.####......BBBX',  // 17
    'X.#..BB.#.........###....#.......#K.....BBBX',  // 18
    'X.#..BB.#...K########............#....BB...X',  // 19
    'X.#######.........###....#########....BB...X',  // 20
    'X...........C.....###.................BB...X',  // 21
    'X...BB.................###.....C...........X',  // 22
    'X...BB....#########....###.........#######.X',  // 23
    'X...BB....#............########K...#.BB..#.X',  // 24
    'XBBB.....K#.......#....###.........#.BB..#.X',  // 25
    'XBBB......####.####....K#.....#....#....K#.X',  // 26
    'XBBB..BKB..........BBB..#######....###.###.X',  // 27
    'X.....BBB..........BBB........K............X',  // 28
    'X....BBBBBBBBBBB.K.BBB..........####.###P..X',  // 29
    'X....B......K..B........C.......#......#...X',  // 30
    'X.P..B.......C.......BBBBBBB....#...K..#...X',  // 31
    'X....B.........B.....B.....B....#BB....#...X',  // 32
    'X....B.........B.BBB............#BB....#...X',  // 33
    'X....BBBBB.BBBBB.BBB.B.....B....#BB#####...X',  // 34
    'X..C....BBB......BB..KBBBBBB..BB...........X',  // 35
    'X.......BBB.......B...........BB...........X',  // 36
    'X.BB.BB....#######B...........BB..K#######.X',  // 37
    'X.B...B....#.....#.....###.###.....#.....#.X',  // 38
    'X.B...B.P..#.....#.....#.....#.BBB......K#.X',  // 39
    'X.B...B....#...........#.....#.....#..P..#.X',  // 40
    'X.B...B....#.....#.P.BBB.....#.....#.....#.X',  // 41
    'X.BBBBB....#######...BBB######.....#######.X',  // 42
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'  // 43
  ] });

  // Schneewald: Dichter Wald mit Lichtungen, Teichen als Sichtschneisen und Kisten an den Wegen.
  def({ id: 'schneewald', name: 'Schneewald', mode: 'showdown', theme: 'ice', w: 44, h: 44, rows: [
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',  // 0
    'X..........................................X',  // 1
    'X.................###......................X',  // 2
    'X.....###..P..C......BB..###....P..C.###...X',  // 3
    'X###WWWC......C......BB......B.....C.WWW...X',  // 4
    'X###WWWC.......#..###BB.....#B.....CCWWW###X',  // 5
    'X######.BB.....###.....BB....BB###..BB.....X',  // 6
    'X###....BB..K...BB.....BB...C.....C.BB.....X',  // 7
    'X.######BB......BB..K..BB...C.....C.BB###CCX',  // 8
    'X.......C.......BB.......BBB...K..BB.......X',  // 9
    'X.......C.######.........BBB......BB.......X',  // 10
    'X.P..K..C...BBB..CCBB######.......BB..K..P.X',  // 11
    'X.......CBBBBBB....BB.....C.BBB....C.......X',  // 12
    'X........BBB.......BB.....C.BBBBB..C.......X',  // 13
    'X###CCBBB......BB...C..K..C....BB######.###X',  // 14
    'X.....BBB......BB...C.....C....BB.....BBB..X',  // 15
    'X..BBB..C..K...BB.........BBB.........BBB..X',  // 16
    'X..BBB..C.....C..BBB######BBBCC.....BB.....X',  // 17
    'X.....###.....C..BBB....###......P..BB.....X',  // 18
    'X.......BB.###BBB.....BB....C.......BB.....X',  // 19
    'X###....BB###.BBB.....BB....C..K........###X',  // 20
    'X.......BB.......###..BB...CC.....######...X',  // 21
    'X...######.....CC...BB..###.......BB.......X',  // 22
    'X###........K..C....BB.....BBB.###BB....###X',  // 23
    'X.....BB.......C....BB.....BBB###.BB.......X',  // 24
    'X.....BB..P......###....BBB..C.....###.....X',  // 25
    'X.....BB.....CCBBB######BBB..C.....C..BBB..X',  // 26
    'X..BBB.........BBB.........BB...K..C..BBB..X',  // 27
    'X..BBB.....BB....C.....C...BB......BBB.....X',  // 28
    'X###.######BB....C..K..C...BB......BBBCC###X',  // 29
    'X.......C..BBBBB.C.....BB.......BBB........X',  // 30
    'X.......C....BBB.C.....BB....BBBBBBC.......X',  // 31
    'X.P..K..BB.......######BBCC..BBB...C..K..P.X',  // 32
    'X.......BB......BBB.........######.C.......X',  // 33
    'X.......BB..K...BBB.......BB.......C.......X',  // 34
    'XCC###BB.C.....C...BB..K..BB......BB######.X',  // 35
    'X.....BB.C.....C...BB.....BB...K..BB....###X',  // 36
    'X.....BB..###BB....BB.....###.....BB.######X',  // 37
    'X###WWWCC.....B#.....BB###..#.......CWWW###X',  // 38
    'X...WWW.C.....B......BB......C......CWWW###X',  // 39
    'X...###.C..P....###..BB......C..P..###.....X',  // 40
    'X......................###.................X',  // 41
    'X..........................................X',  // 42
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'  // 43
  ] });

})(typeof globalThis !== 'undefined' ? globalThis : window);
