# Handover: Zuglotse Coach (Stand 12.12.2026, ergänzt in der 2. Sitzung: Neubewertung des KI-Ansatzes)

## Worum es geht
Schach-Trainings-App „Zuglotse Coach“: Man spielt gegen Stockfish (einstellbare Elo) und hat einen KI-Coach im Chat.
Jeder Nutzer trägt **seinen eigenen API-Schlüssel** (Gemini oder OpenAI) ein und zahlt selbst (BYOK).
Ergänzung zur Original-App `astromatz/zuglotse`, **ersetzt sie nicht**.

- Repo: https://github.com/astromatz/zuglotse-coach (öffentlich, GPLv3 wegen Stockfish.js)
- Live: https://astromatz.github.io/zuglotse-coach/ (GitHub Pages, Branch `main`, Root, kein Build)
- main steht auf `02365ef` (`llm.js?v=9`). Dieser Branch `claude/handover` = main + diese Datei. **HANDOVER.md nie nach main übernehmen.**

## Arbeitsregeln mit Mathias
- Deutsch. Kritischer Berater, kein Ja-Sager: unbequeme Wahrheit zuerst, kein Lob, Schlüsse mit [Wahrscheinlich], Lücken mit [Vermutung] markieren.
- Ablauf je Änderung: Vorschlag → Mathias stimmt zu → Branch (die Cloud-Sitzung gibt meist einen Namen `claude/<zufall>` vor, der gilt) → testen → pushen → **erst nach ausdrücklichem „übernimm in main“ mergen** (ff-only). Ohne Freigabe nie nach main.
- Commits als `astromatz <astromatz@users.noreply.github.com>`, mit den Co-Authored-By/Claude-Session-Zeilen.
- Bei Änderung an `llm.js` die Cache-Nummer in `index.html` hochzählen (`llm.js?v=9` → `v=10`), sonst lädt der Browser alten Code.
- Die Cloud-Sitzung erreicht `astromatz.github.io` nicht. Ob eine Version live ist, prüft Mathias (Quelltext ganz unten: `llm.js?v=N`). Screenshots von Mathias zuerst darauf prüfen, ob sie schon die neue Version zeigen (am 12.12. kam einer von der alten).

## Aufbau (reines HTML/JS, keine Abhängigkeiten zum Bauen)
| Datei | Inhalt |
|---|---|
| `index.html` (~640 Zeilen) | UI, Partie, Training, Engine-Anbindung, Stellungs-Fakten (hängende Figuren, Fesselungen, Drohungen), Engine-Antworten `engineHint()`, Coach-Prompt `INSTR`, `ask()` |
| `llm.js` (~290 Zeilen) | BYOK-Schicht `window.ZLLM`: Gemini/OpenAI, Streaming, Werkzeugaufrufe, Denkstufen-Kette, 45-s-Grenze, Messwerte |
| `tests/coach.test.mjs` | Playwright-Browsertest (18 Prüfungen, Gemini simuliert) |
| `chess.js`, `stockfish-lite.js/.wasm`, `pieces.css` | Fremdbibliotheken (BSD-2 / GPLv3) |

**Engine:** Stockfish lite im Web Worker, eine serielle Warteschlange (`engine.go`), `ana(fen,{depth,time,mpv})` mit Cache.

**Coach-Ablauf seit 12.12. („Engine zuerst“):**
1. Knöpfe „Mein letzter Zug?“, „Bester Zug?“, „Was droht?“, „Tipp“, „Tauschen?“ (`ENG_KINDS`): `engineHint(kind)` antwortet sofort, steht als `m.eng` oben in der Nachricht. Das läuft **vor** der Warteschlange `queue`, wartet also nie hinter einer laufenden KI-Antwort.
   - Tipp: Regeln nach dem besten Zug (Matt → Schlagzug → Schach → eigene gefährdete Figur → Rochade → „Zug mit deinem Springer …“), ohne den Zug zu nennen.
   - Tauschen: bis zu 4 Schlagzüge, je Engine-Bewertung (gut / spielbar / schwächer / schlecht), plus bester Zug.
2. Danach erklärt die KI automatisch; der Prompt sagt ihr, dass der Schüler die Engine-Antwort schon sieht.
3. Ohne Schlüssel: nur die Engine-Antwort.
4. Status zählt Sekunden hoch („Coach denkt nach … 12 s“), nur der Text wird ersetzt (kein Neuaufbau, kein Scrollen).
5. Fehler der KI unter einer Engine-Antwort: „(Keine Erklärung vom Coach: …)“. Ohne Engine-Antwort wie bisher: Meldung + „Solange hilft die Engine“.
6. Patzer-Meldung (`mistake()`) unverändert: Engine-Hinweis sofort, KI danach.
7. Nicht umgestellt: Knöpfe im Fehler-Training, „Pläne?“, freie Fragen (nur KI).

