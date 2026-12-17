/* Browser-Test für die Statistik und die automatische Analyse.
   Start im Repo-Ordner:  python3 -m http.server 8765   und dann:  node tests/stat.test.mjs
   Chess.com wird simuliert, die Engine rechnet echt. */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const URL = 'http://localhost:8765/index.html', now = Math.floor(Date.now() / 1000);
const CORS = { 'access-control-allow-origin': '*' };
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FEHLER ') + msg); if (!c) fails++ };
// Ich bin mal Weiß, mal Schwarz
const game = (id, me, moves, result, age, cls = 'rapid') => {
  const my = result === '1/2-1/2' ? 'agreed' : (result === '1-0') === (me === 'w') ? 'win' : 'resigned', op = my === 'win' ? 'resigned' : my === 'agreed' ? 'agreed' : 'win';
  const I = { rating: 800, result: my, username: 'MeinName' }, O = { rating: 810, result: op, username: 'gegner' + id };
  return { url: 'https://www.chess.com/game/live/' + id, pgn: `[White "a"]\n[Black "b"]\n[Result "${result}"]\n\n${moves} ${result}`, time_control: cls === 'blitz' ? '300' : '600', end_time: now - age * 3600, time_class: cls, rules: 'chess', white: me === 'w' ? I : O, black: me === 'w' ? O : I };
};
const OPERA = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';
const BLACKBURNE = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#';
const LONDON = '1. d4 Nf6 2. Nf3 d5 3. Bf4 e6 4. e3 Bd6 5. Bg3 O-O 6. Bd3 c5 7. c3 Nc6 8. Nbd2 b6 9. O-O Bb7 10. Ne5 Ne7 11. Qf3 Nf5';
const games = [game(1, 'w', OPERA, '1-0', 5), game(2, 'w', BLACKBURNE, '0-1', 4), game(3, 'b', LONDON, '1/2-1/2', 3, 'blitz'), game(4, 'w', '1. e4 e5 2. Nf3', '1-0', 2),
  { ...game(5, 'w', OPERA, '1-0', 1), rules: 'chess960' }];

