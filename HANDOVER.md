# Handover: Zuglotse Coach (Stand 11.12.2026)

## Worum es geht
Schach-Trainings-App „Zuglotse Coach“: Man spielt gegen Stockfish (einstellbare Elo) und hat einen KI-Coach im Chat.
Jeder Nutzer trägt **seinen eigenen API-Schlüssel** (Gemini oder OpenAI) ein und zahlt selbst (BYOK).
Ergänzung zur Original-App `astromatz/zuglotse`, **ersetzt sie nicht**.

- Repo: https://github.com/astromatz/zuglotse-coach (öffentlich, GPLv3 wegen Stockfish.js)
- Live: https://astromatz.github.io/zuglotse-coach/ (GitHub Pages, Branch `main`, Root, kein Build)
- main steht auf `c1a3f75`. Erledigte Branches: `claude/coach-tempo`, `-ausfall`, `-modelle`, `-cache`, `-messung` (alle gemergt)

## Arbeitsregeln mit Mathias
- Deutsch. Kritischer Berater, kein Ja-Sager: unbequeme Wahrheit zuerst, kein Lob, Schlüsse mit [Wahrscheinlich], Lücken mit [Vermutung] markieren.
- Ablauf je Änderung: Vorschlag → Mathias stimmt zu → Branch `claude/<thema>` → testen → pushen → **erst nach ausdrücklichem „übernimm in main“ mergen** (ff-only). Ohne Freigabe nie nach main.
- Commits als `astromatz <astromatz@users.noreply.github.com>`, mit den Co-Authored-By/Claude-Session-Zeilen.
- Bei Änderung an `llm.js` die Cache-Nummer in `index.html` hochzählen (`llm.js?v=8` → `v=9`), sonst lädt der Browser alten Code. Das hat schon einmal einen Fehler ausgelöst.
- Die Cloud-Sitzung erreicht `astromatz.github.io` nicht. Ob eine Version live ist, prüft Mathias (Quelltext ganz unten: `llm.js?v=N`, oder die Zeitzeile).

## Aufbau (reines HTML/JS, keine Abhängigkeiten zum Bauen)
| Datei | Inhalt |
|---|---|
| `index.html` (~610 Zeilen) | UI, Partie, Training, Engine-Anbindung, Stellungs-Fakten (hängende Figuren, Fesselungen, Drohungen), Coach-Prompt `INSTR`, `ask()` |
| `llm.js` (~390 Zeilen) | BYOK-Schicht `window.ZLLM`: Gemini/OpenAI, Streaming, Werkzeugaufrufe, Wiederholungen, Ersatzmodell, Messung |
| `chess.js`, `stockfish-lite.js/.wasm`, `pieces.css` | Fremdbibliotheken (BSD-2 / GPLv3) |

**Engine:** Stockfish lite im Web Worker, eine serielle Warteschlange (`engine.go`), `ana(fen,{depth,time,mpv})` mit Cache.

**Coach-Ablauf (`ask()` in index.html):**
1. Engine-Analyse der Stellung (max. 5 s), bei „Was droht?“ zusätzlich `threats()` vorab.
2. Prompt = `INSTR` + Stellungskontext + Engine-Fakten + Gesprächsverlauf + Frage.
3. `sample(prompt,{tools,onText,onTool,onStatus,signal})` aus `llm.js` streamt die Antwort.
4. Werkzeuge für das Modell: `analyse_moves`, `opponent_threats`, `legal_moves` (max. 2 Runden, letzte Runde Werkzeuge aus).
5. Fehler → deutsche Meldung + **„Solange hilft die Engine: …“** (`engineHint()`, `threatText()`).
6. Nach Patzern: Engine-Hinweis sofort sichtbar (`m.eng`), Coach-Erklärung kommt danach.

**localStorage:**
- `zuglotse_ai_v1` {provider, apiKey, model}: geteilt mit der Original-Zuglotse, deren Modell wird nicht überschrieben
- `zlc_ai` {provider, model, fallback, choices}: nur Coach
- `zlc_busy` {model, until}: nach Ausweichen 5 min direkt das Ersatzmodell
- `zlc_think_<model>`: funktionierende Denkstufe je Modell
- `zlc_set`: Einstellungen (u. a. `times` = Zeitzeile anzeigen), `zlc_game`, `zlc_prof`

**llm.js-Verhalten (gewachsen, Schicht um Schicht):**
- Standard: `gemini-flash-latest`, Ersatz: neuestes festes `gemini-X.Y-flash` (aktuell `gemini-3.8-flash`). Flash-Lite nur als letzte Wahl, weil es Stellungen falsch liest (Beleg: „Springer auf e4“, obwohl dort ein Bauer stand).
- Denkstufe: Kette minimal → low → Budget 0 → Standard → ohne, je nach dem, was das Modell annimmt. `includeThoughts: true`.
- 503/5xx: 2 Wiederholungen (Pausen 1,2 s / 3 s), dann Ersatzmodell.
- 12 s ohne jede Ausgabe pro Versuch → Abbruch → Ersatzmodell (`FIRST_MS`).
- Zeitzeile: gesamt · erstes Wort · Engine vorab · Warteschlange · Denken · Schreiben · Überlastung · Versuche.