**llm.js seit 12.12. (Option 2 umgesetzt):** ein Modell, ein Versuch, `LIMIT_MS = 45000` für die ganze Antwort (alle Werkzeug-Runden). Entfernt: 12-s-Limit, Ersatzmodell, Sticky-Ausweichen, 503-Wiederholungen. Geblieben: Denkstufen-Kette minimal → low → Budget 0 → Standard → ohne (bei 400 „think“ nächste Stufe, je Modell gemerkt in `zlc_think_<model>`), `includeThoughts: true`, Modellwahl in den Einstellungen.

**localStorage:**
- `zuglotse_ai_v1` {provider, apiKey, model}: geteilt mit der Original-Zuglotse, deren Modell wird nicht überschrieben
- `zlc_ai` {provider, model, choices}: nur Coach (altes Feld `fallback` wird ignoriert)
- `zlc_busy`: veraltet, wird beim Laden gelöscht
- `zlc_think_<model>`, `zlc_set` (u. a. `times` = Zeitzeile), `zlc_game`, `zlc_prof`

## Messwerte und Stand der Diagnose
Live mit v=9, Modell `gemini-flash-latest`, Denkstufe low (Screenshot Mathias, 12.12.):
- „Tauschen?“: 23,3 s gesamt, erstes Wort 22,2 s, Schreiben 1,1 s, „Denken 0,0 s“
- „Was droht?“: 28,8 s gesamt, erstes Wort 27,9 s, Schreiben 0,8 s
- Engine-Antworten kamen sofort. KI-Inhalt schachlich stimmig.

Schlüsse:
- **Das alte 12-s-Limit war die Ursache der Ausfälle**: Antworten kommen nach 22–28 s, wurden vorher kurz davor abgebrochen.
- Langsam bleibt es: Faktor ~3 gegenüber AI Studio (erstes Wort 7–8 s, 3.8 Flash, volle Denkstufe). Ursache offen.
- **Die Zeitzeile ist irreführend:** „Warteschlange“ = Zeit bis zum ersten Byte. „Denken 0,0 s“ heißt nur, dass keine Gedanken-Zusammenfassungen kamen, nicht, dass nicht gedacht wurde. Warteschlange und verdecktes Denken sind so nicht trennbar. [Wahrscheinlich]
- Puffer bis 45 s nur 17–22 s; an schlechten Tagen reicht das vermutlich nicht. [Wahrscheinlich]

Kandidaten für die 22–28 s:
1. `gemini-flash-latest` ist ein Alias und zeigt auf ein anderes (langsameres) Modell als AI Studio. [Vermutung]
2. Kostenlose Stufe des Schlüssels wird nachrangig bedient. [Vermutung]
3. Werkzeug-Deklarationen oder langer Prompt verlangsamen die Anfrage. [Vermutung]

## Neubewertung „API-Ansatz radikal überdenken“ (2. Sitzung 12.12.) – Entscheidung offen
Anlass: Mathias hält den Weg für eine Sackgasse. Die letzten 8 Commits haben alle an Symptomen gedreht (Frist 12→45 s, Ersatzmodell, Wiederholungen, Denkstufen-Kette, Zeitzeile).

Befunde:
- Prompt gemessen (Testpartie, „Tauschen?“/„Was droht?“): 3 900–4 600 Zeichen + 1 000 Zeichen Werkzeugbeschreibung, grob 1 500 Tokens. Kandidat 3 (langer Prompt) ist damit praktisch raus.
- `gemini-flash-latest` zeigt laut Drittquellen derzeit auf Gemini 3.8 Flash. Dort gibt es laut Googles Tabelle (nur aus zweiter Hand gelesen) kein `minimal`; genau deshalb fiel die App auf `low`. `low` denkt weiter, Dritte messen dabei Tausende Denk-Tokens. 22–28 s bei ~1 s Schreiben passen zu 2 000–4 000 verdeckten Denk-Tokens. → Hauptursache [Wahrscheinlich] verdecktes Denken, nicht Warteschlange.
- Die App liest `usageMetadata.thoughtsTokenCount` nicht aus. „Denken 0,0 s“ war deshalb kein Beleg. Mit diesem Feld ist die Frage ohne Messknopf klärbar.
- Unser Prompt lädt zum Denken ein („Rate nie“, „prüfe mit analyse_moves“, „zähle Angreifer“).
- Korrektur: Die Cloud-Sitzung erreicht `generativelanguage.googleapis.com` (ohne Schlüssel antwortet Google selbst mit 403). Mit Mathias' Schlüssel (sicheres Formular, nie im Chat) kann Claude direkt messen.
- Schachstudio (`schachstudio-…chatgpt.site`, steht in der Netzfreigabe): keine Engine, keine API. Das Brett speichert die Stellung, ChatGPT im parallelen Chat ist der Coach, dazu „Stellung für Chat kopieren“.

