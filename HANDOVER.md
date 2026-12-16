# Handover: Zuglotse Coach (Stand 16.12.2026, Ende 4. Sitzung)

**Diese Datei gehört nur auf den Branch `claude/handover` und nie nach `main`.** Bedienung, Datenformate und Grenzwerte stehen in der README, hier steht nur, was man zusätzlich wissen muss. Die ausführliche alte Fassung mit allen Messprotokollen: `git show 1b67caa:HANDOVER.md`.

## Live-Stand
- `main` = `cfa34e9` (PR #13 Schrift aus dem Repo). Versionen: `llm.js?v=11`, `backup.js?v=2`, `stats.js?v=1`.
- Live: https://astromatz.github.io/zuglotse-coach/ (GitHub Pages, Branch `main`, kein Build). Repo öffentlich, GPLv3 wegen Stockfish.
- Im Coach ist kein Pull Request offen.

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
| `index.html` (~1140 Zeilen) | Oberfläche und fast die ganze Logik, in Abschnitte mit `/* ---------- … ---------- */` gegliedert |
| `engine.go`, `calc()`, `ana()` | eine Warteschlange für Stockfish; `ana()` merkt sich Ergebnisse, `calc()` nicht |
| `classify()`, `themeOf()` | Urteil und Fehlerart eines Zugs |
| `engineHint()`, `ask()`, `INSTR` | Engine antwortet zuerst, die KI formuliert danach |
| `R`, `recR()`, `nextJob()`, `needsDeep()` | geöffnete Analyse; die Funktionen nehmen die Partie als letzten Parameter, Standard ist `R` |
| `wholeR()`, `wholeText()`, `wholeFacts()` | Fazit: rechnen, anzeigen, Fakten für die KI |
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

**Chess.com**
- „Insights“ wird eingestellt, Nachfolger ist „Advanced Stats“ (Eröffnung, Taktik, Strategie, Endspiel).

## Ungeprüft
- Qualität der KI-Texte im Fazit mit echtem Modell. Keine ausdrückliche Rückmeldung.
- Dauer und Akkuverbrauch der automatischen Analyse auf dem iPhone.
- Ob „Sichern“ im Teilen-Menü die Datei wirklich ablegt. Die App kann das nicht sehen.

## Offene Entscheidungen und Ideen
1. **Google Fonts in der Original-Zuglotse:** gelöst auf dem Branch `claude/schrift-lokal` im Repo `astromatz/zuglotse` (dortiger PR #13), wartet auf Mathias' Merge. Seine übrigen Web-Apps sind darauf nicht geprüft.
2. Knöpfe im Fehler-Training auf „Engine zuerst“ umstellen.
3. KI-Erklärung in der laufenden Partie nur auf Klick statt automatisch (spart Anfragen).
4. Ab einer Stellung gegen die Engine weiterspielen.
5. Zeitnot auswerten (`%clk` im PGN, wird beim Import noch nicht gespeichert).
6. KI-Einschätzung zur Statistik.

Mathias, optional: alte Branches löschen. `claude/coach-pgn-knoepfe`, `claude/partie-auswertung`, `claude/statistik`, `claude/sicherung-erinnerung`, `claude/doku` und `claude/schrift-lokal` (soweit noch vorhanden) stecken vollständig in `main`.

## Testen
Im Repo-Ordner `python3 -m http.server 8765`, dann `node tests/coach.test.mjs`, `import`, `stat` und `backup`. Playwright ist in der Cloud-Sitzung vorhanden. KI und Chess.com werden simuliert, die Engine rechnet echt. Am 16.12. alle grün.

Nächstes Mal reicht: „Lies HANDOVER.md auf claude/handover und mach weiter.“
