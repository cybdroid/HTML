# Krawall Arena - Architektur-Vertrag

Mobiles Top-Down-Arena-Spiel (Querformat, Touch) als reines HTML/CSS/JS mit three.js r159.
Dieses Dokument ist der **verbindliche Vertrag** zwischen allen Modulen. Wer eine Schnittstelle erweitert, traegt sie hier nach.

## 1. Harte Regeln

1. **Laeuft per `file://`** (Android-WebView, HTML-zu-APK-Konverter). Darum: keine ES-Module, kein `import`, kein `fetch`/XHR,
   keine Netzwerkzugriffe, keine CDNs, nur relative Pfade. Jede JS-Datei ist ein IIFE und haengt sich an das globale `KA`.
2. **Keine externen Bild-/Tondateien.** Texturen (Canvas), Modelle (three.js-Geometrie), Musik und Effekte (WebAudio) entstehen im Code.
3. **Eigenes Werk.** Keine Namen, Figuren, Logos, Maps, Sounds oder Texte von Brawl Stars/Supercell. Nur das Genre ist Vorbild.
4. **UI-Sprache Deutsch** mit echten Umlauten. Kurze, freche Texte. Code-Bezeichner Englisch, Kommentare Deutsch.
5. **Keine Emojis im Code/in der UI.** Symbole kommen immer als eigene SVGs aus `KA.Icons`.
6. **Zielgeraet: Mittelklasse-Android, 60 FPS.** Pro Match <= 150 Draw Calls, <= 150k Dreiecke. InstancedMesh fuer Kacheln, Objekt-Pools
   fuer Projektile/Partikel, keine neuen Objekte/Closures in Pro-Frame-Schleifen, geteilte Materialien und Geometrien.
7. **ES2020**, kein TypeScript, kein Build-Schritt zum Entwickeln noetig. `tools/build.js` baut zusaetzlich EINE Datei: `dist/index.html`.
8. **Jede:r bearbeitet nur die eigenen Dateien** (Abschnitt 2). Fehler in fremden Dateien werden gemeldet, nicht selbst geaendert.
9. **Kein git** durch Agenten - nur der Manager committet.
10. Temporaeres (Testseiten, Screenshots) gehoert in ein Scratch-Verzeichnis ausserhalb des Repos.

## 2. Dateien und Besitzer

| Besitzer | Dateien |
|---|---|
| Manager | `index.html`, `css/base.css`, `css/fonts.css`, `js/core/*`, `js/main.js`, `tools/load-node.js`, `tools/sim-test.js`, `tools/smoke.js`, dieses Dokument |
| H1 Engine | `js/data/brawlers.js`, `js/sim/physics.js`, `js/sim/combat.js`, `js/sim/abilities.js`, `js/sim/sim.js`, `js/input/input.js`, `css/controls.css` |
| H2 Modi/KI/HUD | `js/data/maps.js`, `js/sim/modes/*`, `js/ai/*`, `js/ui/hud.js`, `css/hud.css` |
| H3 Welt | `js/render/*` |
| H4 Figuren/Audio | `js/data/skins.js`, `js/characters/*`, `js/audio/*`, `assets/*` |
| H5 Menues/Fortschritt | `js/meta/*`, `js/ui/icons.js`, `js/ui/ui.js`, `js/ui/screens.js`, `css/ui.css`, `manifest.webmanifest`, `tools/build.js`, `README.md` |

Die Ladereihenfolge steht in `index.html`. Beim Laden darf ein Modul nur auf bereits geladene zugreifen; alles andere erst zur Laufzeit.
`js/data`, `js/sim`, `js/ai` muessen **ohne DOM in Node** laufen (kein window/document/THREE).

## 3. Koordinaten

- 1 Kachel = 1 Einheit. `x` nach rechts, `y` nach **unten** (Kartenzeilen). Kachel (tx,ty) deckt [tx,tx+1) x [ty,ty+1).
- Winkel = `atan2(dy, dx)` im Bogenmass.
- three.js: Sim (x, y) -> Welt (x, 0, y). Kamera schaut von +z (unten im Bild) schraeg nach -z. Bild-oben = -y.
- Figuren schauen bei `rotation.y = 0` nach +Z. Fuer Winkel a gilt `rotation.y = PI/2 - a`.
- Team 0 = eigenes Team, startet **unten** (grosses y) und spielt nach oben. Team 1 = Gegner, startet oben.
- Im Showdown hat jede Einheit ein eigenes Team (0..9), der Spieler ist Team 0.
- Farbe immer relativ zum Spieler: gleiches Team blau `KA.TEAM_COLORS[0]`, alle anderen rot `KA.TEAM_COLORS[1]`; der Spieler selbst gruen `#4be36a`.

