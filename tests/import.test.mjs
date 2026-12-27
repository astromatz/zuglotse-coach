/* Browser-Test für die Partie-Analyse (Import von Chess.com oder PGN).
   Start im Repo-Ordner:  python3 -m http.server 8765   und dann:  node tests/import.test.mjs
   Chess.com und Gemini werden simuliert, es geht keine Anfrage an echte Dienste. Die Engine rechnet echt. */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const URL = 'http://localhost:8765/index.html';
const LIVE = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'f6d5'];
// Partie A: Weiß (der Schüler) tappt in die Falle: 4.Sxe5? Dg5 5.Sxf7?? Dxg2 6.Tf1 Dxe4+ 7.Le2 Sf3#
const PGN_A = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.10"]
[White "MeinName"]
[Black "gegner99"]
[Result "0-1"]
[WhiteElo "812"]
[BlackElo "835"]
[TimeControl "600"]
[Termination "gegner99 won by checkmate"]
[Link "https://www.chess.com/game/live/111"]

1. e4 {[%clk 0:10:00]} 1... e5 {[%clk 0:09:59]} 2. Nf3 {[%clk 0:09:58.3]} 2... Nc6 {[%clk 0:09:57]} 3. Bc4 {[%clk 0:09:50]} 3... Nd4 {[%clk 0:09:50]} 4. Nxe5 {[%clk 0:09:40]} 4... Qg5 {[%clk 0:09:41]} 5. Nxf7 {[%clk 0:09:39]} 5... Qxg2 {[%clk 0:09:30]} 6. Rf1 {[%clk 0:09:20]} 6... Qxe4+ {[%clk 0:09:10]} 7. Be2 {[%clk 0:09:00]} 7... Nf3# {[%clk 0:09:00]} 0-1`;
// Partie C: Schwarz verliert mit dem Schäfermatt
const PGN_C = `[White "Alice"]\n[Black "Bob"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`;
const now = Math.floor(Date.now() / 1000);
const gameA = { url: 'https://www.chess.com/game/live/111', pgn: PGN_A, time_control: '600', end_time: now - 3600, rated: true, time_class: 'rapid', rules: 'chess',
  white: { rating: 812, result: 'checkmated', username: 'MeinName' }, black: { rating: 835, result: 'win', username: 'gegner99' } };
const game960 = { url: 'https://www.chess.com/game/live/222', pgn: '[Variant "Chess960"]\n\n1. e4 e5 *', time_control: '180', end_time: now - 7200, time_class: 'blitz', rules: 'chess960',
  white: { rating: 900, result: 'win', username: 'MeinName' }, black: { rating: 880, result: 'resigned', username: 'xy' } };
const gameC = { url: 'https://www.chess.com/game/live/333', pgn: PGN_C.replace('Alice', 'zz').replace('Bob', 'meinname'), time_control: '1/86400', end_time: now - 86400 * 20, time_class: 'daily', rules: 'chess',
  white: { rating: 700, result: 'win', username: 'zz' }, black: { rating: 690, result: 'checkmated', username: 'meinname' } };
