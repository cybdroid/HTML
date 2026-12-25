# Krawall Arena

Ein Top-Down-Arena-Brawler fürs Handy: 3 gegen 3, Trophäen, Kämpfer mit Fähigkeiten, Skins und Trophäenpfad.
Reines HTML, CSS und JavaScript mit three.js. Kein Server, kein Netz, keine Abhängigkeiten. Das Spiel läuft direkt
aus der Datei `index.html`, also auch per `file://` und im WebView eines HTML-zu-APK-Konverters.

## Steuerung

**Handy (Querformat):**
- Links auf den Bildschirm tippen und ziehen: Der Kämpfer läuft in diese Richtung.
- Rechts tippen: schießt automatisch auf den nächsten Gegner.
- Rechts ziehen: zielt genauer, loslassen feuert. Zurück in die Mitte ziehen bricht ab.
- Super-Knopf: lädt sich durch Angriffe auf. Tippen oder ziehen.
- Gadget-Knopf: ab Stufe 3 des Kämpfers.

**PC (zum Testen):** WASD oder Pfeiltasten bewegen, Leertaste schießt, E ist das Super, Q das Gadget. Die Touch-Sticks gehen auch mit der Maus.

Zurück-Taste (Android oder Browser): schließt einen Dialog, geht einen Bildschirm zurück, pausiert im Match.

## Starten

1. `index.html` im Browser öffnen. Das Spiel dreht sich im Hochformat automatisch ins Querformat.
2. Oder mit Parametern direkt ein Match starten, zum Beispiel `index.html?auto=gemgrab&brawler=vega&bot=1`.
   Weitere Parameter: `map=<id>`, `speed=<x>` (Testgeschwindigkeit).

Der Spielstand liegt im Browser (`localStorage`, Schlüssel `krawall-arena.save`). In den Einstellungen lässt er sich löschen.

## Einzeldatei bauen

```bash
node tools/build.js
```

Ergebnis:
- `dist/index.html`: alles in einer Datei (CSS, JavaScript, Schriften, Manifest-Infos und Icon eingebettet).
- `dist/krawall-arena.zip`: `index.html` und `icon-512.png` an der Wurzel. Das ist das Paket für den Konverter.

Das Skript prüft am Ende, ob in der Ausgabe noch externe Verweise stehen, und bricht sonst mit Fehler ab.

## Zur APK

**Mit einem HTML-zu-APK-Konverter** (er muss lokale Dateien als ZIP oder einzelne HTML-Datei annehmen):
1. `dist/krawall-arena.zip` hochladen, Startdatei `index.html`.
2. Ausrichtung auf **Querformat** stellen, **Vollbild** einschalten.
3. **JavaScript** und **DOM-Storage** (localStorage) einschalten. Ohne DOM-Storage geht der Spielstand verloren.
4. Icon: `assets/icon-512.png` (wird vom Build in das ZIP übernommen).
5. Falls der Konverter Berechtigungen abfragt: nur **Vibration** (`android.permission.VIBRATE`), sonst keine. Internet wird nicht gebraucht.
6. Bauen, auf dem Gerät testen. Die Zurück-Taste sollte Menüs schließen und nicht die App beenden.

Voraussetzung auf dem Handy: Android System WebView ab Version 80 (Anfang 2020) mit WebGL. Auf aktuellen Geräten ist das immer erfüllt.

**Alternative mit Android WebView (wenige Zeilen):** Ein leeres Android-Projekt anlegen, `dist/index.html` nach
`app/src/main/assets/` kopieren und die WebView so einstellen:

```java
WebSettings s = webView.getSettings();
s.setJavaScriptEnabled(true);
s.setDomStorageEnabled(true);
s.setMediaPlaybackRequiresUserGesture(false);
webView.loadUrl("file:///android_asset/index.html");
// Zurück-Taste: erst im Spiel zurückgehen, sonst beenden
@Override public void onBackPressed() { if (webView.canGoBack()) webView.goBack(); else super.onBackPressed(); }
```

Die Ausrichtung im Manifest auf `sensorLandscape` setzen.

## Projektaufbau

| Ordner | Inhalt |
|---|---|
| `index.html` | Einstieg und Ladereihenfolge der Skripte |
| `docs/ARCHITECTURE.md` | Verbindlicher Vertrag zwischen allen Modulen |
| `js/core` | Namespace, Ereignisse, Mathe, Viewport (Querformat) |
| `js/data` | Kämpfer, Skins, Karten |
| `js/sim`, `js/ai` | Simulation, Modi, Bots (ohne DOM) |
| `js/render`, `js/characters`, `js/audio`, `js/input` | Grafik, Figuren, Ton, Eingabe |
| `js/meta` | Spielstand, Fortschritt, Shop, Quests |
| `js/ui` | Icons, Menü-Gerüst, Bildschirme, HUD |
| `css` | Grundgerüst, Schriften, Menü-Oberfläche |
| `tools` | Build, Simulationstest, Rauchtest im Browser |
| `vendor` | three.js und Lizenzen |

Tests: `node tools/sim-test.js --n 2` lässt Bots in allen Modi gegeneinander spielen.

## Lizenzen

- three.js (`vendor/three.min.js`): MIT, Lizenztext in `vendor/three.LICENSE.txt`.
- Schriften Lilita One und Nunito (eingebettet in `css/fonts.css`): SIL Open Font License 1.1, Lizenztexte in
  `vendor/lilita-one.LICENSE.txt` und `vendor/nunito.LICENSE.txt`.
- Alle Figuren, Karten, Texte, Sounds und Icons sind eigenes Werk.
