# Zuglotse Coach

Schach spielen gegen eine einstellbare Engine, mit einem Coach-Chat neben dem Brett. Der Coach erklärt den letzten Zug, den besten Zug, Drohungen, Pläne und Tauschentscheidungen und meldet sich bei Fehlern mit der Möglichkeit, den Zug zurückzunehmen. Aus eigenen Fehlern entstehen Übungsaufgaben mit Wiederholung. Partien von Chess.com oder als PGN lassen sich importieren und analysieren, Zug für Zug oder als Ganzes. Eine Statistik zeigt über alle Partien hinweg, woran sich das Üben am meisten lohnt.

Die Schwester-App zum Aufbauen, Fotografieren und Analysieren von Stellungen ist [Zuglotse](https://github.com/astromatz/zuglotse).

**Live:** <https://astromatz.github.io/zuglotse-coach/>

## Bedienung auf einen Blick

| Symbol oben rechts | Funktion |
|---|---|
| Lupe | Partie analysieren (Chess.com oder PGN) |
| Zielscheibe | Fehler-Training, die Zahl zeigt fällige Aufgaben |
| Balken | Statistik |
| Zahnrad | Neue Partie, Gegnerstärke, KI-Schlüssel, Sicherung |

## Was ohne und was mit KI-Schlüssel geht

| | ohne Schlüssel | mit eigenem Schlüssel |
|---|---|---|
| Partie gegen Stockfish (400–1600 Elo) | ✓ | ✓ |
| Fehlermarkierung, Zurücknehmen, besserer Zug als Pfeil | ✓ | ✓ |
| Fehler-Training und Statistik | ✓ | ✓ |
| Partie-Analyse (Chess.com, PGN): Urteile, Kurve, besserer Zug | ✓ | ✓ |
| Fazit zur ganzen Partie: Phasen, Umschwung, Fehlerart | ✓ | ✓, zusätzlich in Worten gedeutet |
| Antwort der Engine auf „Warum?“, „Bester Zug?“, „Was droht?“, „Tipp“, „Tauschen?“ | ✓ | ✓ |
| Erklärungen in Worten dazu | – | ✓ |
| Freie Fragen im Coach-Chat | – | ✓ |

Der Coach-Chat nutzt **Google Gemini**, **OpenAI** oder **Claude** (Anthropic) mit dem eigenen API-Schlüssel der Nutzerin oder des Nutzers (Einstellungen ⚙︎ → KI-Coach). Die Kosten trägt also, wer den Schlüssel einträgt.

* Die Schlüssel liegen nur im Browser (`localStorage`, Eintrag `zlc_keys`, einer je Anbieter) und gehen direkt an den gewählten Anbieter, an keinen anderen Server. Sind mehrere Schlüssel gespeichert, schaltet ein Tipp auf den Anbieter in den Einstellungen um.
* Zuglotse und Zuglotse Coach liegen unter derselben Adresse `astromatz.github.io`. Gemini- und OpenAI-Schlüssel teilen sie sich (`zuglotse_ai_v1`): Wer ihn in einer App einträgt, hat ihn in beiden. Das Modell wählt jede App für sich.
* Claude-Schlüssel: Der Coach schreibt ihn nur dann in `zuglotse_ai_v1`, wenn dort schon ein Claude-Schlüssel steht. Zuglotse auf `main` (Stand 17.12.2026) liest jeden Anbieter außer „openai“ als Gemini und schickte einen Claude-Schlüssel sonst an Google. Steht dort ein Claude-Schlüssel aus Zuglotse, übernimmt der Coach ihn als Claude-Schlüssel; einen unbekannten Anbieter übernimmt er nicht. Wer einen geteilten Schlüssel im Coach löscht, löscht ihn auch für Zuglotse.
* Alle Apps unter `astromatz.github.io` teilen sich den Browser-Speicher. Jede von ihnen und jedes Skript, das sie laden, könnte die Schlüssel lesen. Der wirksame Schutz ist das Ausgabenlimit beim Anbieter.
* Anleitung zum Schlüssel: in den Einstellungen unter „Wie komme ich an einen Schlüssel?“. Kostenlos geht es nur mit Gemini, OpenAI und Claude brauchen Guthaben.
* Empfehlung: beim Anbieter ein Ausgabenlimit setzen und den Schlüssel auf fremden Geräten wieder löschen.
* Arbeitsteilung: Die lokale Engine rechnet alle Züge, Drohungen und Folgen aus, die KI formuliert nur diese Fakten verständlich. Deshalb reicht ein schnelles, kleines Modell (Standard: `gemini-flash-lite-latest`, erstes Wort nach etwa 1 s; bei OpenAI `gpt-4.1-mini`, bei Claude `claude-haiku-5-5`; beide am 12.12. live mit echtem Schlüssel getestet und ebenfalls schnell). Die großen Flash- und Pro-Modelle lassen sich in den Einstellungen wählen, brauchten in Messungen aber oft 15–40 s.
* Brettprüfung: Jede KI-Antwort wird vor dem Anzeigen Satz für Satz mit dem Brett verglichen, bei jedem Anbieter und Modell, in Partie, Analyse und Training. Findet die App einen Fehler, muss die KI die Antwort einmal neu schreiben und bekommt den Grund genannt (Status „Coach korrigiert sich …“, eine zusätzliche Anfrage). Was danach noch falsch ist, fällt weg. Der Text erscheint deshalb erst, wenn er fertig und geprüft ist, nicht mehr Wort für Wort.
  * Geprüft wird: welche Figur wo steht und wem sie gehört, ob ein genannter Zug möglich war oder gespielt wurde, Angriff, Deckung, Fesselung, Schach, Matt, Gabel, offene Linien, Freibauern, Rochade, Material und Stand.
  * Nicht geprüft wird: ob ein Plan oder eine Begründung schachlich klug ist, „hätte“-Sätze zur Wirkung von Zügen und Sätze, deren Bezug unklar ist.
* Die kostenlose Stufe von Gemini begrenzt die Anfragen pro Minute und Tag. Wird das Limit erreicht, meldet der Coach es, die Engine-Antworten laufen weiter.

## Sicherung (wichtig auf dem iPhone)

iOS kann den Speicher einer Home-Screen-App komplett löschen. Dann sind Schlüssel, Partie-Analysen, Fortschritt und Einstellungen weg (am 13.12.2026 so passiert). Safari und die Home-Screen-App haben außerdem getrennte Speicher, und ein neu angelegtes Home-Screen-Symbol beginnt leer.

* Einstellungen ⚙︎ → „Sicherung“ → **Sichern**: legt alles als JSON-Datei ab (iPhone: Teilen-Menü → „In Dateien sichern“, z. B. iCloud Drive). Die Datei enthält die API-Schlüssel im Klartext.
* **Wiederherstellen**: Datei wählen, der Coach lädt neu. Die Sicherung ersetzt den Stand auf dem Gerät, sie ergänzt ihn nicht. Liegen dort neuere Daten (Partien, Trainingsfortschritt, laufende Partie, Schlüssel), fragt der Coach vorher und bietet an, den aktuellen Stand zuerst zu sichern. Eine Sicherung von Zuglotse wird abgelehnt.
* **Erinnerung**: Über dem Chat erscheint ein Hinweis, wenn die letzte Sicherung 14 Tage alt ist oder es ab 3 ausgewerteten Partien noch keine gibt. „Später“ verschiebt ihn um 3 Tage. Das Datum gilt als gesetzt, sobald die Datei übergeben wurde; ob sie wirklich in „Dateien“ liegt, kann der Coach nicht sehen.
* Darunter steht, seit wann der Speicher auf diesem Gerät besteht (`zlc_storage_since`). Springt das Datum auf heute, hat das System gelöscht.
* Mit gespeichertem Schlüssel oder Fortschritt bittet der Coach per `navigator.storage.persist()` um dauerhaften Speicher. Ob iOS das gewährt, entscheidet iOS.
* **Speicher voll**: Der Speicher von etwa 5 MB gilt für alle Apps unter `astromatz.github.io` zusammen. Passt etwas nicht mehr hinein, weicht zuerst die älteste Partie-Analyse (ihr Statistik-Eintrag und ihre Aufgaben bleiben, die Analyse lässt sich neu rechnen). Reicht das nicht, erscheint über dem Chat „Speicher voll“ mit dem Knopf „Sichern“; die Datei enthält dann auch den Stand, der nicht mehr gespeichert werden konnte. Früher scheiterte das Speichern ohne Meldung, nach dem Neuladen fehlten Züge und Lernstand.
* Gesichert werden alle `zlc_…`-Einträge und `zuglotse_ai_v1`, also auch Analysen, Statistik und Lernstand. Nicht in der Datei stehen Angaben, die nur zum Gerät gehören (siehe Tabelle unter „Technik“). Code in `backup.js`.

## Züge antippen in der laufenden Partie

Züge in den Antworten von Engine und KI sind antippbar (gepunktet unterstrichen), wie im Fehler-Training. Das Brett spielt die Folge bis kurz vor den Zug nach und zeigt ihn als Pfeil, die Kopfzeile sagt „Variante · …“, bei einem Zug aus der Partie „Gespielt · …“. Grün ist eine Empfehlung für dich, orange ein Fehler samt Folgen oder ein Zug bzw. eine Drohung des Gegners. ↶ oder ein Tipp aufs Brett führt zurück zur Partie, die Partie selbst ändert sich dabei nicht. Ältere Nachrichten aus der Zeit vor dieser Funktion bleiben ohne Links.

## Partie-Analyse

Lupe oben rechts. Beim ersten Mal den Benutzernamen bei Chess.com eintragen, danach lädt die Liste der letzten 20 Partien von selbst (öffentliche Schnittstelle von Chess.com, ohne Login). Alternativ eine Partie im PGN-Format einfügen, auch aus Lichess oder anderen Apps.

* Stockfish bewertet jede Stellung mit denselben Einstellungen wie in der Partie gegen die Engine (Tiefe 12), Fehler und knappe Fälle darunter werden vor der Anzeige mit Tiefe 14 bestätigt. Kleine Schwankungen zwischen zwei Analysen derselben Partie bleiben möglich. Auf dem iPhone dauerte eine Partie 5 s (kurz) bis 15 s (lang), gemessen am 12.12.2026. Seither werden mehr Züge tiefer geprüft, es kann also etwas länger dauern. Während der Analyse kann man schon blättern; die angezeigte Stellung wird zuerst berechnet.
* Blättern mit ◀ ▶, Wischen über das Brett, Pfeiltasten, Tippen in die Zugleiste oder in die Verlaufskurve. Die Kopfzeile zeigt das Urteil des angezeigten Zugs, ein grüner Pfeil den besseren Zug.
* Knöpfe: „Warum?“ (Urteil zum angezeigten Zug), „Bester Zug?“ (für die angezeigte Stellung), „Fehler ›“ (nächster eigener Fehler), „Fazit“ (Auswertung der ganzen Partie), „Beenden“ (zurück zur laufenden Partie, die unverändert bleibt).
* Züge im Coach-Text sind antippbar (gepunktet unterstrichen). Ein Zug aus der Partie springt dorthin. Ein Zug aus einer Engine-Folge zeigt die Stellung, auf die sich die Antwort bezieht, und den Zug als grünen Pfeil; steht er weiter hinten in der Folge, spielt das Brett die Folge bis kurz davor nach und die Kopfzeile sagt „Variante … nicht gespielt“. ◀ ▶, Wischen, die Zugleiste oder ein Knopf führen zurück in die Partie. Verlinkt wird nur, was im Partieverlauf oder in einer von der Engine berechneten Folge vorkommt, sonst bleibt der Zug normaler Text. Bloße Bauernzüge wie „d3“ nur mit Zugnummer oder innerhalb einer Zugfolge, weil Felder im Text („auf e5“) genauso aussehen. Ein Zug mit Zugnummer, die zu keinem Partiezug passt, bleibt ebenfalls Text. Rochaden werden in jeder Schreibweise erkannt (0-0-0, O-O-O, gemischt wie „0-0-O“).
* Platz zum Lesen auf dem Handy: Das Eingabefeld für eigene Fragen erscheint erst nach ✎ und verschwindet nach dem Senden wieder. Der Knopf mit den zwei Pfeilen neben ⇅ verkleinert das Brett auf 260 px, der Chat bekommt dann etwa doppelt so viele Zeilen (iPhone 17: 327 statt 162 px). Die Wahl wird gemerkt (`zlc_set`). Nur im Hochformat bis 599 px Breite, quer und auf dem Tablet bleibt alles wie bisher.
* „Fazit“ bzw. „Ganze Partie auswerten“: Genauigkeit je Phase, größter Umschwung, genutzte Fehler des Gegners, häufigste Fehlerart. Das rechnet die App selbst, auch ohne Schlüssel; mit Schlüssel deutet die KI diese Angaben in vier Absätzen. Freie Fragen kennen danach auch die ganze Partie, nicht nur die angezeigte Stellung. Phasen: Endspiel ab höchstens 6 Figuren (ohne Könige und Bauern), davor bis Zug 10 Eröffnung, sonst Mittelspiel.
* Rat im Fazit: Merksatz zur häufigsten Fehlerart (ab 2 gleichen Fehlern, sonst zum schwersten Fehler) und der konkrete Fall aus dieser Partie, z. B. „Vor 5. Sxf7 war dein Bauer auf g2 schon angegriffen, danach schlägt dein Gegner mit Dxg2 (Folge: …)“. Der Fall stützt sich nur auf Engine-Angaben. Die KI soll den Merksatz nicht wörtlich wiederholen, sondern auf diesen Fall anwenden.
* Wer ein Matt in 1 bis 3 auslässt, bekommt die Fehlerart „Matt übersehen“, auch wenn der Zug zusätzlich etwas einstellt (z. B. 4. d3 statt Dxf7#, danach hängt die Dame). Das Matt ist die größere Lehre.
* War dieselbe Fehlerart in den letzten 3 ausgewerteten Partien (nach Partiedatum, aus `zlc_stat`) jedes Mal die häufigste, sagt das Fazit das offen und bietet einen Knopf, der nur Aufgaben dieser Art im Fehler-Training startet (wenn welche fällig sind).
* Die bis zu 3 schwersten eigenen Fehler jeder Partie kommen einmalig ins Fehler-Training. Importierte Aufgaben haben eine eigene Grenze (60), die 80 Plätze für Aufgaben aus Partien gegen die Engine bleiben unberührt. Ist die Grenze erreicht, weichen die Aufgaben aus den ältesten Partien.
* Die KI erklärt nur auf Klick, nicht automatisch bei jedem Fehler.
* Gespeichert werden bis zu 40 Analysen (`localStorage`, Eintrag `zlc_imp`, je Partie etwa 15 000 Zeichen bei 60 Halbzügen bis 35 000 bei 140, gemessen am 17.12.2026; 40 Analysen belegen also rund 1 Mio. Zeichen); erneutes Öffnen geht ohne neue Rechnung. Der Benutzername steht in `zlc_set`.
* Nicht unterstützt: Chess960 und andere Varianten, Partie-Links (dafür gibt es keine dokumentierte Schnittstelle).
* Die Urteile können von der Analyse bei Chess.com abweichen, weil eine andere Engine-Tiefe rechnet.

## Fehler-Training

Zielscheibe oben rechts. Die Aufgaben sind Stellungen aus eigenen Partien, in denen ein grober Fehler passiert ist. Gesucht ist der bessere Zug; gleichwertige Züge zählen auch.

* Eine Runde hat höchstens 10 Aufgaben. Aus der Statistik heraus lässt sie sich auf eine Fehlerart oder Spielphase eingrenzen.
* Zwei Versuche je Aufgabe, danach zeigt der Coach die Lösung.
* Züge im Text sind antippbar wie in der Partie-Analyse: Das Brett spielt die Folge bis kurz vor den Zug nach und zeigt ihn als Pfeil, die Kopfzeile nennt die Variante. Grün ist die Lösung (oder ein gleichwertiger Zug), orange der Zug aus der Partie, ein falscher Versuch und was darauf folgt. ↶ oder ein Tipp aufs Brett führt zurück zur Aufgabe; das Nachsehen zählt nicht als Versuch. Solange die Aufgabe offen ist, werden Züge der Lösung nicht verlinkt, weil die Kopfzeile sie sonst verriete.
* Wiederholung in wachsenden Abständen: auf Anhieb gelöst kommt die Aufgabe nach 1, 3, 7 und 16 Tagen wieder. Beim fünften Mal gilt sie als gelernt und verschwindet. Nicht gelöst beginnt sie am nächsten Tag von vorn.

## Statistik

Balken oben rechts. Zwei Reiter: „Meine Partien“ (Chess.com und PGN) und „Gegen die Engine“. Die beiden werden nicht vermischt, weil die Engine anders spielt als Menschen.

* „Gegen die Engine“ zählt nur Aufgaben aus Engine-Partien, auch beim Start des Fehler-Trainings von dort; fällige Aufgaben aus Importen stehen darunter als Hinweis. Abgebrochene Partien (ab 5 eigenen Zügen) sind eigens ausgewiesen. „Engine-Fortschritt löschen“ lässt importierte Aufgaben und ihren Lernstand stehen.
* Oben steht unter „Meine Partien“ immer eine Empfehlung: die häufigste Fehlerart der gewählten Partien, mit Merksatz und einem Knopf, der nur passende Aufgaben aus dem Fehler-Training startet.
* Taktik-Bilanz: grobe Fehler nach Art, bestrafte Fehler des Gegners, gefundene Matts in 1 bis 3, gewonnene Gewinnstellungen.
* Spielphasen: grobe Fehler je 10 eigene Züge. „Schwächste“ erst ab 20 Zügen je Phase und 20 % Abstand.
* Eröffnungen: Bilanz und Stellung nach Zug 10, je Farbe, immer aus allen Partien. Erkannt wird über die Stellung, also auch bei Zugumstellung; die Liste steht in `stats.js`.
* Leitzahl sind grobe Fehler (Patzer, Fehler, verpasste Matts), nicht die Genauigkeit, weil die auch mit mehreren groben Fehlern hoch bleibt. Trend: Vergleich mit den gleich vielen Partien davor, ab 5 Partien.
* Automatische Analyse: Ist ein Benutzername gespeichert, lädt der Coach beim Start die letzten 20 Partien von Chess.com (höchstens alle 30 Minuten) und analysiert neue der Reihe nach. Das läuft nur bei offener App und wartet, solange ein Zug geprüft wird. Anhalten und Fortsetzen geht in der Statistik.
* Gespeichert wird je Partie ein kleiner Eintrag (`zlc_stat`, höchstens 500 Partien). Er bleibt, auch wenn die volle Analyse (`zlc_imp`, 40 Partien) verdrängt wird.

## Datenschutz

Partien, Fortschritt und Übungsaufgaben bleiben auf dem Gerät. Bei einer Frage an den Coach gehen Stellung, Zugliste und die Frage an den gewählten KI-Anbieter. Beim Import und beim automatischen Laden geht nur der Benutzername an Chess.com. An den KI-Anbieter gehen auch bei der Partie-Analyse keine Benutzernamen und keine PGN-Kopfzeilen.

Ohne KI-Schlüssel und ohne Benutzernamen für Chess.com verbindet sich die App nur mit GitHub, wo sie gehostet ist. Auch die Schrift liegt im Repo und wird nicht bei Google geladen.

## Technik

Reines HTML und JavaScript ohne Build-Schritt.

```text
index.html           App (Brett, Partie, Coach, Training, Partie-Analyse, Statistik, Einstellungen)
llm.js               Anbindung Gemini / OpenAI / Claude (ein Aufruf pro Frage, ohne Werkzeuge)
backup.js            Sicherung als Datei, Erinnerung, Rückfrage, dauerhafter Speicher
stats.js             Statistik: Eröffnungen erkennen, Partien zusammenfassen
chess.js             Regeln und Zuggenerierung (chess.js, BSD-2-Clause)
stockfish-lite.*     Stockfish als WebAssembly im Web Worker (GPLv3)
pieces.css           Schachfiguren-Schrift
fonts/               Schrift Inter (OFL 1.1)
favicon.svg          App-Symbol (Vorlage), daraus apple-touch-icon.png und icon-192.png
tests/               Browsertests
```

Ändert sich `llm.js`, `backup.js` oder `stats.js`, muss die Nummer am Script-Tag in `index.html` steigen (`?v=…`), sonst lädt der Browser die alte Datei.

Ändert sich das App-Symbol, alle drei Bilddateien erneuern und `?v=…` an den Symbol-Links in `index.html` erhöhen. `apple-touch-icon.png` bleibt quadratisch und ohne Transparenz, die Ecken rundet iOS selbst.

Gespeichert wird alles im `localStorage` des Browsers:

| Eintrag | Inhalt | in der Sicherung |
|---|---|---|
| `zlc_game` | laufende Partie mit Chat (je Nachricht optional `ln`: die Zugfolgen für die Links) | ja |
| `zlc_prof` | Partien gegen die Engine, Aufgaben mit Lernstand | ja |
| `zlc_imp` | volle Analysen importierter Partien (40) | ja |
| `zlc_stat` | Statistik-Eintrag je importierter Partie (500) | ja |
| `zlc_set` | Einstellungen, Benutzername bei Chess.com, Brettgröße in der Analyse | ja |
| `zlc_keys`, `zlc_ai` | API-Schlüssel, Anbieter und Modell | ja |
| `zuglotse_ai_v1` | mit Zuglotse geteilter Schlüssel (Gemini oder OpenAI) | ja |
| `zlc_think2_…`, `zlc_reason_…`, `zlc_anthink_…` | gemerkte Denkstufe je Modell | ja |
| `zlc_storage_since`, `zlc_backup_at`, `zlc_backup_later` | Alter des Speichers, letzte Sicherung, verschobene Erinnerung | nein |

Lokal testen:

```bash
python3 -m http.server 8000
```

Dann <http://localhost:8000> öffnen. Ein direktes Öffnen der Datei funktioniert nicht, weil der Browser den Engine-Worker sonst blockiert.

Browsertests (Playwright; KI-Anbieter und Chess.com werden simuliert, die Engine rechnet echt):

```bash
python3 -m http.server 8765
node tests/coach.test.mjs    # Coach, Engine-Antworten, KI-Anbieter, Brettprüfung, Züge antippen in der Partie
node tests/import.test.mjs   # Partie-Analyse: Chess.com-Liste, PGN, Nachspielen, Live-Partie unverändert
node tests/training.test.mjs # Fehler-Training: Züge antippen, Variante, zurück zur Aufgabe
node tests/stat.test.mjs     # Statistik, automatische Analyse
node tests/backup.test.mjs   # Sicherung: Sichern, Wiederherstellen, Erinnerung, Rückfrage
```

## Offene Punkte

* Brettprüfung: abgestimmt am 27.12.2026 an echten Antworten von drei Gemini-Flash-Lite-Modellen, nicht an Claude oder OpenAI (dafür lag kein Schlüssel vor). Kommt trotzdem ein falscher Satz durch, gehört er in `FALSCHE` in `tests/coach.test.mjs`; wird ein richtiger beanstandet, in `WAHR`.
* Fehlerart „Matt zugelassen“: Vom 17.12.2026, 16:32 Uhr, bis zum Einspielen der Korrektur wurde sie nicht vergeben, solche Züge hießen „Stellungsfehler“ oder „Drohung übersehen“. Partien aus dieser Zeit: einmal die Analyse öffnen (Lupe), dann wird ihr Statistik-Eintrag neu berechnet. Bereits angelegte Übungsaufgaben behalten die alte Fehlerart.
* Zuglotse bekommt Claude: Dort muss das Lesen von `zuglotse_ai_v1` (`app/_components/chess-app.tsx`, Zeile `key?.provider === 'openai' ? 'openai' : 'gemini'`) Claude erkennen, sonst schickt Zuglotse den eigenen Claude-Schlüssel an Google. Der Coach ist darauf vorbereitet (siehe „Was ohne und was mit KI-Schlüssel geht“).
* Die Schlüssel liegen im gemeinsamen Speicher aller Apps unter `astromatz.github.io`. Ganz trennen ließe sich das nur mit einer eigenen Adresse (Domain) für die Apps mit Schlüsseln.

## Hosting auf GitHub Pages

Settings → Pages → Build and deployment → Source: **Deploy from a branch**, Branch `main`, Ordner `/ (root)`.

## Lizenz

GPLv3 (siehe `LICENSE`), weil Stockfish unter der GPLv3 steht. chess.js © Jeff Hlywa, BSD-2-Clause. Schrift Inter © The Inter Project Authors, SIL Open Font License 1.1 (siehe `fonts/LICENSE-Inter.txt`).