## 4. Kern (`js/core`, fertig)

`KA.on/off/emit`, `KA.util.*`, `KA.RNG`, `KA.T` (Kacheltypen), `KA.tileBlocksMove/tileBlocksShot/tileBreakable`, `KA.DT` (1/60), `KA.TEAM_COLORS`.
`KA.viewport`: `{w,h,rotated,dpr,u,safe,toStage(cx,cy),onResize(fn)}`. **Hochformat wird per CSS um 90 Grad gedreht** - Touch-Koordinaten
deshalb IMMER mit `KA.viewport.toStage(e.clientX, e.clientY)` umrechnen, nie `getBoundingClientRect` + clientX mischen.
UI-Groessen in CSS: `calc(var(--u) * N)`. Die Buehne ist mindestens 165u breit und 100u hoch (20:9-Handys ca. 222u breit).
Notch-Abstaende: `var(--safe-l/t/r/b)`. Schriften: `var(--font-display)` (Titel/Zahlen), `var(--font-text)`.
**Alte WebViews (ab Chrome 80):** kein `inset` in CSS, kein `-webkit-text-stroke` + `paint-order` auf HTML-Text. Textkonturen kommen aus
`text-shadow:var(--ol-1|--ol-2|--ol-3)` (duenn, mittel, dick mit Fallschatten). Fehlt Flexbox-`gap`, traegt `<html>` die Klasse `no-flexgap`;
Layouts mit `gap` brauchen dafuer Ersatzraender (`.no-flexgap .x>*+*{margin-left:...}`).
Solange ein Eingabefeld den Fokus hat, friert `KA.viewport` die Buehnengroesse ein (Bildschirmtastatur).
Ebenen in `#stage`: `#gl` (WebGL) < `#overlay` (2D-Canvas fuer Namensschilder) < `#hud` < `#controls` < `#ui` < `#modal` < `#boot`.

`js/main.js` ist der Ablauf und zugleich das Beispiel, wie alle Schnittstellen aufgerufen werden - **bitte lesen**.

## 5. Daten

- `KA.BRAWLERS[id]`, `KA.BRAWLER_ORDER`, `KA.levelMul(level)`, `KA.RARITIES`, `KA.MAX_LEVEL`, `KA.GADGET_LEVEL`, `KA.STAR_LEVEL` (`js/data/brawlers.js`).
- `KA.SKINS[brawlerId] = [{ id:'default', name, price:0, palette:{...} , ...}, ...]` (`js/data/skins.js`, H4). Je Kaempfer 3 Skins inkl. `default`. `price` in Juwelen.
- `KA.MAPS[id] = { id, name, mode, theme:'desert'|'forest'|'ice'|'city', w, h, rows:[String] }`, `KA.MAP_LIST` = Array davon (`js/data/maps.js`, H2).

Kartenzeichen: `.` Boden, `#` Mauer, `X` unzerstoerbar (Rand), `B` Gebuesch, `W` Wasser, `C` Kiste (Mauer), `1`/`2` Startplaetze Team 0/1,
`P` Showdown-Start, `K` Kraftwuerfel-Kiste, `G` Kristallmine, `O` Ball-Start, `S`/`T` Tresor Team 0/1, `a`/`b` Torflaeche Team 0/1.
3v3-Karten: 21 breit x 33 hoch inkl. Rand, **punktsymmetrisch**. Showdown: 44 x 44, 10 `P`, mind. 14 `K`.

## 6. Simulation (H1, `KA.Sim`)