const browser = await chromium.launch();
const open = async (store, w = 390, h = 844) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', e => ok(false, 'Skriptfehler: ' + e.message));
  await page.route('https://api.chess.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(r.request().url().endsWith('/archives') ? { archives: ['https://api.chess.com/pub/player/meinname/games/2026/12'] } : { games }) }));
  await page.addInitScript(s => { if (sessionStorage.getItem('init')) return; sessionStorage.setItem('init', '1'); localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)) }, store);
  await page.goto(URL);
  return page;
};
const get = (page, k) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
try {
  /* 1. Ohne Benutzernamen: Wegweiser statt leerer Zahlen */
  {
    const page = await open({});
    await page.click('#bStat');
    ok(/Benutzernamen bei Chess.com/.test(await page.locator('#statBody').textContent()), 'leere Statistik erklärt den ersten Schritt');
    await page.locator('#statBody button').click();
    ok(await page.locator('#imp').isVisible() && !(await page.locator('#stat').isVisible()), '„Chess.com verbinden“ öffnet den Import');
    await page.close();
  }
  /* 2. Automatische Analyse beim Start, während einer laufenden Partie */
  {
    const LIVE = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const page = await open({ zlc_set: { cc: 'MeinName', elo: 600, pref: 'w' }, zlc_game: { color: 'w', moves: LIVE, recs: {}, chat: [], paused: null, log: [], tries: {}, undos: 0, gid: 1 } });
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('zlc_stat') || '{"games":[]}')).games.length >= 1, null, { timeout: 60000 });
    const t = Date.now();
    await page.locator('[data-sq=f1]').click(); await page.locator('[data-sq=c4]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('zlc_game')).moves.length >= 6, null, { timeout: 20000 });
    ok(true, `Zug und Antwort des Gegners während der Analyse nach ${((Date.now() - t) / 1000).toFixed(1)} s`);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('zlc_stat')).games.length === 4, null, { timeout: 120000 });
    await page.waitForTimeout(400);
    const st = (await get(page, 'zlc_stat')).games, by = n => st.find(x => x.id.endsWith('/' + n));
    ok(st.map(x => x.id.at(-1)).join('') === '1234', 'vier Partien nach Datum, Chess960 fehlt');
    ok(by(4).skip === 1, 'Partie mit zwei Zügen zählt nicht');
    ok(by(1).op === 'Philidor-Verteidigung' && by(2).op === 'Italienische Partie' && by(3).op === 'Londoner System', `Eröffnungen: ${[1, 2, 3].map(n => by(n).op).join(', ')} (London über Zugumstellung)`);
    ok(by(1).r === 'S' && by(2).r === 'N' && by(3).r === 'R' && by(3).c === 'b' && by(3).cls === 'Blitz', 'Ergebnis, Farbe und Bedenkzeit stimmen');
    ok(by(1).mf === 1 && by(1).mm === 0, `Opernpartie: Matt gefunden (${by(1).mf}/${by(1).mm})`);
    ok(by(1).ph.reduce((s, p) => s + p[0], 0) === 17 && by(2).ph[0][2] >= 2, `Phasen: alle 17 Züge verteilt, ${by(2).ph[0][2]} grobe Fehler in der Eröffnung`);
    const pz = (await get(page, 'zlc_prof')).puzzles;
    ok(pz.filter(p => p.gid === by(2).id).length === Math.min(3, by(2).ph[0][2]), 'je grobem Fehler eine Aufgabe, höchstens 3');

    await page.click('#bStat');
    ok(await page.evaluate(() => { const b = document.querySelector('#stat .box'); return b.scrollWidth <= b.clientWidth }), 'Statistik passt bei 390 px in die Breite');
    const txt = await page.locator('#statBody').innerText();
    ok(/1–1–1/.test(txt) && /Erst 3 Partien/.test(txt), 'Bilanz 1–1–1 mit Hinweis auf die kleine Zahl');
    ok(await page.locator('#batBox').textContent() === '', 'Fortschrittszeile verschwindet am Ende');
    await page.selectOption('#statCls', 'Blitz');
    ok(/0–1–0/.test(await page.locator('#statBody .kpis').innerText()), 'Filter nach Bedenkzeit');
    await page.selectOption('#statCls', '');
    await page.locator('.bars button').first().click();
    ok(/Sieg · Philidor/.test(await page.locator('.pick').innerText()), 'Tipp auf einen Balken zeigt die Partie');
    await page.locator('.pick button').click();
    ok(await page.locator('.app.review').count() === 1, '„Ansehen“ öffnet die Analyse');
    await page.click('#bStat');
    const btn = page.locator('#statBody .srow button[data-th]').first(), th = await btn.getAttribute('data-th');
    await btn.click();
    ok(await page.locator('.app.train').count() === 1 && !(await page.locator('#stat').isVisible()), `„Üben“ startet das Training zu „${th}“`);
    const n = +(/\/(\d+)/.exec(await page.locator('#state').textContent())[1]);
    ok(n === pz.filter(p => p.theme === th).length, `nur passende Aufgaben (${n})`);
    await page.close();
  }
  /* 3. Anhalten bleibt gespeichert; Engine-Partien stehen im eigenen Reiter */
  {
    const page = await open({ zlc_set: { cc: 'MeinName' }, zlc_prof: { games: [{ gid: 9, d: 1, res: 'sieg', color: 'w', elo: 600, acc: 80, n: 20, best: 5, c: { patzer: 1, fehler: 0, ungenau: 0, chance: 0 }, th: {}, undos: 0 }], puzzles: [], learned: 2 } });
    await page.click('#bStat');
    await page.locator('#batBox button', { hasText: 'Anhalten' }).click({ timeout: 20000 });
    await page.waitForTimeout(1500);
    const a = JSON.stringify(await get(page, 'zlc_stat'));
    await page.waitForTimeout(4000);
    ok(JSON.stringify(await get(page, 'zlc_stat')) === a && (await get(page, 'zlc_set')).batch === false, '„Anhalten“ stoppt die Analyse und wird gemerkt');
    await page.locator('#batBox button', { hasText: 'Fortsetzen' }).click();
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('zlc_stat') || '{"games":[]}')).games.length === 4, null, { timeout: 120000 });
    ok(true, '„Fortsetzen“ rechnet zu Ende');
    await page.locator('#segStat button', { hasText: 'Engine' }).click();
    ok(/1 S, 0 R, 0 N/.test(await page.locator('#prog').innerText()) && /2 gelernt/.test(await page.locator('#prog').innerText()), 'bisheriger Fortschritt steht unter „Gegen die Engine“');
    await page.click('#bStatClose'); await page.click('#bSet');
    ok(await page.locator('#bNew').isVisible() && await page.locator('#sheet #prog').count() === 0, 'Einstellungen: „Neue Partie“ oben, Fortschritt umgezogen');
    await page.close();
  }
  /* 4. Engine-Reiter: Abbruch sichtbar, Aufgaben nach Herkunft getrennt, Löschen lässt Importe stehen */
  {
    const eg = (gid, res, acc) => ({ gid, d: gid, res, color: 'w', elo: 600, acc, n: 20, best: 5, c: { patzer: 1, fehler: 0, ungenau: 0, chance: 0 }, th: { drohung_uebersehen: 2 }, undos: 0 });
    const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 ';
    const pz = (id, imp) => ({ id, gid: imp ? 'x' : 1, color: 'w', ...(imp ? { imp: 1, gd: id } : {}), fen: FEN.replace('- 2 ', `- ${id} `) + '4', no: '4.', best: 'h5f7', bestSan: 'Dxf7#', bestV: 99900, line: '', lineSan: '', played: imp ? 'Importzug' : 'Enginezug', reply: '', replySan: '', theme: 'matt_verpasst', box: imp ? 4 : 0, due: 1 });
    const prof = { games: [eg(1, 'sieg', 80), eg(2, 'abbruch', 85), eg(3, 'sieg', 91)], puzzles: [pz(1, 1), pz(2, 1), pz(3, 0)], learned: 5, learnedImp: 2 };
    const page = await open({ zlc_prof: prof });
    const tab = async () => { await page.click('#bStat'); await page.locator('#segStat button', { hasText: 'Engine' }).click() };
    await tab();
    const t = (await page.locator('#prog').innerText()).replace(/\s+/g, ' ');
    ok(/3 Partien · 2 S, 0 R, 0 N, 1 abgebrochen/.test(t), 'abgebrochene Partie wird ausgewiesen');
    ok(/1 Aufgabe fällig · 3 gelernt/.test(t) && /\(1 fällig\)/.test(await page.locator('#bTrain2').innerText()), 'Aufgaben und Lernstand zählen nur Engine-Partien');
    ok(/2 Aufgaben aus importierten/.test(await page.locator('#engImp').innerText()), 'fällige importierte Aufgaben stehen als Hinweis darunter');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'kein seitliches Scrollen bei 390 px');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await page.click('#bTrain2');
    const chat = page.locator('.msg.coach', { hasText: 'Aufgabe 1 von' });
    ok(/Aufgabe 1 von 1/.test(await chat.innerText()) && /Enginezug/.test(await chat.innerText()), 'Training von hier enthält nur die Engine-Aufgabe');
    await page.click('#bTrain');
    // Zielscheibe: alle drei; Importaufgabe in Fach 4 auf Anhieb gelöst -> als importiert gelernt
    await page.click('#bTrain');
    ok(/Aufgabe 1 von 3/.test(await page.locator('.msg.coach', { hasText: 'Aufgabe 1 von' }).last().innerText()), 'Zielscheibe mischt weiter beide');
    for (let i = 0; i < 2; i++) {
      await page.locator('[data-sq=h5]').click(); await page.locator('[data-sq=f7]').click();
      await page.locator('button', { hasText: 'Nächste Aufgabe' }).last().click({ timeout: 20000 });
    }
    await page.click('#bTrain');
    let p = await get(page, 'zlc_prof');
    ok(p.learned === 6 && p.learnedImp === 3 && p.puzzles.length === 2, 'gelernte Importaufgabe wird getrennt gezählt');
    await tab();
    await page.click('#bReset');
    ok((await get(page, 'zlc_prof')).games.length === 3, 'erster Tipp löscht noch nichts');
    await page.click('#bReset');
    p = await get(page, 'zlc_prof');
    ok(p.games.length === 0 && p.puzzles.length === 1 && p.puzzles[0].imp === 1 && p.learned === 3, 'Löschen entfernt nur Engine-Daten, Importe und ihr Lernstand bleiben');
    await page.reload(); await tab();
    ok(/Noch keine Partie gegen die Engine/.test(await page.locator('#prog').innerText()) && await page.locator('#bTrain2').isDisabled() && /ist 1 Aufgabe aus/.test(await page.locator('#engImp').innerText()), 'nach Neuladen leer, Hinweis auf Importe bleibt');
    await page.close();
  }
} finally { await browser.close() }
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