const CORS = { 'access-control-allow-origin': '*' };
const sse = t => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\n\n`;
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FEHLER ') + msg); if (!c) fails++ };

async function setup(browser, { key = false, cc = '', chesscom, stat = null } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const prompts = [], ccCalls = [], antworten = []; // antworten: Texte der KI für die nächsten Anfragen, sonst der feste Satz
  await page.route('https://generativelanguage.googleapis.com/**', async r => {
    prompts.push(r.request().postData() || '');
    await r.fulfill({ status: 200, contentType: 'text/event-stream', headers: CORS, body: sse(antworten.shift() || 'Erklärung vom Coach. Der Springer auf e5 ist stark.') });
  });
  await page.route('https://api.chess.com/**', async r => { ccCalls.push(r.request().url()); await (chesscom || (r => r.abort()))(r) });
  await page.addInitScript(({ key, cc, LIVE, stat }) => {
    if (sessionStorage.getItem('init')) return;
    sessionStorage.setItem('init', '1');
    localStorage.clear();
    localStorage.setItem('zlc_game', JSON.stringify({ color: 'w', moves: LIVE, recs: {}, chat: [{ who: 'sys', text: 'Live-Partie', id: 1 }], paused: null, log: [], tries: {}, undos: 0, gid: 1 }));
    localStorage.setItem('zlc_set', JSON.stringify({ cc, batch: false })); // automatische Analyse: eigener Test in stat.test.mjs
    if (stat) localStorage.setItem('zlc_stat', JSON.stringify(stat));
    if (key) {
      localStorage.setItem('zuglotse_ai_v1', JSON.stringify({ provider: 'gemini', apiKey: 'test', model: '' }));
      localStorage.setItem('zlc_ai', JSON.stringify({ provider: 'gemini', v: 3, per: { gemini: { model: 'gemini-flash-lite-latest', choices: ['gemini-flash-lite-latest'] } } }));
    }
  }, { key, cc, LIVE, stat });
  await page.goto(URL);
  await page.waitForFunction(() => /·/.test(document.getElementById('state').textContent), null, { timeout: 60000 });
  return { page, prompts, ccCalls, antworten };
}
const okChesscom = async r => {
  const u = r.request().url();
  const body = u.endsWith('/games/archives') ? { archives: ['https://api.chess.com/pub/player/meinname/games/2026/11', 'https://api.chess.com/pub/player/meinname/games/2026/12'] }
    : u.endsWith('/2026/12') ? { games: [game960, gameA] } : u.endsWith('/2026/11') ? { games: [gameC] } : null;
  if (!body) return r.fulfill({ status: 404, headers: CORS, body: '{}' });
  await r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
};
const chip = (page, label) => page.locator('#chips button', { hasText: label }).click();
const state = page => page.locator('#state').textContent();
const waitDone = page => page.waitForFunction(() => [...document.querySelectorAll('.msg.coach')].some(m => /Analyse fertig/.test(m.textContent)), null, { timeout: 120000 });

const browser = await chromium.launch();
try {
  /* 1. Chess.com: Liste laden, Partie analysieren, nachspielen, Live-Partie bleibt unberührt */
  {
    const { page, prompts, ccCalls } = await setup(browser, { chesscom: okChesscom });
    await page.waitForTimeout(500);
    const live0 = await page.evaluate(() => localStorage.getItem('zlc_game'));
    await page.click('#bImp');
    ok(await page.locator('#imp').isVisible(), 'Import-Blatt öffnet sich');
    ok(/Benutzernamen/.test(await page.locator('#ccNote').textContent()), 'ohne gespeicherten Namen: Aufforderung, ihn einzutragen');
    await page.fill('#ccUser', 'MeinName');
    await page.click('#bCC');
    await page.waitForFunction(() => document.querySelectorAll('#ccList .gi').length === 3, null, { timeout: 10000 });
    const rows = await page.locator('#ccList .gi').allTextContents();
    ok(/Niederlage gegen gegner99 \(835\)/.test(rows[0]) && /Schnellschach 10 min/.test(rows[0]), `neueste Partie oben: „${rows[0]}“`);
    ok(await page.locator('#ccList .gi').nth(1).isDisabled() && /Variante/.test(rows[1]), 'Chess960 ist ausgegraut');
    ok(/Niederlage/.test(rows[2]) && /Fernschach 1 Tag\/Zug/.test(rows[2]), `Partie als Schwarz aus dem Vormonat: „${rows[2]}“`);
    ok(ccCalls.length === 3, `Abrufe bei Chess.com: Archivliste + 2 Monate (${ccCalls.length})`);

    const t0 = Date.now();
    await page.locator('#ccList .gi').first().click();
    await page.waitForSelector('.app.review');
    ok(/Startstellung/.test(await state(page)), 'Analyse beginnt in der Startstellung');
    ok(await page.locator('#graph').isVisible() && !(await page.locator('#evalbar').isVisible()), 'Verlaufskurve ersetzt die Bewertungsleiste');
    ok(await page.locator('#chips button').count() === 6, 'sechs Knöpfe in der Analyse (mit ✎)');
    ok(await page.evaluate(() => { const c = document.getElementById('chips'); return c.scrollWidth <= c.clientWidth }), 'alle Knöpfe bei 390 px ohne Wischen sichtbar');
    const chipBox = await page.locator('#chips').boundingBox();
    ok(chipBox.height < 50, `Knöpfe in einer Zeile (Höhe ${Math.round(chipBox.height)} px)`);
    await waitDone(page);
    ok(true, `Analyse fertig nach ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    ok(await page.locator('.strip .m').count() === 14, 'Zugleiste zeigt alle 14 Halbzüge');
    const marks = await page.evaluate(() => [...document.querySelectorAll('.strip .m')].filter(e => !e.classList.contains('opp') && /patzer|fehler/.test(e.className)).map(e => e.textContent));
    ok(marks.some(m => /Sxf7/.test(m)), `eigene Fehler markiert: ${marks.join(', ')}`);
    const sum = await page.locator('.msg.coach', { hasText: 'Analyse fertig' }).textContent();
    ok(/Genauigkeit: du \d+ %, dein Gegner \d+ %/.test(sum), `Zusammenfassung: ${sum.slice(0, 120)}`);
    ok(await page.locator('.msg.coach', { hasText: 'Analyse fertig' }).locator('.acts button').count() >= 1, 'Schlüsselmomente als Knöpfe');

    await page.locator('.msg.coach', { hasText: 'Analyse fertig' }).locator('.acts button').first().click();
    const s1 = await state(page);
    ok(/\?/.test(s1) && /besser/.test(s1), `Schlüsselmoment: „${s1}“`);
    ok(await page.locator('svg.arrows').count() === 1, 'grüner Pfeil zeigt den besseren Zug');
    ok(await page.locator('.msg.coach', { hasText: 'Analyse fertig' }).locator('.acts button').count() >= 1, 'Knöpfe bleiben nach dem Tippen stehen');

    await page.click('#bNext');
    await page.keyboard.press('ArrowLeft');
    ok(await state(page) === s1, 'Pfeiltasten und ▶ blättern vor und zurück');
    await page.locator('.strip .m').first().click();
    ok(/^1\. e4/.test(await state(page)), `Tipp in die Zugleiste: „${await state(page)}“`);
    await chip(page, 'Fehler ›');
    const s2 = await state(page);
    ok(/\?/.test(s2), `Nächster Fehler springt zu: „${s2}“`);

    await chip(page, 'Warum?');
    await page.waitForFunction(() => { const m = [...document.querySelectorAll('.msg.coach')].at(-1); return m && /Besser war/.test(m.textContent) && !m.querySelector('.typing') }, null, { timeout: 20000 });
    ok(true, `Warum? ohne Schlüssel: ${(await page.locator('.msg.coach').last().textContent()).slice(0, 150)}`);
    ok(await page.locator('.msg.me .at').last().textContent() === 'bei ' + s2.split(' · ')[0].replace(/[?!]+$/, ''), `Frage trägt ihren Zug: „${await page.locator('.msg.me .at').last().textContent()}“`);
    ok(prompts.length === 0, 'ohne Schlüssel keine KI-Anfrage');

    /* Fazit: Auswertung der ganzen Partie, ohne Schlüssel nur von der Engine */
    await chip(page, 'Fazit');
    await page.waitForFunction(() => /Ganze Partie: Niederlage/.test([...document.querySelectorAll('.msg.coach')].at(-1).textContent), null, { timeout: 20000 });
    const fz = await page.locator('.msg.coach').last().innerText();
    console.log(fz);
    ok(/Eröffnung \(Zug 1–7\): du \d+ %/.test(fz) && /Größter Umschwung: .*Besser war/.test(fz) && /am Ende Matt/.test(fz), 'Fazit nennt Phase, Umschwung und Ausgang');
    ok(await page.locator('.msg.me').last().locator('.at').count() === 0, 'Fazit-Frage hängt an keinem einzelnen Zug');
    ok(prompts.length === 0, 'Fazit ohne Schlüssel: keine KI-Anfrage');
    ok(/Zum Beispiel: /.test(fz) && !/Mal in Folge/.test(fz) && await page.locator('.msg.coach .acts button', { hasText: 'üben' }).count() === 0, 'erste ausgewertete Partie: konkreter Fall, aber kein Wiederholungshinweis und kein Übungsknopf');

    /* Aufgaben aus der importierten Partie */
    const pz = await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_prof')).puzzles);
    ok(pz.length >= 1 && pz.length <= 3 && pz.every(p => p.imp === 1 && p.color === 'w' && p.gid === 'https://www.chess.com/game/live/111' && p.best), `${pz.length} Aufgaben aus dem Import, höchstens 3`);
    ok(+(await page.locator('#trainCnt').textContent()) === pz.length, 'Zähler an der Zielscheibe stimmt');

    const gb = await page.locator('#graph').boundingBox();
    await page.mouse.click(gb.x + gb.width - 2, gb.y + gb.height / 2);
    ok(/Sf3#/.test(await state(page)) && /Matt/.test(await state(page)), `Tipp ans Ende der Kurve: „${await state(page)}“`);

    await chip(page, 'Beenden');
    ok(!(await page.locator('.app.review').count()), 'Beenden führt zur Partie zurück');
    ok(await page.locator('.strip .m').count() === LIVE.length, 'Zugleiste zeigt wieder die Live-Partie');
    ok(await page.evaluate(() => localStorage.getItem('zlc_game')) === live0, 'Live-Partie (zlc_game) ist unverändert');
    ok(await page.locator('.msg', { hasText: 'Analyse fertig' }).count() === 0, 'Analyse-Chat bleibt aus dem Partie-Chat heraus');
    const imp = await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_imp')));
    ok(imp.games.length === 1 && imp.games[0].ev.length === 15 && imp.games[0].ev.every(Boolean) && imp.games[0].acc.me != null, `Analyse gespeichert (${JSON.stringify(imp).length} Zeichen)`);
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_set')).cc) === 'MeinName', 'Benutzername gemerkt');

    await page.click('#bImp');
    await page.waitForFunction(() => document.querySelectorAll('#ccList .gi').length === 3);
    ok(/\d+ %/.test(await page.locator('#ccList .gi').first().textContent()) && ccCalls.length === 3, 'Liste zeigt die Genauigkeit, ohne erneuten Abruf');
    const t1 = Date.now();
    await page.locator('#ccList .gi').first().click();
    await waitDone(page);
    ok(Date.now() - t1 < 3000, `gespeicherte Analyse öffnet sofort (${Date.now() - t1} ms)`);
    await chip(page, 'Beenden');

    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_prof')).puzzles.length) === pz.length, 'erneutes Öffnen legt keine doppelten Aufgaben an');
    await page.click('#bStat');
    ok(/0–0–1/.test(await page.locator('#statBody .kpis').textContent()), 'Statistik zählt die einzeln geöffnete Partie');
    await page.click('#bStatClose');
    await page.click('#bTrain');
    ok(/importierten Partie/.test(await page.locator('#strip').textContent()), 'Training startet mit der importierten Aufgabe');
    await chip(page, 'Training beenden');
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_game')).moves.length) === LIVE.length, 'Live-Partie steht nach dem Training wieder da');

    /* PGN einfügen: Namen passen nicht → Farbe wählen; Schwarz dreht das Brett */
    await page.click('#bImp');
    await page.locator('#segImp button', { hasText: 'PGN' }).click();
    await page.fill('#pgnIn', 'das ist keine Partie');
    await page.click('#bPgn');
    ok(/nicht nach einer gültigen Partie/.test(await page.locator('#pgnNote').textContent()), 'ungültiger Text wird abgelehnt');
    await page.fill('#pgnIn', PGN_C);
    await page.click('#bPgn');
    ok(await page.locator('#pgnSide').isVisible(), 'unbekannte Namen: Frage nach der Farbe');
    await page.locator('#segSide button', { hasText: 'Schwarz' }).click();
    await page.waitForSelector('.app.review');
    ok(await page.locator('#board .sq').first().getAttribute('data-sq') === 'h1', 'als Schwarz ist das Brett gedreht');
    await waitDone(page);
    ok(true, 'PGN-Partie analysiert');
    await chip(page, 'Beenden');
    await page.click('#bImp');
    await page.locator('#segImp button', { hasText: 'PGN' }).click();
    ok(await page.locator('#pgnList .gi').count() === 1, 'eingefügte Partie steht in der Liste');
    await page.close();
  }

  /* 2. Fehlermeldungen von Chess.com */
  {
    const { page } = await setup(browser, { chesscom: r => r.request().url().includes('/gibtsnicht/') ? r.fulfill({ status: 404, headers: CORS, body: '{}' }) : r.abort() });
    await page.click('#bImp');
    await page.fill('#ccUser', 'gibtsnicht');
    await page.click('#bCC');
    await page.waitForFunction(() => /gibt es bei Chess.com nicht/.test(document.getElementById('ccNote').textContent), null, { timeout: 10000 });
    ok(true, 'unbekannter Name: klare Meldung');
    await page.fill('#ccUser', 'netzweg');
    await page.click('#bCC');
    await page.waitForFunction(() => /nicht erreichbar/.test(document.getElementById('ccNote').textContent), null, { timeout: 20000 });
    await page.locator('#ccNote button', { hasText: 'PGN einfügen' }).click();
    ok(await page.locator('#impPGN').isVisible(), 'Chess.com nicht erreichbar: Knopf führt zu PGN einfügen');
    await page.locator('#segImp button', { hasText: 'Chess.com' }).click();
    await page.fill('#ccUser', 'a b');
    await page.click('#bCC');
    ok(/3–25 Zeichen/.test(await page.locator('#ccNote').textContent()), 'ungültiger Name wird vor dem Abruf abgefangen');
    await page.close();
  }

  /* 3. Mit Schlüssel: Warum? fragt die KI mit den Fakten zur Stellung, aber ohne Namen */
  {
    /* zwei ältere ausgewertete Partien, jeweils mit „Drohung übersehen“ als häufigstem Fehler: Partie A ist dann die dritte in Folge */
    const old = d => ({ id: 'alt' + d, d, r: 'N', c: 'w', cls: 'Schnellschach', op: null, a: 70, oa: 80, n: 20, b: 5, ph: [[10, 700, 1], [10, 700, 1], [0, 0, 0]], th: { drohung_uebersehen: 2, taktik_verpasst: 1 }, mf: 0, mm: 0, g: 0, u: 0, v10: null, win: 0 });
    const { page, prompts, antworten } = await setup(browser, { key: true, cc: 'MeinName', chesscom: okChesscom, stat: { games: [old(1000), old(2000)] } });
    await page.click('#bImp');
    await page.waitForFunction(() => document.querySelectorAll('#ccList .gi').length === 3, null, { timeout: 10000 });
    ok(true, 'gespeicherter Name: Liste lädt ohne Eingabe');
    await page.locator('#ccList .gi').first().click();
    await waitDone(page);
    await chip(page, 'Fehler ›');
    await chip(page, 'Warum?');
    await page.waitForFunction(() => /Erklärung vom Coach/.test([...document.querySelectorAll('.msg.coach')].at(-1).textContent), null, { timeout: 20000 });
    const eng = await page.locator('.msg.coach').last().locator('.eng').textContent();
    ok(/Besser war/.test(eng), `Engine-Antwort steht über der KI-Erklärung: ${eng.slice(0, 100)}`);
    ok(prompts.length === 1, `genau eine KI-Anfrage (${prompts.length})`);
    /* Züge im Text antippbar: Partiezug springt hin, Engine-Zug zeigt Pfeil(e), Feld im KI-Text bleibt Text */
    {
      const msg = page.locator('.msg.coach').last();
      const spans = await msg.locator('.eng .mv').evaluateAll(els => els.map(e => ({ t: e.textContent, go: e.dataset.go, at: e.dataset.at, n: e.dataset.uci ? e.dataset.uci.split(',').length : 0 })));
      console.log('antippbar:', JSON.stringify(spans));
      const game = spans.find(x => x.go), one = spans.find(x => x.n === 1), seq = spans.filter(x => x.n > 1).at(-1);
      ok(game && one && seq, 'Engine-Antwort: Partiezug, besserer Zug und Zugfolge sind antippbar');
      ok(await msg.locator('.txt .mv').count() === 0, 'Feld im KI-Text („auf e5“) wird nicht verlinkt');
      /* Fund vom iPhone: „15… 0-0-O“ wurde als kurze Rochade gelesen und über eine Engine-Folge verlinkt */
      const lk = await page.evaluate(() => ['Der Fehler 15… 0-0-O war schlecht.', 'Zug 99. Sxf7 gab es nie.', 'Nach 4. Sxe5-Manöver'].map(t => mdMv(t, { ctx: 7, why: true, last: null }, false)));
      ok(!lk.some(h => h.includes('<span')), 'Zug mit Nummer, die zu keinem Partiezug passt, bleibt Text; Rochade wird nicht halb gelesen: ' + lk.join(' | '));
      const arrowsOnBoard = () => page.locator('#board svg.arrows g').count();
      const cur = () => state(page);
      await msg.locator('.eng .mv', { hasText: one.t }).first().click();
      ok(await arrowsOnBoard() === 1 && !(await cur()).includes(game.t.replace(/^\d+\. ?/, '')), `„${one.t}“ antippen: Stellung vor dem Zug, ein Pfeil`);
      await msg.locator('.eng .mv').filter({ hasText: seq.t }).last().click();
      ok(await arrowsOnBoard() === 1 && /Variante/.test(await cur()) && /nicht gespielt/.test(await cur()), `„${seq.t}“ antippen: Folge nachgespielt, ein Pfeil (${await cur()})`);
      await page.click('#bNext');
      ok(!/Variante/.test(await cur()), '▶ führt aus der Variante zurück in die Partie');
      await msg.locator('.eng .mv').filter({ hasText: seq.t }).last().click();
      await msg.locator('.eng .mv', { hasText: game.t }).first().click();
      ok((await cur()).includes(game.t.replace(/^\d+\. ?/, '')), `„${game.t}“ antippen springt zum Partiezug (${await cur()})`);
    }
    const pr = prompts[0];
    ok(/NACHBESPRECHUNG/.test(pr) && /Zuletzt gespielter Zug \(vom Schüler\)/.test(pr) && /So ging die Partie tatsächlich weiter/.test(pr), 'Prompt enthält Nachbesprechung, Urteil und tatsächlichen Verlauf');
    ok(!/gegner99|meinname/i.test(pr), 'Prompt enthält keine Benutzernamen');
    const last = () => page.waitForFunction(() => { const m = [...document.querySelectorAll('.msg.coach')].at(-1); return /Erklärung vom Coach/.test(m.textContent) && !m.querySelector('.typing') }, null, { timeout: 20000 });
    await page.locator('.msg .acts button', { hasText: 'Ganze Partie auswerten' }).click();
    await page.waitForFunction(() => /Ganze Partie:/.test([...document.querySelectorAll('.msg.coach')].at(-1).textContent), null, { timeout: 20000 });
    await last();
    ok(prompts.length === 2, `Fazit: genau eine weitere KI-Anfrage (${prompts.length})`);
    const pw = JSON.parse(prompts[1]).contents.at(-1).parts[0].text;
    console.log(pw.slice(pw.indexOf('=== Nachbesprechung')));
    ok(/AUSWERTUNG einer ganzen/.test(pw) && /Phasen/.test(pw) && /Wichtigste Fehler des Schülers/.test(pw) && !/undefined|NaN|null/.test(pw), 'Fazit-Prompt enthält Verlauf, Phasen und Fehler');
    ok(!/gegner99|meinname/i.test(pw), 'Fazit-Prompt enthält keine Benutzernamen');
    /* Rat mit konkretem Fall (A) und Hinweis auf die Wiederholung samt Übungsknopf (B).
       „häufigster“ oder „schwerster“: je nach Engine-Lauf zählt 4. Sxe5 mal als Drohung übersehen, mal nicht (siehe needsDeep) */
    const fz3 = await page.locator('.msg.coach').last().locator('.eng').innerText();
    console.log('Rat:', fz3.slice(fz3.indexOf('Dein ')));
    ok(/Dein (häufigster Fehler: Drohung übersehen \(\d×\)|schwerster Fehler: \d+[.…] \S+ \(Drohung übersehen\))\. Zum Beispiel: Vor \d+[.…] \S+ war (dein|deine) \S+ auf [a-h][1-8] schon angegriffen, danach schlägt dein Gegner mit \S+( \(Folge: [^)]+\))?\./.test(fz3), 'Rat nennt den konkreten Fall aus der Partie');
    ok(/Drohung übersehen zum 3\. Mal in Folge/.test(fz3), 'Wiederholung in 3 Partien wird genannt');
    ok(/Konkreter Fall aus dieser Partie: Vor /.test(pw) && /nicht wörtlich wiederholen/.test(pw) && /verweise auf diesen Knopf/.test(pw) && !/Gewohnheit dagegen/.test(pw), 'KI bekommt den Fall, die Wiederholung und den Hinweis auf den Knopf');
    const tb = page.locator('.msg.coach .acts button', { hasText: 'Drohung übersehen üben' });
    ok(await tb.count() === 1, `Knopf zum gezielten Üben: „${await tb.first().textContent().catch(() => '')}“`);
    /* Eingabefeld erst nach ✎, nach dem Senden wieder weg */
    ok(!(await page.locator('#q').isVisible()), 'Analyse: Eingabefeld ist zunächst ausgeblendet');
    await page.click('#bAsk');
    ok(await page.locator('#q').isVisible() && await page.evaluate(() => document.activeElement.id === 'q'), '✎ öffnet das Eingabefeld mit Cursor');
    await page.fill('#q', 'Wo habe ich die Partie verloren?');
    await page.click('#bSend');
    await page.waitForFunction(() => document.querySelectorAll('.msg.me').length === 3);
    ok(!(await page.locator('#q').isVisible()), 'nach dem Senden ist das Eingabefeld wieder weg');
    await last();
    ok(prompts.length === 3 && /ÜBERBLICK ÜBER DIE GANZE PARTIE/.test(prompts[2]), 'freie Frage kennt die ganze Partie');
    /* Variante anzeigen, dann ein Knopf: zurück zur Partiestellung */
    await page.locator('.msg.coach .eng .mv[data-uci*=","]').first().click();
    ok(/Variante/.test(await state(page)), 'Variante wird angezeigt');
    await chip(page, 'Bester Zug?');
    ok(!/Variante/.test(await state(page)), 'Knopf in der Variante führt zurück zur Partiestellung');
    await last();
    /* Brettprüfung: Auch in der Analyse erscheint keine KI-Antwort mit einer erfundenen Figur */
    const vorher = prompts.length;
    antworten.push('Erklärung vom Coach. Deine drei Damen auf d4, e4 und f4 stehen stark.', 'Erklärung vom Coach. Achte auf Drohungen.');
    await chip(page, 'Bester Zug?');
    await page.waitForFunction(() => /Achte auf Drohungen/.test([...document.querySelectorAll('.msg.coach')].at(-1).textContent), null, { timeout: 20000 });
    ok(prompts.length === vorher + 2 && !/Damen auf d4/.test(await page.locator('#msgs').textContent()), 'Brettprüfung: erfundene Figuren werden in der Analyse korrigiert und nie angezeigt');
    /* Brett klein: Chat wird höher, Wahl wird gemerkt, nur in der Analyse */
    const size = () => page.evaluate(() => [document.getElementById('board').getBoundingClientRect().height, document.getElementById('msgs').clientHeight, document.getElementById('strip').clientWidth]);
    const [b1, m1, s1] = await size();
    await page.click('#bSize');
    const [b2, m2, s2] = await size();
    ok(b2 <= 261 && m2 - m1 >= b1 - b2 - 2 && s2 >= s1, `Brett klein: Brett ${Math.round(b1)}→${Math.round(b2)} px, Chat ${m1}→${m2} px, Zugleiste ${s1}→${s2} px`);
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_set')).small === true), 'Brettgröße steht in zlc_set');
    await tb.click();
    ok(await page.locator('.app.train').count() === 1 && /Fehler-Training/.test(await state(page)), 'Übungsknopf startet das Fehler-Training');
    ok(await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('zlc_prof')).puzzles, t = new Set(p.filter(x => x.theme === 'drohung_uebersehen').map(x => x.fen)); return t.size > 0 }), 'es gibt Aufgaben dieser Fehlerart');
    ok(!(await page.locator('#bSize').isVisible()) && await page.locator('#q').isVisible() && (await page.locator('#board').boundingBox()).height > 300, 'außerhalb der Analyse: großes Brett, Eingabefeld da, kein Größen-Knopf');
    await chip(page, 'Training beenden');
    await page.close();
  }

  /* 4. PGN-Feld: Knöpfe nur mit Text, Leeren, Start beim Einfügen, Feld danach leer */
  {
    const { page } = await setup(browser, { cc: 'MeinName' });
    await page.click('#bImp');
    await page.locator('#segImp button', { hasText: 'PGN' }).click();
    ok(await page.evaluate(() => getComputedStyle(document.getElementById('pgnIn')).fontSize) === '16px', 'PGN-Feld 16 px (iOS zoomt sonst beim Antippen)');
    ok(!(await page.locator('#pgnBtns').isVisible()) && !(await page.locator('#bPaste').count()), 'leeres Feld: keine Knöpfe, kein Zwischenablage-Knopf');
    ok(/lange ins Feld tippen/.test(await page.locator('#impPGN .note').first().textContent()), 'Hinweis zum Einfügen steht am Feld');
    await page.fill('#pgnIn', 'alter Text');
    ok(await page.locator('#bPgn').isVisible() && await page.locator('#bPgnClr').isVisible(), 'mit Text: „Analysieren“ und „Feld leeren“ erscheinen');
    await page.click('#bPgnClr');
    ok(await page.inputValue('#pgnIn') === '' && !(await page.locator('#pgnBtns').isVisible()), '„Feld leeren“ löscht den Text und blendet die Knöpfe aus');
    await page.fill('#pgnIn', PGN_A);
    await page.click('#bPgn');
    await page.waitForSelector('.app.review');
    ok(true, '„Analysieren“ startet bearbeiteten Text');
    await chip(page, 'Beenden');
    await page.click('#bImp');
    await page.locator('#segImp button', { hasText: 'PGN' }).click();
    ok(await page.inputValue('#pgnIn') === '', 'nach dem Start ist das Feld wieder leer');
    await page.focus('#pgnIn');
    await page.evaluate(t => { const el = document.getElementById('pgnIn'); el.value = t; el.dispatchEvent(new Event('input')); el.dispatchEvent(new ClipboardEvent('paste')) }, PGN_C.replace('Bob', 'MeinName'));
    await page.waitForSelector('.app.review', { timeout: 5000 });
    ok(true, 'Einfügen von Hand startet die Analyse ohne weiteren Tipp');
    await page.close();
  }
  /* 5. Matt übersehen: 4. d3 lässt Dxf7# aus und stellt zugleich die Dame ein. Der Rat soll das Matt nennen, nicht „Drohung übersehen“ */
  {
    const { page } = await setup(browser, { cc: 'MeinName' });
    await page.click('#bImp');
    await page.locator('#segImp button', { hasText: 'PGN' }).click();
    await page.fill('#pgnIn', '[White "MeinName"]\n[Black "Gegner"]\n[Result "0-1"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. d3 Nxh5 0-1');
    await page.click('#bPgn');
    await page.waitForSelector('.app.review');
    await waitDone(page);
    const d3 = await page.evaluate(() => wholeR().mine.find(r => r.san === 'd3'));
    ok(d3 && d3.theme === 'matt_verpasst' && d3.mate === 1, `4. d3 gilt als Matt übersehen (${d3 && d3.theme}, Matt in ${d3 && d3.mate})`);
    await chip(page, 'Fazit');
    await page.waitForFunction(() => /Ganze Partie:/.test([...document.querySelectorAll('.msg.coach')].at(-1).textContent), null, { timeout: 20000 });
    const fz = await page.locator('.msg.coach').last().innerText();
    console.log('Rat:', fz.slice(fz.indexOf('Dein ')));
    ok(/Dein schwerster Fehler: 4\. d3 \(Matt übersehen\)\. Zum Beispiel: In Zug 4 hattest du Matt in 1 mit Dxf7#, gespielt hast du d3\./.test(fz), 'Rat nennt das ausgelassene Matt');
    await page.close();
  }
  /* 6. Matt zugelassen, ohne und mit Schlagzug: 2. g4 erlaubt Dh4#, 3… Sf6 erlaubt Dxf7#. Vom 17.12.2026 an stand die Prüfung
        hinter einem Kommentar und lief nicht mehr: g4 hieß dann „Stellungsfehler“, Sf6 „Drohung übersehen“ */
  for (const [pgn, san] of [['[White "MeinName"]\n[Black "Gegner"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1', 'g4'],
    ['[White "Gegner"]\n[Black "MeinName"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0', 'Sf6']]) {
    const { page } = await setup(browser, { cc: 'MeinName' });
    await page.click('#bImp');
    await page.locator('#segImp button', { hasText: 'PGN' }).click();
    await page.fill('#pgnIn', pgn);
    await page.click('#bPgn');
    await page.waitForSelector('.app.review');
    await waitDone(page);
    const r = await page.evaluate(s => wholeR().mine.find(r => r.san === s), san);
    ok(r && r.theme === 'matt_zugelassen', `${san} gilt als Matt zugelassen (${r && r.theme})`);
    await page.close();
  }
} finally { await browser.close() }
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