```js
sim = KA.Sim.create(setup)
setup = { mode, mapId, seed?, players:[{ name, brawlerId, level, skinId, team, isLocal, isBot, skill /*0..1*/, trophies }] }
sim.tick(dt)                 // immer KA.DT
sim.drainEvents()            // Array aller Ereignisse seit dem letzten Aufruf, leert die Liste
sim.unitById(id)
sim.setMove(id, mx, my)      // Laenge 0..1
sim.fireAttack(id, aim)      // aim = { dx, dy, mag } (normierte Richtung, mag 0..1 Anteil der Reichweite) oder null = Auto-Zielen; Rueckgabe bool
sim.fireSuper(id, aim)       // ebenso
sim.useGadget(id)            // Rueckgabe bool
sim.forfeit(localId)         // Niederlage, setzt + liefert sim.result
sim.damage(target, amount, src, opts)   // target = Unit|Structure; opts {knock:{dx,dy,dist}, type}
sim.heal(unit, amount, src)
sim.canSee(viewerTeam, unit)            // Gebuesch-/Tarnregeln
sim.nearestEnemy(unit, range, opts)     // nur sichtbare Ziele; opts {structures:true, lineOfSight:bool}
sim.lineOfSight(x0,y0,x1,y1)            // Projektil-Sicht
sim.breakTiles(x, y, r)
sim.spawnPickup({kind:'gem'|'cube', x, y, ...}), sim.spawnStructure({...}), sim.emit(type, data)
```

Zustand (nur lesen, ausser Sim/Modi):

```js
sim.time, sim.phase            // 'countdown' (3 s, keine Aktionen) | 'playing' | 'ended'
sim.countdown, sim.timeLeft, sim.mode (KA.Modes-Objekt), sim.modeState, sim.rng, sim.result
sim.map = { id, w, h, theme, tiles:Uint8Array, get(tx,ty), set(tx,ty,t), spawns:{0:[{x,y}],1:[...],P:[...]}, markers:{K:[],G:[],O:[],S:[],T:[]} }   // get ausserhalb = SOLID
sim.units[]       Unit
sim.projectiles[] { id, ownerId, team, kind, style, x, y, px, py, vx, vy, r, z /*Flughoehe*/, traveled, range, w /*Wellenbreite*/ }
sim.lobs[]        { id, ownerId, team, style, x0,y0,x1,y1, t, T, radius, x, y, z, px, py, pz }     // Wuerfe im Bogen
sim.areas[]       { id, ownerId, team, kind:'fire'|'heal'|'ice'|'warn'|'gas', style, x, y, r, t, T }  // t = Restzeit
sim.pickups[]     { id, kind:'gem'|'cube', x, y, px, py, z, t }
sim.structures[]  { id, kind:'turret'|'safe'|'box'|'mine', team, ownerId, x, y, r, hp, maxHp, facing, alive, boostT }
sim.ball          null | { x,y,px,py,z,vx,vy, carrierId }        // nur Krawallball

Unit = { id, name, brawlerId, def, skinId, level, team, isLocal, isBot, skill, trophies,
  x, y, px, py /*vorheriger Tick, fuer Interpolation*/, z, vx, vy, r, facing, aimAngle, mx, my,
  hp, maxHp, ammo /*0..3 fliessend*/, maxAmmo, superCharge /*0..1*/, gadgetUses, gadgetCd,
  alive, respawnT, invulnT, inBush, revealT, cloakT, hideAlpha?,
  slowT, slowMul, stunT, frozenT, speedT, speedMul, shieldT, shieldMul, burnT,
  air: null | { t, T, x0,y0,x1,y1, height },     // Sprung/Wurf: nicht treffbar, ignoriert Kacheln
  dash: null | {...}, busyT /*laeuft gerade eine Salve*/, attackT /*Zeit seit letztem Angriff*/, hurtT,
  gems, cubes, hasBall, stats:{ kills, deaths, damage, healing, taken, gemsPicked, goals } }
```

Regeln: 3 Munition; Regeneration nach 3 s ohne Schaden/Angriff (13 % maxHp pro Sekunde); Gebuesch versteckt vor Gegnern ab 2,2 Kacheln Abstand,
Angreifen oder Getroffenwerden deckt 1,0 s auf; Respawn 3 s (Modus entscheidet) mit 2,5 s Schutz (endet beim Angriff);
Bewegung mit Kreis-gegen-Kachel-Kollision und **Entlanggleiten** an Waenden; Einheiten schieben sich leicht auseinander; Kraftwuerfel +400 maxHp und +10 % Schaden.

**Ereignisse** (`{ type, t, ... }`), Verbraucher sind Renderer, HUD und Audio:

| type | Felder |
|---|---|
| `countdown` | n (3,2,1,0 = Los) |
| `attack` / `super` / `gadget` | unitId, kind, style, x, y, angle, aim |
| `shot` | unitId, style, x, y, angle (jedes einzelne Projektil einer Salve) |
| `hit` | x, y, style, targetId, ownerId |
| `projEnd` | x, y, style, reason:'range'/'wall'/'hit' |
| `damage` | targetId, srcId, amount, x, y, dmgType |
| `heal` | targetId, amount, x, y |
| `explosion` | x, y, r, style |
| `leap` / `land` | unitId, x, y, r |
| `dash` | unitId, x0, y0, x1, y1 |
| `tileBreak` | tx, ty, tile |
| `death` | unitId, killerId, x, y |
| `respawn` | unitId, x, y |
| `superReady` | unitId |
| `noAmmo` | unitId |
| `pickupSpawn` / `pickup` | id, kind, x, y / + unitId |
| `structureSpawn` / `structureDeath` | id, kind, x, y |
| `status` | unitId, status:'slow'/'stun'/'freeze'/'shield'/'speed'/'cloak' |
| `lightning` | x, y, r |
| `goal` | team, unitId, score |
| `ballKick` / `ballPick` | unitId, x, y |
| `announce` | key, text, team?, big? (HUD zeigt Banner) |
| `modeCountdown` | team, n (z. B. Kristall-Countdown) |
| `gas` | x0, y0, x1, y1 (Gasring schliesst sich) |
| `matchEnd` | result |

`sim.result = { winnerTeam /*-1 = Unentschieden*/, reason, duration, mvpId, placements /*nur Showdown: {unitId: Rang}*/, score:[a,b], units:[{ id, name, brawlerId, level, team, isLocal, stats }] }`

Zusatz-API: `sim.reviveUnit(u,x,y)`, `sim.startAir(u,x,y,{T,height,radius,onLand})`, `sim.autoAim(u,range)`, `sim.end({winnerTeam,reason,placements?,score?})`.
Ball-Physik, Tor-Erkennung und Gasring liegen beim jeweiligen Modus. Traegt eine Einheit den Ball, ruft die Sim `mode.onAction(sim, unit, 'attack'|'super', aim)` statt des Angriffs auf.
Umschlagfelder `type` und `t` eines Ereignisses haben immer Vorrang vor Datenfeldern.

**Zielen beim Tippen (Auto-Zielen):** naechster sichtbarer Gegner in Reichweite + 1; sonst Blickrichtung. Bei Projektilen mit leichter Vorhalte.

## 7. Modi (H2, `KA.Modes[id]`)

`KA.MODE_ORDER = ['gemgrab','showdown','ball','heist','knockout']`

```js
KA.Modes.gemgrab = {
  id, name:'Kristalljagd', desc, icon /*KA.Icons-Name*/, color, teams:2, teamSize:3, duration, respawn:true, respawnTime:3,
  init(sim), tick(sim, dt), onDeath(sim, unit, killer), onPickup(sim, unit, pickup), onStructureDeath(sim, s, killer), onTimeUp(sim),
  respawnPoint(sim, unit) /*optional*/, 
  hud(sim, localUnit) -> { left:{icon,value,color,sub}, right:{...}, center:{text,sub}, progress? },
  objective(sim, unit) -> { x, y, kind, weight }     // fuer die KI
}
```
Modus beendet per `sim.end({ winnerTeam, reason, placements? })` (H1 stellt `sim.end` bereit und ergaenzt Statistik + MVP).

- **Kristalljagd** 3v3: Mine spuckt alle 7 s einen Kristall; Team mit >= 10 und Vorsprung startet 15-s-Countdown; Tod laesst Kristalle fallen.
- **Letzter Krawall** (showdown) 10 Einzelspieler: Kisten -> Kraftwuerfel, Gas ab 60 s, Rang zaehlt, kein Respawn. Scheidet der Spieler aus, beendet main.js das Match nach 2,5 s (reason 'out').
- **Krawallball** (ball) 3v3: Ball tragen (kein Angriff), Angriff = Schuss, Super = harter Schuss; 2 Tore gewinnen; danach Verlaengerung ohne Mauern.
- **Tresorknacker** (heist) 3v3: gegnerischen Tresor zerstoeren, sonst mehr Rest-Prozent.
- **K.O.-Runde** (knockout) 3v3: kein Respawn, Best of 3 Runden, Gas nach 40 s.