## Offenes Problem: Der Coach ist zu langsam oder fällt aus
Messwerte von Mathias:
- Früher (vor dem 12‑s-Limit): „Was droht?“ 45 s, „Tauschen?“ 51,5 s, davon 50,2 s bis zum ersten Wort.
- 503 „high demand“ von Google mehrfach.
- AI Studio direkt (3.8 Flash, volle Denkstufe): erstes Wort nach 7–8 s, fertig nach 19,5 s.
- Aktuell in der App: `⏱ 24,0 s gesamt · Versuche: gemini-flash-latest: 12 s ohne Ausgabe, gemini-3.8-flash: 12 s ohne Ausgabe`. In 12 s kam **kein einziges Byte**, auch keine Gedanken.

Nicht geklärt, warum die App langsamer ist als AI Studio. Kandidaten:
1. Google ist überlastet. [Wahrscheinlich]
2. API-Schlüssel (kostenlose Stufe?) wird bei Last nachrangig bedient, AI Studio nicht. [Vermutung]
3. Die Coach-Anfrage selbst (langer Prompt, Werkzeuge) ist langsam. [Vermutung, als alleiniger Grund unwahrscheinlich]

Selbstkritik: Das Ersatzmodell hängt sehr wahrscheinlich an derselben Google-Warteschlange und verdoppelt bei Überlastung nur die Wartezeit (24 s). Kommen Antworten typischerweise nach 13–15 s, bricht das 12‑s-Limit sie jedes Mal kurz vorher ab.
**Die Komplexität von llm.js ist ohne Diagnose gewachsen.** Jede Schicht bekämpft ein Symptom.

## Optionen (Empfehlung zuerst)
1. **Engine zuerst (empfohlen):** Die Standard-Knöpfe („Was droht?“, „Bester Zug?“, „Tauschen?“) sofort aus der Engine beantworten, mit Textbausteinen (`threatText()`, `engineHint()` existieren schon). Der KI-Coach erklärt nur auf Wunsch oder kommt hinterher. Dann ist Googles Latenz für den Kernnutzen egal. Freie Fragen bleiben bei der KI.
2. **llm.js vereinfachen:** Ein Modell, ein Versuch, Zeitlimit ~45 s mit sichtbarem Status. 12‑s-Limit, Ersatzmodell und Sticky-Ausweichen raus. Weniger Code, weniger Fehlerquellen, ehrlichere Wartezeit.
3. **Erst messen:** Knopf „Verbindung messen“ mit drei Anfragen ohne Limit: a) „Sag Hallo“ pur, b) mit der Denkstufe der App, c) die echte Coach-Anfrage. Ist schon a) langsam, liegt es an Google oder am Schlüssel, sonst am Prompt.
4. **Anderes Modell oder anderer Anbieter:**
   - OpenAI `gpt-4.1-mini` (ohne Reasoning) hat vermutlich eine kürzere Zeit bis zum ersten Wort. [Wahrscheinlich]
   - Gemini 2.5 Flash mit `thinkingBudget: 0`.
   - Bezahlstufe beim Gemini-Schlüssel, falls die kostenlose Stufe gedrosselt wird.
5. **Parallel statt nacheinander:** Ersatzmodell nach ~8 s zusätzlich starten, die schnellere Antwort gewinnt (bei langsamen Antworten doppelte Tokens). Nur sinnvoll, wenn sich die Wartezeiten der Modelle unterscheiden, was unklar ist.

Mathias hat noch nicht entschieden. Nächster Schritt: Option wählen lassen.

## Testen
Kein Testgerüst im Repo. Bisher: Playwright (vorinstalliert) gegen `python3 -m http.server 8765` im Repo-Ordner.
- Einfache Fälle: `page.route('https://generativelanguage.googleapis.com/**', …)` mit SSE-Antwort `data: {"candidates":[{"content":{"parts":[{"text":"…"}]}}]}\n\n`.
- Zeitverhalten (Streaming in Stücken): kleiner Node-Server auf Port 9000 mit CORS, der SSE mit Pausen schreibt, plus `addInitScript`, der `fetch` für generativelanguage-URLs auf `http://localhost:9000` umbiegt.
- Getestete Szenarien: Streaming beider Anbieter, Denkstufen-Kette, Rundengrenze, Abbruch, Patzer-Ablauf, 503-Wiederholungen, 12‑s-Limit pro Versuch, Ersatzmodell, Sticky, Migration alter Speicherstände, Modell-Auswahl, alte llm.js im Cache.
- Die Testskripte lagen nur im Scratchpad der alten Sitzung und sind weg. Bei Bedarf neu anlegen, gern unter `tests/` im Repo.
