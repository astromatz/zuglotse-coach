# Handover: Zuglotse Coach (Stand 17.12.2026, Ende 7. Sitzung)

**Diese Datei gehört nur auf den Branch `claude/handover` und nie nach `main`.** Bedienung, Datenformate und Grenzwerte stehen in der README, hier steht nur, was man zusätzlich wissen muss. Die ausführliche alte Fassung mit allen Messprotokollen: `git show 1b67caa:HANDOVER.md`.

## Live-Stand
- `main` = `553f2c9` (PR #18 Statistik Engine).
- **Wartet auf Merge:** PR #19 „Matt übersehen“ (Branch `claude/matt-verpasst`). Mathias meldete am 17.12. „gemergt und getestet“, GitHub zeigte den PR aber weiter offen und `main` unverändert. Vor dem Weiterarbeiten prüfen. Versionen unverändert: `llm.js?v=11`, `backup.js?v=2`, `stats.js?v=1` (seit der 5. Sitzung nur `index.html` geändert).
- Live: https://astromatz.github.io/zuglotse-coach/ (GitHub Pages, Branch `main`, kein Build). Repo öffentlich, GPLv3 wegen Stockfish.

## Erledigt in der 7. Sitzung (17.12.)
| PR | Inhalt | Rückmeldung Mathias |
|---|---|---|
| #19 | Fehlerart: Ein ausgelassenes Matt in 1 bis 3 ist immer „Matt übersehen“, auch wenn der Zug zusätzlich etwas einstellt (vorher nur bei `cls==='chance'`). Erledigt damit offene Entscheidung 0 (4. d3 statt Dxf7#). Urteil bleibt, alte Statistik wird nicht neu berechnet. Hat Vorrang vor „Matt zugelassen“. Enthält auch den Testfix unten | meldete „gemergt und getestet“, PR war laut GitHub aber noch offen |

- Testfix: `import.test.mjs` war in 2 von 6 Läufen rot, weil 4. Sxe5 je nach Engine-Lauf mal „Drohung übersehen“ ist und mal nicht. Dann schreibt die App korrekt „Dein schwerster Fehler“ statt „häufigster“. Der Test lässt jetzt beides zu.
- Neuer Testabschnitt 5 in `import.test.mjs` (PGN 1. e4 e5 2. Lc4 Sc6 3. Dh5 Sf6 4. d3 Sxh5). Ohne die Änderung rot, mit ihr grün.

## Erledigt in der 6. Sitzung (17.12.)
Diese Sitzung hat die Übergabe nicht nachgetragen, rekonstruiert aus dem Commit:
| PR | Inhalt | Rückmeldung Mathias |
|---|---|---|
| #18 | Statistik „Gegen die Engine“: Aufgaben nur aus Engine-Partien (`ownPuz`, importierte haben `p.imp`), fällige Importaufgaben als Hinweis (`#engImp`), abgebrochene Partien ausgewiesen, `P.learnedImp` zählt gelernte Importaufgaben getrennt, „Engine-Fortschritt löschen“ lässt Importe stehen. Test in `stat.test.mjs` Abschnitt 4 | gemergt, Rückmeldung nicht bekannt |

## Erledigt in der 5. Sitzung (16.12. abends)
Anlass: In der Analyse war das Chatfenster auf dem iPhone 17 zu klein. Gemessen (Simulation 402×778, Home-Screen-App): 162 px Text, etwa 6 Zeilen; Brett 366 px, Knopfzeile und Eingabefeld zusammen 101 px. In Safari mit Leisten etwa 121 px.

| PR | Inhalt | Rückmeldung Mathias |
|---|---|---|
| #14 | Analyse: Eingabefeld erst nach ✎, Knopf neben ⇅ verkleinert das Brett auf 260 px (`set.small` in `zlc_set`, nur Hochformat bis 599 px). Chat 162 → 221 bzw. 327 px. Knöpfe in der Analyse enger (Abstand 3 px, 12,5 px Schrift), damit sechs bei 390 px ohne Wischen passen | „Zoom in/out geht. Chatfenster funktioniert gemäß den Vorgaben“ |
| #15 | Züge im Coach-Text antippbar: Partiezug springt hin, Engine-Zug zeigt Pfeil, tiefer in der Folge wird die Variante bis kurz davor nachgespielt („Variante … nicht gespielt“) | übernommen |
| #16 | Fix: „15… 0-0-O“ wurde als kurze Rochade gelesen und über eine Engine-Folge verlinkt | „erfolgreich getestet“ |
| #17 | Fazit: Rat am konkreten Fall der Partie (A), Hinweis und Übungsknopf, wenn dieselbe Fehlerart in den letzten 3 ausgewerteten Partien jedes Mal die häufigste war (B) | „Übernommen und bestätigt“ |

## Erledigt in der 4. Sitzung (16.12.)
| PR | Inhalt | Rückmeldung Mathias |
|---|---|---|
| #9 | Fazit zur ganzen Partie, Fehler aus Importen ins Training | übernommen |
| #10 | Statistik, automatische Analyse, Kopfzeile und Einstellungen aufgeräumt | „App funktioniert gut.“ |
| #11 | Erinnerung an die Sicherung, Rückfrage vor dem Ersetzen | „Erledigt“ |
| #12 | README aktualisiert | übernommen |
| #13 | Schrift Inter aus dem Repo statt von Google Fonts | übernommen |

Vorher: PR #1–#3 KI-Anbindung (12.12.), #5–#7 Partie-Analyse (12.12.), #8 Sicherung (13.12., nachdem iOS den Speicher gelöscht hatte).

## Arbeitsregeln mit Mathias
- Deutsch, kritischer Berater: unbequeme Wahrheit zuerst, kein Lob, [Wahrscheinlich] und [Vermutung] markieren.
- Er programmiert nicht und arbeitet meist am iPhone. Jeder Schritt braucht Link und genaue Knopfnamen.
- Ablauf: Vorschlag → Zustimmung → eigener Branch `claude/<thema>` → testen → pushen → Pull Request. Den Merge macht er selbst. Nie ungefragt nach `main`.
- Commits als `Claude <noreply@anthropic.com>`.
- Die Cloud-Sitzung erreicht weder `astromatz.github.io` noch `api.chess.com`. Live-Tests macht Mathias. Bei Screenshots zuerst prüfen, ob sie die neue Version zeigen.

## Wo steht was im Code
| Stelle | Inhalt |
|---|---|
| `index.html` (~1215 Zeilen) | Oberfläche und fast die ganze Logik, in Abschnitte mit `/* ---------- … ---------- */` gegliedert |
| `engine.go`, `calc()`, `ana()` | eine Warteschlange für Stockfish; `ana()` merkt sich Ergebnisse, `calc()` nicht |
| `classify()`, `themeOf()` | Urteil und Fehlerart eines Zugs |
| `engineHint()`, `ask()`, `INSTR` | Engine antwortet zuerst, die KI formuliert danach |
| `R`, `recR()`, `nextJob()`, `needsDeep()` | geöffnete Analyse; die Funktionen nehmen die Partie als letzten Parameter, Standard ist `R` |
| `wholeR()`, `wholeText()`, `wholeFacts()` | Fazit: rechnen, anzeigen, Fakten für die KI |
| `adviceR()`, `caseText()`, `streakOf()`, `wholeActs()` | Rat im Fazit: Fehlerart, konkreter Fall, Wiederholung über `ST.games`, Übungsknopf (`tact('th:…')`) |
| `MV_RE`, `mvKey()`, `mvFind()`, `mdMv()`, `mvTap()` | antippbare Züge in Coach-Nachrichten der Analyse; Variante über `R.vlab` in der Kopfzeile |
| `toggleAsk()`, `syncSize()` | Analyse: Eingabefeld nach ✎, Brettgröße |
| `settleAna()`, `putStat()`, `runBatch()` | Partie abschließen, Statistik-Eintrag, automatische Analyse |
| `renderStat()` und `stats.js` | Anzeige der Statistik; Eröffnungsliste und Summen |
| `doBackup()`, `askRestore()` und `backup.js` | Sicherung, Erinnerung, Rückfrage |
| `llm.js` | Gemini, OpenAI, Claude; ein Aufruf je Frage, ohne Werkzeuge, 45-s-Grenze |

## Erkenntnisse, die man nicht noch einmal machen muss
**KI**
- Die Engine rechnet, die KI formuliert nur. Als das Modell selbst denken sollte, kamen falsche Schachaussagen.
- Die großen Gemini-Flash-Modelle brauchten 15–37 s bis zum ersten Wort, Flash-Lite 0,4–1,3 s. Ursache war die Auslastung bei Google, nicht Prompt, Denkstufe oder Werkzeuge. Neue Standardmodelle deshalb immer mit echtem Schlüssel messen.
- Kleine Modelle leiten aus rohen Zugfolgen Falsches ab. Fakten als fertige Sätze geben (`say()`).
- Ein Claude-Schlüssel darf nie in `zuglotse_ai_v1` stehen: Die Original-Zuglotse würde ihn als Gemini-Schlüssel an Google schicken.
- Für Messungen liegt Mathias' Gemini-Schlüssel seit 12.12. als Netzwerk-Geheimnis in der Cloud-Umgebung. Er funktioniert nur über `/v1beta/openai/…`. Löschbar in den Umgebungseinstellungen.

**Engine**
- Urteile hängen von der Vorgeschichte der Engine ab (Hash). Derselbe Zug war mal Patzer, mal nur ungenau, in 3 von 11 Läufen unter Last. Seit `needsDeep()` auch knappe Fälle tiefer prüft: 8 von 8 gleich. In Tests keine exakten Fehlerzahlen verlangen.
- Genauigkeit taugt nicht als Leitzahl: drei grobe Fehler in sieben Zügen ergaben noch 77 %.
- Dauer im Container: 66 Halbzüge 14 s, davon 4 s Tiefenprüfung.

**iPhone**
- iOS kann den Speicher der Home-Screen-App komplett löschen. Safari und Home-Screen-App speichern getrennt.
- Eingabefelder brauchen 16 px, sonst zoomt iOS. Der Zwischenablage-Knopf war unzuverlässig und ist deshalb entfernt.
- Die Kopfzeile ist mit vier Symbolen voll. Ein fünftes passt auf 375 px nicht.

**Antippbare Züge (5. Sitzung)**
- Coach-Nachrichten merken sich `ref` (Stellung der Frage) und `k` (Art). Ein Zug mit Nummer, der zu einem Partiezug passt, setzt die Bezugsstellung neu.
- Mehrere Pfeile einer Folge auf der Ausgangsstellung waren irreführend (Züge von leeren Feldern). Deshalb wird nachgespielt und nur ein Pfeil gezeigt.
- Folgezüge werden in allen Folgen gesucht, die den vorigen Zug an derselben Stelle haben. Sonst landete „d3“ in „Dxg2 d3 Dxh1+“ in der falschen Folge, weil Dxg2 auch in der Partie gespielt wurde.
- Bekannte Grenze: Ein Zug ist ohne Farbe geschrieben, „Dg5“ kann in seltenen Fällen der falschen Seite zugeordnet werden.
- `function`-Deklarationen im Block-Skript sind global erreichbar (z. B. `mdMv`, `wholeR`, `caseText`, `pgnGo`), `const`/`let` nicht (`R`, `mode`, `$`). Tests nutzen das.

**Fazit-Rat (5. Sitzung)**
- „Dann siehst du Drohungen rechtzeitig“ stand nie im Code, die KI hat den Merksatz ausgeschmückt. Deshalb bekommt sie keine Liste „Gewohnheit dagegen“ mehr, sondern den konkreten Fall und den Merksatz mit „nicht wörtlich wiederholen“.
- Der konkrete Fall nutzt dieselbe beste Antwort des Gegners wie `themeOf()`. Die Folge (4 Züge) ist angehängt, sonst unterschätzt „Bauer auf g2“ den Verlust (danach fällt der Turm h1).

**Chess.com**
- „Insights“ wird eingestellt, Nachfolger ist „Advanced Stats“ (Eröffnung, Taktik, Strategie, Endspiel).

## Ungeprüft
- Antippbare Züge mit echten KI-Texten: nur ein Fall gesehen (Rochade, behoben). Mathias schickt Screenshots, wenn ein Pfeil nicht zum Text passt.
- Ob die KI im Fazit den Merksatz jetzt wirklich nicht mehr wörtlich wiederholt (Test simuliert die KI).
- Satz für „Matt übersehen“ in `caseText()`: seit PR #19 im Test (Abschnitt 5), mit echter KI noch nicht gesehen.
- Qualität der KI-Texte im Fazit mit echtem Modell. Keine ausdrückliche Rückmeldung.
- Dauer und Akkuverbrauch der automatischen Analyse auf dem iPhone.
- Ob „Sichern“ im Teilen-Menü die Datei wirklich ablegt. Die App kann das nicht sehen.

## Offene Entscheidungen und Ideen
0. **Variante 4 aus der 5. Sitzung, noch nicht entschieden:** Antwort als Schritt-Karte unter dem Brett, Fazit als Rundgang durch die Schlüsselmomente (großer Aufwand, erst wenn sich antippbare Züge bewährt haben). Vorlesen mit iPhone-Stimme (klein bis mittel, Notation in Worte übersetzen).
1. **Google Fonts in der Original-Zuglotse:** gelöst auf dem Branch `claude/schrift-lokal` im Repo `astromatz/zuglotse` (dortiger PR #13), wartet auf Mathias' Merge. Seine übrigen Web-Apps sind darauf nicht geprüft.
2. Knöpfe im Fehler-Training auf „Engine zuerst“ umstellen.
3. KI-Erklärung in der laufenden Partie nur auf Klick statt automatisch (spart Anfragen).
4. Ab einer Stellung gegen die Engine weiterspielen.
5. Zeitnot auswerten (`%clk` im PGN, wird beim Import noch nicht gespeichert).
6. KI-Einschätzung zur Statistik.

Mathias, optional: alte Branches löschen. `claude/relaxed-edison-vwco18` (README-Nachtrag steckt inzwischen in `main`), `claude/dreamy-edison-v5jrbi` und `claude/matt-verpasst` (erst nach Merge von PR #19), `claude/coach-pgn-knoepfe`, `claude/partie-auswertung`, `claude/statistik`, `claude/sicherung-erinnerung`, `claude/doku` und `claude/schrift-lokal` (soweit noch vorhanden) stecken vollständig in `main`.

## Testen
Im Repo-Ordner `python3 -m http.server 8765`, dann `node tests/coach.test.mjs`, `import`, `stat` und `backup`. Playwright ist in der Cloud-Sitzung vorhanden. KI und Chess.com werden simuliert, die Engine rechnet echt. Am 17.12. (7. Sitzung) alle grün. `import.test.mjs` legt in Abschnitt 3 über `setup(…, { stat })` zwei ältere Statistik-Einträge an, um den Wiederholungshinweis zu prüfen.

Nächstes Mal reicht: „Lies HANDOVER.md auf claude/handover und mach weiter.“