`KA.BotManager.create(sim)` -> `{ tick(dt) }` steuert alle `unit.isBot`. `KA.Matchmaking.build({mode, mapId|null, brawlerId, level, skinId, trophies, playerName, difficulty?, seed?})` -> `setup`.

`KA.HUD`: `init(hudEl, overlayCanvas)`, `start(sim, localId, match)`, `handleEvents(events)`, `update(alpha, dt)`, `stop()`, `resize()`, `openPause()`.
Zeichnet Namensschilder/Leben/Munition/Schadenszahlen auf `#overlay` mit `KA.Renderer.project(x, y, height)`; Punktestand, Timer, Killfeed, Banner als DOM; Pause-Dialog ruft `KA.App.setPaused` / `KA.App.quitMatch`.

## 8. Rendering (H3)

- `KA.Textures.generate(onProgress)` async; `KA.Textures.get(name)` -> THREE.Texture.
- `KA.Gfx`: `init(canvas)`, `renderer` (der **einzige** WebGLRenderer der App), `setQuality('auto'|'low'|'mid'|'high')`, `quality`, `resize(w,h)`, `toon(color, opts)` -> geteiltes Toon-Material, `outline`-Helfer, `pixelRatio`.
- `KA.Renderer`: `init()`, `startMatch(sim, localId)`, `handleEvents(events)`, `render(alpha, dt, aim)`, `endMatch()`, `project(x, y, height)` -> `{x, y, visible}` in Buehnen-Pixeln, `shake(amount)`.
  `aim` = `null | { type:'attack'|'super', dx, dy, mag }` -> Zielvorschau passend zum Angriffstyp (Faecher, Linie, Wurfkreis, Sprungziel ...).
- Einheiten: `KA.Characters.create(...)` (H4) einhaengen, Position interpolieren, Ringe am Boden, Tarn-/Gebueschtransparenz.

## 9. Figuren + Audio (H4)

```js
c = KA.Characters.create(brawlerId, skinId, { outline:true, lod:'match'|'menu' })
c.object3D, c.height
c.update(dt, { moving, speed, facing, aimAngle, aiming, z, stunned, frozen, carrying, dead })   // setzt rotation selbst
c.play('attack'|'super'|'gadget'|'hit'|'spawn'|'win'|'lose'|'death'|'idleFun')
c.setOpacity(o)  c.flash('#ffffff', 0.12)  c.dispose()
KA.Characters.createTurret(skinId) -> { object3D, update(dt, {facing, firing}), dispose() }
KA.Portraits.generate(onProgress) async; KA.Portraits.get(brawlerId, skinId) -> dataURL (Brustbild, transparent, 256px); fehlende Skins werden lazy erzeugt
KA.MenuScene.init() / show({brawlerId, skinId, view:'lobby'|'detail'}) / set({...}) / hide() / render(dt) / rotate(dx) / celebrate()
KA.Audio.init() / unlock() / setVolumes({music, sfx}) / playMusic('menu'|'battle'|'overtime'|'victory'|'defeat'|null) / sfx(name, {vol, pitch, x, y})
        / handleEvents(events, sim, localUnit) / setListener(x, y) / suspend() / resume()
```

Wichtig fuer Aufrufer:
- `c.update` setzt `object3D.rotation.y` selbst (beim Zielen `aimAngle`, sonst `facing`) und wendet `st.z` intern als Hebung an. Von aussen nur `object3D.position.x/z` setzen, nie `position.y` aus z.
- `play('death')` haelt an, bis `play('spawn')` kommt. `win`/`lose` bleiben bis zum Neubau der Figur.
- `KA.Characters.warm(brawlerId, skinId, lod)` baut Figuren vor (gegen Ruckler beim Matchstart).
- `KA.Audio.handleEvents` spielt bei `matchEnd` selbst Sieg-/Niederlage-Musik. `playMusic('battle')` waehlt zufaellig zwischen zwei Stuecken. Der AudioContext entsteht erst in `unlock()`.

## 10. Eingabe (H1, `KA.Input`)

