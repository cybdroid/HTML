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

  // Kristallhain: Basis mit breiter Mitte, Gebuschflanken und Kristallmine im Zentrum.
  def({ id: 'kristallhain', name: 'Kristallhain', mode: 'gemgrab', theme: 'forest', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X..2......2......2..X',  // 2
    'XBBB.............BBBX',  // 3
    'X######.......######X',  // 4
    'XBBB.............BBBX',  // 5
    'X....#.........#....X',  // 6
    'X....#..C...C..#....X',  // 7
    'XBBB.#.........#.BBBX',  // 8
    'X.......BBBBB.......X',  // 9
    'X...................X',  // 10
    'X......#.....#......X',  // 11
    'X.BB.............BB.X',  // 12
    'X........BBB........X',  // 13
    'X.......C...C.......X',  // 14
    'X...................X',  // 15
    'XBBB......G......BBBX',  // 16
    'X...................X',  // 17
    'X.......C...C.......X',  // 18
    'X........BBB........X',  // 19
    'X.BB.............BB.X',  // 20
    'X......#.....#......X',  // 21
    'X...................X',  // 22
    'X.......BBBBB.......X',  // 23
    'XBBB.#.........#.BBBX',  // 24
    'X....#..C...C..#....X',  // 25
    'X....#.........#....X',  // 26
    'XBBB.............BBBX',  // 27
    'X######.......######X',  // 28
    'XBBB.............BBBX',  // 29
    'X..1......1......1..X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Wüstenmine: Mine in einem Mauerring mit drei Eingaengen, Durchgang oben und Seitenlanes.
  def({ id: 'wuestenmine', name: 'Wüstenmine', mode: 'gemgrab', theme: 'desert', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X...2.....2.....2...X',  // 2
    'X...................X',  // 3
    'X...................X',  // 4
    'X..######...######..X',  // 5
    'X...................X',  // 6
    'X....C.........C....X',  // 7
    'X...................X',  // 8
    'XBBB.............BBBX',  // 9
    'X...................X',  // 10
    'X...................X',  // 11
    'X......##...##......X',  // 12
    'X......#.....#......X',  // 13
    'X......#.....#......X',  // 14
    'X...................X',  // 15
    'XCC.......G.......CCX',  // 16
    'X...................X',  // 17
    'X......#.....#......X',  // 18
    'X......#.....#......X',  // 19
    'X......##...##......X',  // 20
    'X...................X',  // 21
    'X...................X',  // 22
    'XBBB.............BBBX',  // 23
    'X...................X',  // 24
    'X....C.........C....X',  // 25
    'X...................X',  // 26
    'X..######...######..X',  // 27
    'X...................X',  // 28
    'X...................X',  // 29
    'X...1.....1.....1...X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Krawallplatz: Tore hinter L-Mauern, Gebuschflanken, Ball im Zentrum mit Kisten.
  def({ id: 'krawallplatz', name: 'Krawallplatz', mode: 'ball', theme: 'city', w: 21, h: 33, rows: [
    'XXXXXXXXXbbbXXXXXXXXX',  // 0
    'X......##...##......X',  // 1
    'X......#.....#......X',  // 2
    'X.........2.........X',  // 3
    'X..2.#.........#.2..X',  // 4
    'X....#.........#....X',  // 5
    'XBBB.#.........#.BBBX',  // 6
    'XBBB.#..C...C..#.BBBX',  // 7
    'XBBB.#.........#.BBBX',  // 8
    'X........BBB........X',  // 9
    'X...................X',  // 10
    'X...................X',  // 11
    'X......C.....C......X',  // 12
    'X...................X',  // 13
    'X...................X',  // 14
    'X...................X',  // 15
    'X.....C...O...C.....X',  // 16
    'X...................X',  // 17
    'X...................X',  // 18
    'X...................X',  // 19
    'X......C.....C......X',  // 20
    'X...................X',  // 21
    'X...................X',  // 22
    'X........BBB........X',  // 23
    'XBBB.#.........#.BBBX',  // 24
    'XBBB.#..C...C..#.BBBX',  // 25
    'XBBB.#.........#.BBBX',  // 26
    'X....#.........#....X',  // 27
    'X..1.#.........#.1..X',  // 28
    'X.........1.........X',  // 29
    'X......#.....#......X',  // 30
    'X......##...##......X',  // 31
    'XXXXXXXXXaaaXXXXXXXXX'  // 32
  ] });

  // Eiskicker: Eisteiche als Huerden, Tore am Rand, Engstellen zwischen den Teichen.
  def({ id: 'eiskicker', name: 'Eiskicker', mode: 'ball', theme: 'ice', w: 21, h: 33, rows: [
    'XXXXXXXXXbbbXXXXXXXXX',  // 0
    'X.....###...###.....X',  // 1
    'X...................X',  // 2
    'X.2...............2.X',  // 3
    'X.........2.........X',  // 4
    'XBB..............BB.X',  // 5
    'XBB.....#...#....BB.X',  // 6
    'X...WW..#...#..WW...X',  // 7
    'X...WW.........WW...X',  // 8
    'X...................X',  // 9
    'X.......BBBBB.......X',  // 10
    'X...................X',  // 11
    'X.....WW.....WW.....X',  // 12
    'X.....WW.....WW.....X',  // 13
    'X...................X',  // 14
    'X...................X',  // 15
    'X.BB......O......BB.X',  // 16
    'X...................X',  // 17
    'X...................X',  // 18
    'X.....WW.....WW.....X',  // 19
    'X.....WW.....WW.....X',  // 20
    'X...................X',  // 21
    'X.......BBBBB.......X',  // 22
    'X...................X',  // 23
    'X...WW.........WW...X',  // 24
    'X...WW..#...#..WW...X',  // 25
    'X.BB....#...#.....BBX',  // 26
    'X.BB..............BBX',  // 27
    'X.........1.........X',  // 28
    'X.1...............1.X',  // 29
    'X...................X',  // 30
    'X.....###...###.....X',  // 31
    'XXXXXXXXXaaaXXXXXXXXX'  // 32
  ] });

  // Tresortal: Tresor in einer Mauernische, Lanes mit drei Durchgaengen.
  def({ id: 'tresortal', name: 'Tresortal', mode: 'heist', theme: 'city', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X.......#####.......X',  // 1
    'X.......#.T.#.......X',  // 2
    'X...................X',  // 3
    'X..2......2......2..X',  // 4
    'X...................X',  // 5
    'X..####.......####..X',  // 6
    'X...................X',  // 7
    'XBBB.............BBBX',  // 8
    'XBBB.............BBBX',  // 9
    'X...................X',  // 10
    'X........BBB........X',  // 11
    'X...................X',  // 12
    'X.....C.......C.....X',  // 13
    'X...................X',  // 14
    'X...................X',  // 15
    'X.......B...B.......X',  // 16
    'X...................X',  // 17
    'X...................X',  // 18
    'X.....C.......C.....X',  // 19
    'X...................X',  // 20
    'X........BBB........X',  // 21
    'X...................X',  // 22
    'XBBB.............BBBX',  // 23
    'XBBB.............BBBX',  // 24
    'X...................X',  // 25
    'X..####.......####..X',  // 26
    'X...................X',  // 27
    'X..1......1......1..X',  // 28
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
    'X......##...##......X',  // 5
    'X...................X',  // 6
    'X..####........###..X',  // 7
    'X...................X',  // 8
    'X...................X',  // 9
    'X...................X',  // 10
    'X...C....BBB....C...X',  // 11
    'X........BBB........X',  // 12
    'X........BBB........X',  // 13
    'X...................X',  // 14
    'X...................X',  // 15
    'X.....CC.....CC.....X',  // 16
    'X...................X',  // 17
    'X...................X',  // 18
    'X........BBB........X',  // 19
    'X........BBB........X',  // 20
    'X...C....BBB....C...X',  // 21
    'X...................X',  // 22
    'X...................X',  // 23
    'X...................X',  // 24
    'X..###........####..X',  // 25
    'X...................X',  // 26
    'X......##...##......X',  // 27
    'XBB....#.....#....BBX',  // 28
    'XBB....#..S..#.1..BBX',  // 29
    'X..1...#######....1.X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Dschungelkessel: Offene Schale mit Pfeilern, Gebuschinseln und Deckung auf allen Hoehen.
  def({ id: 'dschungelkessel', name: 'Dschungelkessel', mode: 'knockout', theme: 'forest', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X.........2.........X',  // 2
    'X..2.............2..X',  // 3
    'X...................X',  // 4
    'XBBBB...........BBBBX',  // 5
    'X.....##.....##.....X',  // 6
    'X.....##.....##.....X',  // 7
    'X........BBB........X',  // 8
    'X...................X',  // 9
    'X...................X',  // 10
    'X.BBB...........BBB.X',  // 11
    'X...................X',  // 12
    'X........BBB........X',  // 13
    'X.......C...C.......X',  // 14
    'X...................X',  // 15
    'X....#.........#....X',  // 16
    'X...................X',  // 17
    'X.......C...C.......X',  // 18
    'X........BBB........X',  // 19
    'X...................X',  // 20
    'X.BBB...........BBB.X',  // 21
    'X...................X',  // 22
    'X...................X',  // 23
    'X........BBB........X',  // 24
    'X.....##.....##.....X',  // 25
    'X.....##.....##.....X',  // 26
    'XBBBB...........BBBBX',  // 27
    'X...................X',  // 28
    'X..1.............1..X',  // 29
    'X.........1.........X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Eisschlucht: Eisfluss mit zwei Bruecken, die Mitte ist nur ueber die Bruecken erreichbar.
  def({ id: 'eisschlucht', name: 'Eisschlucht', mode: 'knockout', theme: 'ice', w: 21, h: 33, rows: [
    'XXXXXXXXXXXXXXXXXXXXX',  // 0
    'X...................X',  // 1
    'X..2......2......2..X',  // 2
    'X...................X',  // 3
    'X...................X',  // 4
    'X.....#.......#.....X',  // 5
    'X.....#.......#.....X',  // 6
    'X...................X',  // 7
    'XBBB.....C.C.....BBBX',  // 8
    'XBBB.............BBBX',  // 9
    'X...................X',  // 10
    'X...................X',  // 11
    'X...................X',  // 12
    'X...................X',  // 13
    'X...................X',  // 14
    'XW..WWWWWWWWWWWWW..WX',  // 15
    'XW..WWWWWWWWWWWWW..WX',  // 16
    'XW..WWWWWWWWWWWWW..WX',  // 17
    'X...................X',  // 18
    'X...................X',  // 19
    'X...................X',  // 20
    'X...................X',  // 21
    'X...................X',  // 22
    'XBBB.............BBBX',  // 23
    'XBBB.....C.C.....BBBX',  // 24
    'X...................X',  // 25
    'X.....#.......#.....X',  // 26
    'X.....#.......#.....X',  // 27
    'X...................X',  // 28
    'X...................X',  // 29
    'X..1......1......1..X',  // 30
    'X...................X',  // 31
    'XXXXXXXXXXXXXXXXXXXXX'  // 32
  ] });

  // Scherbenfeld: Ruinen mit Toren, Kistenfelder und Gebuschinseln, zehn Startplaetze.
  def({ id: 'scherbenfeld', name: 'Scherbenfeld', mode: 'showdown', theme: 'desert', w: 44, h: 44, rows: [
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',  // 0
    'X.......BBB.................BBB............X',  // 1
    'X.......BBB..........P......BBB............X',  // 2
    'X....P..BBB.................BBB............X',  // 3
    'X..................##...##...........P.....X',  // 4
    'X..........................................X',  // 5
    'X........#######............#######........X',  // 6
    'X........#........................#........X',  // 7
    'X.BBB....#............K...........#....BBB.X',  // 8
    'X.BBB....#...........CCC..........#....BBB.X',  // 9
    'X.BBB....#.............BBB........#....BBB.X',  // 10
    'X.BBB.....BBB..........BBB.............BBB.X',  // 11
    'X......K..BBB.....C.......C..............P.X',  // 12
    'X..............................K...........X',  // 13
    'X..P..........BBB...........BBB............X',  // 14
    'X............KBBB...........BBB............X',  // 15
    'X.............BBB...........BBB.....K......X',  // 16
    'X...................K......................X',  // 17
    'X..................##...##........K..BBB...X',  // 18
    'X....BBB....K.................BBB....BBB...X',  // 19
    'X....BBB......................BBB....BBB...X',  // 20
    'X....BBB......................BBB..........X',  // 21
    'X..........BBB......................BBB....X',  // 22
    'X...BBB....BBB......................BBB....X',  // 23
    'X...BBB....BBB.................K....BBB....X',  // 24
    'X...BBB..K........##...##..................X',  // 25
    'X......................K...................X',  // 26
    'X......K.....BBB...........BBB.............X',  // 27
    'X............BBB...........BBBK............X',  // 28
    'X............BBB...........BBB..........P..X',  // 29
    'X...........K..............................X',  // 30
    'X.P..............C.......C.....BBB..K......X',  // 31
    'X.BBB.............BBB..........BBB.....BBB.X',  // 32
    'X.BBB....#........BBB.............#....BBB.X',  // 33
    'X.BBB....#..........CCC...........#....BBB.X',  // 34
    'X.BBB....#...........K............#....BBB.X',  // 35
    'X........#........................#........X',  // 36
    'X........#######............#######........X',  // 37
    'X..........................................X',  // 38
    'X.....P...........##...##..................X',  // 39
    'X............BBB.................BBB..P....X',  // 40
    'X............BBB......P..........BBB.......X',  // 41
    'X............BBB.................BBB.......X',  // 42
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'  // 43
  ] });

  // Schneewald: Dichter Wald mit drei Lanes und Lichtung, Kisten entlang der Wege.
  def({ id: 'schneewald', name: 'Schneewald', mode: 'showdown', theme: 'ice', w: 44, h: 44, rows: [
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',  // 0
    'XBBBBBBBBB...BBBBBBBBBBBBBBBBBB...BBBBBBBBBX',  // 1
    'XBBBBBBBBB...BBBBB###BBBBBBBBBB...BBBBBBBBBX',  // 2
    'XBBBBBBBBB.P.BBBBBBBBBBBBBBBBBB.P.BBBBBBBBBX',  // 3
    'XBBBWWWBBB...BBBBBBBBBBBBBBBBBB...BBBWWWBBBX',  // 4
    'XBBBWWWBBB...BB#BBBBBBBBBBBB#BB...BBBWWWBBBX',  // 5
    'XBBBBBBBBB...BBBBBBBBBBBBBBBBBB...BBBBBBBBBX',  // 6
    'XBBBBBBBBB..KBBBBB........BBBBB...BBBBBBBBBX',  // 7
    'XBBBBBBBBB...BBBBB..K.....BBBBB...BBBBBBBBBX',  // 8
    'XBBBBBBBBB...BBBBB........BBBBBK..BBBBBBBBBX',  // 9
    'X..........................................X',  // 10
    'X.P..K................................K..P.X',  // 11
    'X..........................................X',  // 12
    'XBBBBBBBBB...BBBBB........BBBBB...BBBBBBBBBX',  // 13
    'XBBBBBBBBB...BBBBB.....K..BBBBB...BBBBBBBBBX',  // 14
    'XBBBBBBBBB...BBBBB........BBBBB...BBBBBBBBBX',  // 15
    'XBBBBBBBBB.K.BBBBBBBBBBBBBBBBBB...BBBBBBBBBX',  // 16
    'XBBBBBBBBB...BBBBBBBBBBBBBBBBBB...BBBBBBBBBX',  // 17
    'XBBBBBBBBB...BBBBBB.......BBBBB..PBBBBBBBBBX',  // 18
    'XBBBBBBBBB...BBBBBB.......BBBBB...BBBBBBBBBX',  // 19
    'XBBBBBBBBB...BBBBBB.......BBBBBK..BBBBBBBBBX',  // 20
    'XBBBBBBBBB...BBBBBB.......BBBBB...BBBBBBBBBX',  // 21
    'XBBBBBBBBB...BBBBB.......BBBBBB...BBBBBBBBBX',  // 22
    'XBBBBBBBBB..KBBBBB.......BBBBBB...BBBBBBBBBX',  // 23
    'XBBBBBBBBB...BBBBB.......BBBBBB...BBBBBBBBBX',  // 24
    'XBBBBBBBBBP..BBBBB.......BBBBBB...BBBBBBBBBX',  // 25
    'XBBBBBBBBB...BBBBBBBBBBBBBBBBBB...BBBBBBBBBX',  // 26
    'XBBBBBBBBB...BBBBBBBBBBBBBBBBBB.K.BBBBBBBBBX',  // 27
    'XBBBBBBBBB...BBBBB........BBBBB...BBBBBBBBBX',  // 28
    'XBBBBBBBBB...BBBBB..K.....BBBBB...BBBBBBBBBX',  // 29
    'XBBBBBBBBB...BBBBB........BBBBB...BBBBBBBBBX',  // 30
    'X..........................................X',  // 31
    'X.P..K................................K..P.X',  // 32
    'X..........................................X',  // 33
    'XBBBBBBBBB..KBBBBB........BBBBB...BBBBBBBBBX',  // 34
    'XBBBBBBBBB...BBBBB.....K..BBBBB...BBBBBBBBBX',  // 35
    'XBBBBBBBBB...BBBBB........BBBBBK..BBBBBBBBBX',  // 36
    'XBBBBBBBBB...BBBBBBBBBBBBBBBBBB...BBBBBBBBBX',  // 37
    'XBBBWWWBBB...BB#BBBBBBBBBBBB#BB...BBBWWWBBBX',  // 38
    'XBBBWWWBBB...BBBBBBBBBBBBBBBBBB...BBBWWWBBBX',  // 39
    'XBBBBBBBBB.P.BBBBBBBBBBBBBBBBBB.P.BBBBBBBBBX',  // 40
    'XBBBBBBBBB...BBBBBBBBBB###BBBBB...BBBBBBBBBX',  // 41
    'XBBBBBBBBB...BBBBBBBBBBBBBBBBBB...BBBBBBBBBX',  // 42
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'  // 43
  ] });

})(typeof globalThis !== 'undefined' ? globalThis : window);
