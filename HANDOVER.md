# Handover: Zuglotse Coach (Stand 16.12.2026, 4. Sitzung)

## Aktueller Stand (16.12.) – gilt vor allem, was weiter unten steht
- **Live:** main `6006aca` (PR #9 Fazit, PR #10 Statistik mit automatischer Analyse, `stats.js?v=1`). Mathias am 16.12.: „App funktioniert gut.“
- **Wartet auf Mathias' Merge:** Branch `claude/sicherung-erinnerung` (`backup.js?v=2`): Erinnerung nach 14 Tagen, Rückfrage vor dem Ersetzen neuerer Daten.
  - `ZLBAK.remind()` und `ZLBAK.missing()` in `backup.js`; `zlc_backup_at` und `zlc_backup_later` gehören zum Gerät und stehen nicht in der Datei.
  - Wiederherstellen ersetzt, es führt nicht zusammen. Bewusst so gelassen.
- **Aufbau der Statistik (live):**
  - `stats.js`: Eröffnungsliste (Erkennung über die Stellung) und Zusammenfassung; Anzeige in `renderStat()` in `index.html`.
  - `zlc_stat`: ein kleiner Eintrag je Partie (max. 500). `zlc_imp` hält jetzt 40 volle Analysen, die ältesten weichen zuerst.
  - Automatische Analyse `runBatch()`: rechnet mit `calc()` ohne Zwischenspeicher, wartet bei laufender Zugprüfung und geöffneter Analyse, `set.batch` = an/aus.
  - Die Analysefunktionen (`recR`, `evAt`, `wholeR` …) nehmen die Partie als letzten Parameter, Standard ist die geöffnete (`R`).
- **Erkenntnis:** Die Engine-Urteile hängen von der Vorgeschichte ab (Hash). Derselbe Zug war mal Patzer, mal ungenau (in 3 von 11 Läufen unter Last). Deshalb prüft `needsDeep()` auch knappe „ungenau“-Fälle mit Tiefe 14; danach 8 von 8 Läufen gleich. Kleine Schwankungen bleiben.
- Messung im Container: 66 Halbzüge 14 s, davon 4 s Tiefenprüfung. iPhone ungemessen.
- Mathias' Entscheidungen: alle drei Statistikteile zusammen, automatische Analyse, Fortschritt zieht in die Statistik um, Layout darf angepasst werden.
- Ideen, nicht besprochen: KI-Einschätzung zur Statistik, Zeitnot aus `%clk`, ab einer Stellung gegen die Engine weiterspielen.

## Worum es geht
Schach-Trainings-App „Zuglotse Coach“: Man spielt gegen Stockfish (einstellbare Elo) und hat einen KI-Coach im Chat.
Jeder Nutzer trägt **seinen eigenen API-Schlüssel** (Gemini, OpenAI oder Claude) ein und zahlt selbst (BYOK).
Ergänzung zur Original-App `astromatz/zuglotse`, **ersetzt sie nicht**.

- Repo: https://github.com/astromatz/zuglotse-coach (öffentlich, GPLv3 wegen Stockfish.js)
- Live: https://astromatz.github.io/zuglotse-coach/ (GitHub Pages, Branch `main`, Root, kein Build)
- main steht auf `9e38a31` (`llm.js?v=11`, Gemini/OpenAI/Claude, PR astromatz/zuglotse-coach#2 und #3, von Mathias übernommen). Mathias am 12.12.: „Die App funktioniert komplett inkl. API für gpt und Claude.“ Davor `fc05586` (Variante A, PR #1, „blitzschnell“). Dieser Branch `claude/handover` = main + diese Datei. **HANDOVER.md nie nach main übernehmen.**

## Arbeitsregeln mit Mathias
- Deutsch. Kritischer Berater, kein Ja-Sager: unbequeme Wahrheit zuerst, kein Lob, Schlüsse mit [Wahrscheinlich], Lücken mit [Vermutung] markieren.
- Ablauf je Änderung: Vorschlag → Mathias stimmt zu → Branch (die Cloud-Sitzung gibt meist einen Namen `claude/<zufall>` vor, der gilt) → testen → pushen → **erst nach ausdrücklichem „übernimm in main“ mergen** (ff-only). Ohne Freigabe nie nach main.
- Commits: Ein Hook der Cloud-Umgebung verlangt seit 12.12. `Claude <noreply@anthropic.com>` (signiert, sonst „Unverified“); frühere Commits liefen als `astromatz`. Mit Co-Authored-By/Claude-Session-Zeilen.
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
- ~~These „verdecktes Denken“~~ **durch Messung widerlegt** (siehe unten). „Denken 0,0 s“ in der Zeitzeile stimmte.
- Die Cloud-Sitzung erreicht `generativelanguage.googleapis.com`. Mathias' Schlüssel liegt seit 12.12. als Netzwerk-Geheimnis in der Cloud-Umgebung (Header `Authorization: Bearer`; funktioniert nur über Googles OpenAI-kompatible Schnittstelle `/v1beta/openai/…`, die native Schnittstelle lehnt Bearer-Schlüssel ab). Löschbar in den Umgebungseinstellungen.
- Verfügbar für den Schlüssel (Auszug): `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.6-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-latest`, `gemini-flash-lite-latest`. Gemini 2.5 ist für neue Nutzer gesperrt (404).

**Messung 12.12. (aus der Cloud, US-Rechenzentrum, Gratis-Stufe, Testpartie):**
| Aufbau | erstes Wort | Denk-Tokens |
|---|---|---|
| „Sag kurz Hallo.“ – flash-latest / 3.8 / 3.6 Flash | 15–37 s, einmal 503 „high demand“ | 0–~200 |
| „Sag kurz Hallo.“ – 3.5-flash-lite, 3.1-flash-lite, flash-lite-latest | 0,4–1,0 s | 0 |
| Coach heute (flash-latest, `low`, Werkzeuge) „Tauschen?“/„Was droht?“ | 20–36 s, einmal 503 | 0 |
| Variante A (Flash-Lite, `minimal`, kurzer Prompt, ohne Werkzeuge) | 0,5–1,3 s (ganze Antwort ~1 s) | 0 |
| Flash-Lite mit heutigem Prompt + Werkzeugen | 0,4–0,7 s (rief keine Werkzeuge auf) | 0 |

- **Ursache der 22–28 s: Auslastung/Warteschlange der Flash-Modelle**, nicht Denken, nicht Prompt, nicht Werkzeuge. Derselbe Schlüssel ist mit Flash-Lite ~30× schneller.
- **Preis: Qualität.** Flash (heute) schrieb in beiden Fällen schachlich richtig (Sxf7 Kxf7 Df3+ greift Sd5 doppelt an; Sg5 hängt). Flash-Lite in 3 von 6 Beispielen mit Fehlern: „Sxf7 setzt den König ins Schach“ (falsch), „bedroht deinen Springer auf c3“ (gibt es nicht, kam aus der Drohfolge „Sd4 Sc3 Dxg5“), einmal alles fett. Stichprobe klein.
- Schachstudio (`schachstudio-…chatgpt.site`, steht in der Netzfreigabe): keine Engine, keine API. Das Brett speichert die Stellung, ChatGPT im parallelen Chat ist der Coach, dazu „Stellung für Chat kopieren“.

Kernproblem: Das Sprachmodell wird als Schach-Denker benutzt (Werkzeuge, Wahrheitsregeln). Rechnen kann die Engine; die KI soll nur noch formulieren.

Optionen:
- **A (Empfehlung) „Engine denkt, KI formuliert“:** ein Aufruf, keine Werkzeuge, Modell mit `minimal` (aktuelles Flash-Lite), kurzer Prompt nur mit den Fakten zur Frage. Freie Fragen: Züge aus dem Fragetext vorab von der Engine prüfen (`moveChecks` erweitern). Zeitzeile zeigt Denk-Tokens. Erwartung erstes Wort 1–3 s [Vermutung].
- **B „Regel-Coach“:** Erklärungen aus Mustern, ohne KI. Als Unterbau sinnvoll, als Ersatz zu aufwendig und zu hölzern.
- **C „Übergabe an Chat-App“:** Knopf kopiert einen geprüften Stellungsbericht für Claude/ChatGPT. Ergänzung für Tiefenfragen, kein Live-Coach.
- Nach der Messung: A bleibt richtig, Schwerpunkt verschiebt sich von „Denken abschalten“ zu **„Flash-Lite + Fakten so vorkauen, dass Lite nichts falsch ableiten kann“** (Fakten als fertige Sätze statt roher Zugfolgen; Drohungen ohne Folgezüge des Schülers; Format-Regel gegen Fettdruck).
- Sofort ohne Code möglich: Mathias wählt in ⚙︎ das Modell `gemini-flash-lite-latest` und prüft Tempo und Fehler auf dem iPhone.

**Variante A umgesetzt (Mathias: „Variante A“), Branch `claude/coach-flash-lite`, Commit `713f203`, noch NICHT in main:**
- llm.js: Standard `gemini-flash-lite-latest`; wer noch `gemini-flash-latest` gespeichert hat, wird einmalig umgestellt (`zlc_ai.v = 2`). Ein Aufruf, keine Werkzeuge, Denkstufen-Kette minimal → low → Budget 0 → ohne (gemerkt in `zlc_think2_<model>`). `usageMetadata.thoughtsTokenCount` → Zeitzeile „Denk-Tokens“. Modellauswahl: große Flash/Pro als „(oft sehr langsam)“ beschriftet. `llm.js?v=10`.
- index.html: neuer kurzer Prompt („nur formulieren, nichts erfinden, Schach nur wo es steht“). `say()` erzählt Folgen als Sätze („Weiß: Springer g5 schlägt Bauer f7 (Sxf7) → …“, Bilanz am Ende) und schneidet nicht mitten im Abtausch ab. FEN nicht mehr im Prompt (nur noch im Training). Freie Fragen: geprüfte Züge mit dem eigenen Zug in der Folge. Drohungen: Schlagzug bei fast gleicher Bewertung zuerst, Gewinn nur bei der Hauptdrohung, Engine-Text trennt „bei dir gefährdet“ und „deine Chance“. Werkzeuge (`TOOLS`) entfernt.
- Live-Messung mit Mathias' Schlüssel (8 Fragen, 3 Stellungen + Patzer-Meldung, 2 Lite-Modelle): erstes Wort Median 0,7 s, max 0,9 s; keine harten Schachfehler mehr (vorher 3 von 6). Ein Fehler kam aus unseren Fakten (Lxd5 als Figurverlust statt Tausch) und ist behoben.
- `gemini-3.5-flash-lite` lieferte nach ~40 Anfragen 429 (Gratis-Kontingent pro Modell).
- Test: 23 Browserprüfungen grün (neu: keine Werkzeuge, minimal, Umstellung auf Lite, Prompt ohne FEN).
- Nicht geprüft: echtes Gemini über die native Schnittstelle (`x-goog-api-key`, nur auf Mathias' Gerät), OpenAI-Pfad, Training-Prompts mit Lite.

**Live seit 12.12. (main `fc05586`), von Mathias auf dem iPhone bestätigt: „blitzschnell“.**

## Nächstes Thema: Anbieter OpenAI (GPT) und Anthropic (Claude) – Auftrag Mathias 12.12.
- **OpenAI ist schon eingebaut** (Standard `gpt-4.1-mini`, Denkstufe `minimal` bei gpt-5, `low` bei o-Modellen), aber **nie mit echtem Schlüssel getestet**, Standardmodell ungemessen.
- **Claude fehlt.** Browser-Zugriff geht direkt (Header `anthropic-dangerous-direct-browser-access: true`, CORS erlaubt).
- **Falle gemeinsamer Speicher:** Die Original-Zuglotse (`lib/ai-providers.ts`, `app/_components/chess-app.tsx`) liest `zuglotse_ai_v1.provider` als „openai, sonst gemini“. Ein Claude-Schlüssel dort würde in Zuglotse als Gemini-Schlüssel an Google gehen. Claude-Schlüssel deshalb nur in einem Coach-eigenen Speicher ablegen.
- **Umgesetzt und live (main `9e38a31`, `llm.js?v=11`, PR #2 und #3), von Mathias mit echten Schlüsseln bestätigt:** Claude als dritter Anbieter (Standard `claude-haiku-5-5`, Denken aus + Stufe low, Kette bei 400), Schlüssel je Anbieter in `zlc_keys` (Claude nie in `zuglotse_ai_v1`), Tipp auf Anbieter schaltet um, wenn dessen Schlüssel gespeichert ist. `zlc_ai` v3: `{provider, v, per:{<anbieter>:{model, choices}}}`. OpenAI: `reasoning_effort` none → minimal → low, je Modell gemerkt (`zlc_reason_<model>`). 34 Browserprüfungen grün (Anbieter simuliert). Dazu Hilfe „Wie komme ich an einen Schlüssel?“ in den Einstellungen (Commit `87c81cf`).
- **3. Sitzung 12.12.:** Mathias meldet, OpenAI und Claude funktionieren live mit echten Schlüsseln (Anfrage, CORS, Antwort). Mathias: „Alle Anbieter antworten schnell.“ Zahlen (erstes Wort) für `gpt-4.1-mini` und `claude-haiku-5-5` liegen nicht vor; Schlüssel-Link nicht einzeln bestätigt. README-Satz „noch nicht mit echtem Schlüssel gemessen“ korrigiert auf Branch `claude/readme-gpt-claude` (Commits `91aae21` + Nachtrag), **noch NICHT in main**, wartet auf Mathias' Freigabe.
- Lehre aus Gemini: Tempo hängt am Modell/Anbieter-Auslastung, nicht an unserem Code → jedes neue Standardmodell mit echtem Schlüssel messen (Formular `request_credential`, Schlüssel liegt dann als Netzwerk-Geheimnis in der Umgebung).

## Partie-Analyse: Import von Chess.com oder PGN (3. Sitzung, 12.12.)
**Live seit PR #5, Nachbesserungen PR #6 und #7; main jetzt `f31e992`. Ursprünglich main `f54a1e9` (PR astromatz/zuglotse-coach#5, auf Mathias' Anweisung gemergt). Vorheriger main-Stand `2496dfb`.** Schritt 1 des mit Mathias abgestimmten Plans.
- Neuer Modus `review` nach dem Muster des Fehler-Trainings: eigener Zustand `R`, eigener Chat `R.chat`, `saveGame()` ist im Review gesperrt. Die Live-Partie `S` wird nie angefasst (Test vergleicht `zlc_game`). Der früher erwogene Tausch von `S` wurde bewusst verworfen (asynchrone Reste der Live-Partie hätten hineingeschrieben).
- `classify(m,aB,aA,fenB,color=S.color,no=null)` und `themeOf(...,color=S.color)`: Farbe/Zugnummer als Parameter, Standard wie bisher. `myColor()` kennt `review`.
- Analyse: `ana()` mit denselben Einstellungen wie die Partie (Tiefe 12, 4 Varianten), markierte Züge (Patzer/Fehler/Chance) vor Anzeige mit Tiefe 14 bestätigt; Reihenfolge `nextJob()`: angezeigte Stellung → Bestätigungen → der Reihe nach. Ergebnisse je Stellung kompakt in `zlc_imp.games[].ev` ({v, c:[[uci,v]×4], p:[pv×3], d}), Urteile werden daraus berechnet (`recR`). Max. 20 Partien, Speichern gedrosselt (1,5 s) und bei `visibilitychange`.
- Messung (Container, Byrne–Fischer 1956, 82 Halbzüge): ganze Partie 12 s bei Tiefe 12/4 Varianten; Tiefe 14 je Stellung 0,4–2,5 s. Testpartie (14 Halbzüge) 4,5–5 s. iPhone ungemessen.
- UI: Symbol (Kurve) in der Kopfzeile; Import-Blatt `#imp` mit Reitern Chess.com / PGN; Verlaufskurve `#graph` statt Bewertungsleiste; ◀ (`bUndo` umgewidmet) ▶ (`bNext`), Wischen, Pfeiltasten, Tippen in Zugleiste/Kurve; Knöpfe `RCHIPS` Warum? / Bester Zug? / Fehler › / Beenden (passt einzeilig ab 375 px); KI nur auf Klick, Engine-Antwort zuerst (`reviewHint`), Prompt `reviewContext` ohne Benutzernamen, mit tatsächlichem Verlauf.
- Schmale Bildschirme: ab ≤440 px zeigt die Kopfzeile nur „Zuglotse“ (sonst quetschte das dritte Symbol die Statuszeile), im Review ≤480 px gar keinen Namen.
- Chess.com: `api.chess.com/pub/player/<name>/games/archives`, letzter Monat, bei <20 Partien auch der davor; Varianten ausgegraut; Fehlermeldungen 404/429/Netz mit Sprung zu PGN. **CORS nur vermutet, nicht live geprüft** (Cloud-Sitzung erreicht api.chess.com nicht).
- Tests: `tests/import.test.mjs` 46 Prüfungen grün, `tests/coach.test.mjs` 34 grün.
- **Live-Test Mathias 12.12.: erfolgreich.** Abruf bei Chess.com funktioniert aus dem Browser (CORS damit belegt). Analyse auf dem iPhone 5 s (kurze) bis 15 s (lange Partien).
- Live-Test Wischen: klappt. Zwischenablage: 1. Tipp fügte nichts ein und iOS zoomte (Feld hatte 13 px). Behoben in PR #6 (16 px, Einfügen von Hand startet sofort, Hinweis bei verweigerter Zwischenablage, „Feld leeren“, Feld nach Start leer). Ursache des 1. Fehlversuchs nur vermutet (Zoom störte den Tipp auf „Einfügen“); Live-Test nach PR #6: Zoom weg, aber erster Tipp auf „Aus Zwischenablage“ weiter verweigert, zweiter klappt (Safari-Eigenheit, [Wahrscheinlich]). Langes Tippen → Einfügen startet sofort. Daher PR #7: Knopf entfernt, Hinweis am Feld, „Feld leeren“/„Analysieren“ nur mit Text; CSS-Fehler `.sheet .row` überschrieb `hidden` behoben. **Live-Test nach PR #7 von Mathias bestätigt (12.12. abends).**

### Nächste Schritte
1. ~~Übernehmen und testen~~ erledigt: Import, Analyse (iPhone 5–15 s), Wischen, Einfügen von Hand live bestätigt.
   **Mathias, optional:** alte Branches löschen (alle `claude/…` außer `claude/handover` stecken in main).
2. **Claude, Schritt 2 (nach Freigabe):** eigene Fehler aus Importen ins Fehler-Training (höchstens 3 je Partie, schwerste zuerst, weil `P.puzzles` bei 80 die ältesten löscht); eigene Zeile „Chess.com-Partien“ im Fortschritt.
3. Später: „Ab hier gegen die Engine weiterspielen“; Zeitnot-Analyse aus `%clk`.

## Nächste Schritte (3. Sitzung)
1. **Mathias:** `claude/readme-gpt-claude` übernehmen (reine README-Änderung, kein Code).
2. Optional, **Mathias:** Zeitzeile bei OpenAI und Claude einmal ablesen (erstes Wort), falls Zahlen in die README sollen. Gefühlt schnell ist bestätigt.
3. **Mathias:** alte Branches löschen (alle außer `main` und `claude/handover` sind in main enthalten; Repo → Branches → Papierkorb).
4. Offen aus früher: Knöpfe im Fehler-Training „Engine zuerst“; KI-Erklärung nur auf Klick („Warum?“) statt automatisch.
5. Artefakt „Zuglotse Coach“ (claude.ai, Stand 11.12.) ist älter als das Repo – löschen oder als veraltet behandeln.

## Nächste Schritte der 1. Sitzung (erledigt bzw. überholt)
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
