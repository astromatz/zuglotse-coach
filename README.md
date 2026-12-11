# Zuglotse Coach

Schach spielen gegen eine einstellbare Engine, mit einem Coach-Chat neben dem Brett. Der Coach erklärt den letzten Zug, den besten Zug, Drohungen, Pläne und Tauschentscheidungen und meldet sich bei Fehlern mit der Möglichkeit, den Zug zurückzunehmen. Aus eigenen Fehlern entstehen Übungsaufgaben mit Wiederholung, dazu Auswertung und Fortschritt pro Partie.

Die Schwester-App zum Aufbauen, Fotografieren und Analysieren von Stellungen ist [Zuglotse](https://github.com/astromatz/zuglotse).

**Live:** <https://astromatz.github.io/zuglotse-coach/>

## Was ohne und was mit KI-Schlüssel geht

| | ohne Schlüssel | mit eigenem Schlüssel |
|---|---|---|
| Partie gegen Stockfish (400–1600 Elo) | ✓ | ✓ |
| Fehlermarkierung, Zurücknehmen, besserer Zug als Pfeil | ✓ | ✓ |
| Fehler-Training und Fortschritt | ✓ | ✓ |
| Coach-Chat mit Erklärungen | – | ✓ |

Der Coach-Chat nutzt **Google Gemini** oder **OpenAI** mit dem eigenen API-Schlüssel der Nutzerin oder des Nutzers (Einstellungen ⚙︎ → KI-Coach). Die Kosten trägt also, wer den Schlüssel einträgt.

* Der Schlüssel liegt nur im Browser (`localStorage`, Eintrag `zuglotse_ai_v1`) und geht direkt an den gewählten Anbieter, an keinen anderen Server.
* Zuglotse und Zuglotse Coach liegen unter derselben Adresse `astromatz.github.io` und teilen sich deshalb den Schlüssel: Wer ihn in einer App einträgt, hat ihn in beiden. Das Modell wählt jede App für sich.
* Empfehlung: beim Anbieter ein Ausgabenlimit setzen und den Schlüssel auf fremden Geräten wieder löschen.
* Damit der Coach nichts erfindet, lässt er Züge über die lokale Engine prüfen (Werkzeuge `analyse_moves`, `opponent_threats`, `legal_moves`). Kleine Modelle halten sich daran weniger zuverlässig.

## Datenschutz

Partien, Fortschritt und Übungsaufgaben bleiben auf dem Gerät. Bei einer Frage an den Coach gehen Stellung, Zugliste und die Frage an den gewählten KI-Anbieter.

## Technik

Reines HTML und JavaScript ohne Build-Schritt.

```text
index.html           App (Brett, Partie, Coach, Training, Einstellungen)
llm.js               Anbindung Gemini / OpenAI inkl. Werkzeug-Schleife
chess.js             Regeln und Zuggenerierung (chess.js, BSD-2-Clause)
stockfish-lite.*     Stockfish als WebAssembly im Web Worker (GPLv3)
pieces.css           Schachfiguren-Schrift
```

Lokal testen:

```bash
python3 -m http.server 8000
```

Dann <http://localhost:8000> öffnen. Ein direktes Öffnen der Datei funktioniert nicht, weil der Browser den Engine-Worker sonst blockiert.

## Hosting auf GitHub Pages

Settings → Pages → Build and deployment → Source: **Deploy from a branch**, Branch `main`, Ordner `/ (root)`.

## Lizenz

GPLv3 (siehe `LICENSE`), weil Stockfish unter der GPLv3 steht. chess.js © Jeff Hlywa, BSD-2-Clause.