Kernproblem: Das Sprachmodell wird als Schach-Denker benutzt (Werkzeuge, Wahrheitsregeln). Rechnen kann die Engine; die KI soll nur noch formulieren.

Optionen:
- **A (Empfehlung) „Engine denkt, KI formuliert“:** ein Aufruf, keine Werkzeuge, Modell mit `minimal` (aktuelles Flash-Lite), kurzer Prompt nur mit den Fakten zur Frage. Freie Fragen: Züge aus dem Fragetext vorab von der Engine prüfen (`moveChecks` erweitern). Zeitzeile zeigt Denk-Tokens. Erwartung erstes Wort 1–3 s [Vermutung].
- **B „Regel-Coach“:** Erklärungen aus Mustern, ohne KI. Als Unterbau sinnvoll, als Ersatz zu aufwendig und zu hölzern.
- **C „Übergabe an Chat-App“:** Knopf kopiert einen geprüften Stellungsbericht für Claude/ChatGPT. Ergänzung für Tiefenfragen, kein Live-Coach.
- Abbruchkriterium für A: Denk-Tokens ~0, erstes Wort aber weiter >10 s → dann liegt es an der Gratis-Stufe, nicht am Ansatz → KI-Erklärung nur auf Klick oder OpenAI `gpt-4.1-mini`.
- Optional vorher Schritt 0: Claude misst hier mit Mathias' Schlüssel (heutiger Aufbau gegen A, je 5×: Denk-Tokens, erstes Wort, Textqualität).

Offen: Mathias entscheidet A/B/C und ob Schritt 0 vorher.

## Nächste Schritte der 1. Sitzung (überholt durch die Neubewertung oben)
1. **Mathias, ohne Code:** in ⚙︎ das Modell `gemini-3.8-flash` wählen, 2 Knöpfe drücken, Zeitzeile vergleichen. Prüft Kandidat 1.
2. **Kleine Korrekturen (Claude, nach Freigabe):**
   - `threatText()`: trennen in „Bei dir gefährdet“ und „Beim Gegner ungedeckt (deine Chance)“. Heute steht z. B. „Achtung: Schwarz: Bauer d4 … (ungedeckt)“ unter Achtung, obwohl es eine Chance für Weiß ist.
   - Zeitzeile: „bis zur ersten Ausgabe“ statt „Warteschlange“.
3. **Falls 1 nichts bringt: Option 3 (messen):** Knopf „Verbindung messen“ mit a) „Sag Hallo“ pur, b) mit der Denkstufe der App, c) echte Coach-Anfrage mit Werkzeugen, d) dieselbe ohne Werkzeuge.
4. Danach ggf. Option 4: anderes Modell (Gemini 2.5 Flash mit `thinkingBudget: 0`), OpenAI `gpt-4.1-mini`, Bezahlstufe.

Weitere Ideen, nicht besprochen: Knöpfe im Fehler-Training ebenfalls „Engine zuerst“; KI-Erklärung nur auf Klick („Warum?“) statt automatisch, um Tokens zu sparen.

## Testen
- `python3 -m http.server 8765` im Repo-Ordner, dann `node tests/coach.test.mjs` (Playwright ist in der Cloud-Sitzung vorinstalliert).
- Der Test lädt eine Partie (1.e4 e5 2.Sf3 Sc6 3.Lc4 Sf6 4.Sg5 d5 5.exd5 Sxd5) per localStorage und simuliert Gemini über `page.route`.
- Geprüft: alle Engine-Knöpfe ohne Schlüssel, Pfeil bei „Bester Zug?“, Löschen von `zlc_busy`, Engine-Antwort sofort bei laufender KI, Sekunden im Status, genau eine Anfrage pro Frage, 503 ohne Wiederholung, 45-s-Grenze (mit `page.clock` auf einer leeren Seite, die nur `llm.js` lädt).
- Nicht automatisch getestet: Patzer-Ablauf nach dem Umbau, OpenAI-Pfad (nur Syntax), echtes Gemini (der Host ist aus der Cloud-Sitzung erreichbar, gemessen werden kann nur mit Mathias' Schlüssel).