`init(el)`, `enable(sim, localId)`, `disable()`, `reset()`, `vibrate(ms)` (achtet auf die Einstellung `haptics`), `poll(dt)` -> `{ mx, my, aim, actions:[{type:'attack'|'super'|'gadget', aim|null}] }`, `setLeftHanded(bool)`.
Links schwebender Bewegungsstick, rechts Angriffsstick (Tippen = Auto-Zielen, Ziehen = Zielen, zurueck in die Mitte = Abbruch), Super-Knopf mit
Ladeanzeige (ebenfalls tippen/ziehen), Gadget-Knopf. Echtes Multitouch. Desktop: WASD + Maus, Leertaste/E Super, Q Gadget.

## 11. Menues + Fortschritt (H5)

`KA.Save.data` (localStorage, in try/catch, mit Migration und Schutz vor kaputten Daten):

```js
{ v, name, coins, gems, selected, selectedMode, selectedMap,
  brawlers: { [id]: { unlocked, level, pp, trophies, highest, skin, skins:[...] } },   // alle 10 IDs immer vorhanden
  settings: { music:0.6, sfx:0.8, quality:'auto', haptics:true, leftHanded:false, fullscreen:true, showFps:false },
  road:{ claimed:[...] }, quests:[...], shop:{...}, stats:{ matches, wins, kills, ... } }
```
`KA.Save.load() / save() / reset()`; `KA.Save.totalTrophies()`.
`KA.Progress.applyMatchResult({match, result, localId})` -> `{ outcome:'win'|'loss'|'draw', rank?, trophiesBefore, trophiesDelta, coins, powerPoints, isMvp, stats, players, quests, mode, brawlerId }`.
`KA.UI.init(uiEl, modalEl)`, `show(screenId, params)`, `back()`, `hideAll()`, `showResult(summary)`, `toast(text)`, `modal({...})`.
Bildschirme: lobby, brawlers, brawler (Detail), modes, shop, road (Trophaeenpfad), quests, profile, settings, result.
`KA.Icons.svg(name)` -> SVG-String mit `viewBox="0 0 64 64"`. Pflichtnamen: `gem trophy coin juwel powerpoint star skull ball safe sword shield heart gadget super attack settings
back play shop quest lock info sound music crown box clock user cube bot check cross pause home road refresh hand vibration speed`.

Zusatzmodule: `KA.Shop`, `KA.Quests`; `KA.Progress.upgrade/upgradeCost/claimRoad/roadState/roadClaimable/grant/syncUnlocks`. Zurueck-Taste: Dialog -> im Match Pause -> Bildschirm-Stapel -> Lobby fragt nach Beenden.

## 12. Tests

```bash
node tools/sim-test.js --n 2                 # Bots gegen Bots in allen Modi (ohne Browser, Modi laufen parallel)
node tools/smoke.js --query "auto=gemgrab&bot=1&speed=2" --shots 4,10 --out <scratch>   # echter Browser ueber file://
```
URL-Parameter: `auto=<modus>`, `brawler=<id>`, `map=<id>`, `bot=1` (KI spielt den Spieler), `speed=<x>`.
Software-Rendering in der Testumgebung ist langsam (einstellige FPS normal) - Leistung ueber `KA.Gfx.renderer.info` beurteilen.

## 13. Nachträge aus der Fehlerrunde

- **Angekündigte Einschläge:** `sim.delayed` hält verzögerte Treffer. Jeder braucht eine sichtbare Warnfläche
  (`spawnArea` mit `kind: 'warn'`, `t` = verstrichene Zeit, `T` = Dauer). Modi leeren `sim.delayed` beim Zurücksetzen (Tor, neue Runde).
- **Salven** (`burst`, `barrage`) bleiben auf den Zielpunkt gerichtet, auch wenn der Schütze dabei läuft (`salvoAngle` in `js/sim/abilities.js`).
- **`aim.mag`** wirkt nur bei Fähigkeiten mit Zielpunkt (Wurf, Sprung, Geschütz) und als Entfernung für Salven.
- **Showdown:** Besiegte lassen einen Teil ihrer Kraftwürfel fallen, mindestens einen.
- **Schwierigkeit und Bot-Verhalten** stehen vollständig in `KA.Matchmaking.TUNE` (`js/ai/matchmaking.js`), auch die Chance auszuweichen
  (`dodgeBase`, `dodgeSpan`). Werte nur dort ändern.
- **Klicksperre:** `UI.guardMs` verhindert, dass ein Tipp aus dem Match nach dem Bildschirmwechsel einen Menüknopf auslöst.
