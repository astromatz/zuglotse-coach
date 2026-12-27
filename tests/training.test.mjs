/* Browser-Test für das Fehler-Training: Züge im Text antippen, Variante auf dem Brett, zurück zur Aufgabe.
   Start im Repo-Ordner:  python3 -m http.server 8765   und dann:  node tests/training.test.mjs
   Mit SHOTS=<Ordner> werden Bildschirmfotos abgelegt. */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const URL = 'http://localhost:8765/index.html', SHOTS = process.env.SHOTS;
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FEHLER ') + msg); if (!c) fails++ };
// Aufgabe 1: Stellung vom iPad (26.12.2026), Lösung De4+. Aufgabe 2: Weiß, zweimal Dxd8 bzw. Schlagen auf demselben Feld in der Folge
const PZ = [
  { id: 1, gid: 'a', imp: 1, gd: 2, color: 'b', fen: '6k1/1q4pp/p3p3/1p5R/3P4/6Q1/2R1Kp2/8 b - - 0 33', no: '33…', best: 'b7e4', bestSan: 'De4+', bestV: -500, line: '', lineSan: 'De4+ Kxf2 Dxc2+ Ke1 Dc1+ Ke2', played: 'f1=D+', reply: '', replySan: 'Kxf1 Df7+ Df2', theme: 'figur_eingestellt', box: 0, due: 1 },
  { id: 2, gid: 'b', imp: 1, gd: 1, color: 'w', fen: '3rk3/3q4/8/8/8/8/3Q4/3RK3 w - - 0 20', no: '20.', best: 'd2d7', bestSan: 'Dxd7+', bestV: 0, line: '', lineSan: 'Dxd7+ Txd7 Txd7 Kxd7', played: 'Ke2', reply: '', replySan: 'Dxd2+ Txd2 Txd2+ Kxd2', theme: 'figur_eingestellt', box: 0, due: 1 },
];
const browser = await chromium.launch();
async function open(vp, ai) {
  const page = await browser.newPage(vp), errs = [], prompts = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) });
  await page.route('https://generativelanguage.googleapis.com/**', async r => { prompts.push(r.request().postData() || ''); await r.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: [].concat(ai)[prompts.length - 1] ?? [].concat(ai).at(-1) }] } }] })}\n\n` }) });
  await page.addInitScript(({ PZ, ai }) => {
    if (sessionStorage.getItem('init')) return; sessionStorage.setItem('init', '1'); localStorage.clear();
    localStorage.setItem('zlc_game', JSON.stringify({ color: 'w', moves: ['e2e4', 'e7e5'], recs: {}, chat: [], paused: null, log: [], tries: {}, undos: 0, gid: 1 }));
    localStorage.setItem('zlc_prof', JSON.stringify({ games: [], puzzles: PZ, learned: 0 }));
    if (ai) { localStorage.setItem('zuglotse_ai_v1', JSON.stringify({ provider: 'gemini', apiKey: 'test', model: '' })); localStorage.setItem('zlc_ai', JSON.stringify({ provider: 'gemini', model: 'gemini-flash-latest', fallback: 'gemini-flash-latest', choices: ['gemini-flash-latest'] })) }
  }, { PZ, ai });
  await page.goto(URL); await page.click('#bTrain');
  return { page, errs, prompts };
}
const board = page => page.evaluate(() => [...document.querySelectorAll('#board .sq')].map(d => d.dataset.sq + (d.querySelector('.pc') ? d.querySelector('.pc').className.at(-1) + d.querySelector('.pc').textContent : '')).filter(x => x.length > 2).sort().join(' '));
const at = async (page, sq) => (await page.locator(`#board [data-sq="${sq}"] .pc`).count()) ? page.locator(`#board [data-sq="${sq}"] .pc`).evaluate(e => e.className.at(-1) + e.textContent) : '';
const arrow = page => page.locator('#board svg.arrows g').evaluateAll(e => e.map(x => x.getAttribute('fill')).join());
const text = (page, sel) => page.locator(sel).textContent();
const last = page => page.locator('.msg.coach').last();
const move = async (page, a, b) => { const n = await page.locator('.msg.coach').count(); await page.click(`#board [data-sq="${a}"]`); await page.click(`#board [data-sq="${b}"]`); await page.waitForFunction(n => document.querySelectorAll('.msg.coach').length > n, n, { timeout: 30000 }) };
const GREEN = '#1f9d5c', ORANGE = '#d9731a';

async function flow(name, vp) {
  const { page, errs } = await open(vp), shot = async n => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${n}.png` }) };
  const start = await board(page);
  /* vor der Lösung: Partiezug antippbar, zurück per Brett; das Antippen zählt nicht als Versuch */
  await last(page).locator('.mv', { hasText: 'f1=D+' }).click();
  ok(await arrow(page) === ORANGE && await board(page) === start && /Variante/.test(await text(page, '#state')), `${name}: Partiezug zeigt orangen Pfeil auf der Aufgabenstellung`);
  await page.click('#board [data-sq="b7"]');
  ok(await arrow(page) === '' && /Aufgabe 1\/2/.test(await text(page, '#state')) && await page.locator('#board .sel').count() === 0, `${name}: Tipp aufs Brett führt zurück zur Aufgabe`);
  await move(page, 'b7', 'h1');
  ok(/Dh1 reicht nicht/.test(await last(page).textContent()), `${name}: ${await last(page).textContent()}`);
  await last(page).locator('.mv').last().click();
  ok(await at(page, 'h1') === 'b♛' && await arrow(page) === ORANGE, `${name}: Antwort des Gegners steht als Pfeil auf der Stellung nach Dh1`);
  await shot('versuch');
  await page.click('#bUndo');
  ok(await board(page) === start && await page.locator('#bUndo').isDisabled(), `${name}: ↶ führt zurück zur Aufgabe`);
  /* lösen, dann die ganze Folge durchtippen */
  await move(page, 'b7', 'e4');
  const solved = await board(page), t = await last(page).locator('.mv').allTextContents();
  ok(/Richtig: De4\+/.test(await last(page).textContent()) && t.join(' ') === 'De4+! De4+ Kxf2 Dxc2+ Ke1 Dc1+ Ke2', `${name}: alle Züge der Folge sind Links: ${t.join(' ')}`);
  const want = [['b7', 'b♛'], ['e4', 'b♛'], ['f2', 'w♚'], ['c2', 'b♛'], ['e1', 'w♚'], ['c1', 'b♛']];
  for (let i = 0; i < want.length; i++) {
    await last(page).locator('.mv').nth(i + 1).click();
    ok(await at(page, want[i][0]) === want[i][1] && await arrow(page) === GREEN && (await text(page, '#state')).endsWith(t[i + 1]), `${name}: ${t[i + 1]} → ${await text(page, '#state')}`);
    if (i === 2) await shot('variante');
  }
  await page.click('#board [data-sq="a1"]');
  ok(await board(page) === solved, `${name}: danach steht wieder die gelöste Stellung`);
  /* nächste Aufgabe aus einer Variante heraus; Folge mit mehrfachem Schlagen auf demselben Feld */
  await last(page).locator('.mv').last().click();
  await page.locator('.acts button', { hasText: 'Nächste Aufgabe' }).click();
  ok(/Aufgabe 2\/2/.test(await text(page, '#state')) && await at(page, 'd2') === 'w♛', `${name}: nächste Aufgabe startet aus der Variante heraus sauber`);
  const start2 = await board(page);
  await page.locator('.msg.coach .mv', { hasText: 'Dc1+' }).click();
  ok(/zu Aufgabe 1/.test(await text(page, '#state')) && await page.locator('#board .sq').first().getAttribute('data-sq') === 'h1', `${name}: Zug aus Aufgabe 1 zeigt deren Stellung, Brett aus Sicht von Schwarz`);
  await page.click('#bUndo');
  ok(await board(page) === start2 && await page.locator('#board .sq').first().getAttribute('data-sq') === 'a8', `${name}: zurück zu Aufgabe 2, Brett aus Sicht von Weiß`);
  await last(page).locator('.mv', { hasText: 'Ke2' }).click();
  await page.locator('#chips button', { hasText: 'Lösung zeigen' }).click();
  ok(await board(page) === start2 && await arrow(page) === GREEN && /Die Lösung ist/.test(await last(page).textContent()), `${name}: „Lösung zeigen“ aus der Variante zeigt den Pfeil auf der Aufgabe`);
  const u = await last(page).locator('.mv').evaluateAll(e => e.map(x => x.dataset.uci.split(',').length));
  ok(u.join() === '1,1,2,3,4', `${name}: Dxd7+ Txd7 Txd7 Kxd7 wird richtig gezählt (${u})`);
  await page.locator('.acts button', { hasText: 'Training abschließen' }).click();
  ok(!(await page.locator('.app.train').count()) && await at(page, 'e4') === 'w♟' && await page.locator('.msg .mv').count() === 0, `${name}: nach dem Training steht die laufende Partie wieder da`);
  ok(await page.evaluate(() => document.getElementById('bUndo').getAttribute('aria-label')) === 'Zug zurücknehmen', `${name}: ↶ nimmt in der Partie wieder Züge zurück`);
  ok(!errs.length, `${name}: keine Fehler in der Konsole ${errs.join(' | ')}`);
  await page.close();
}
/* KI-Text vor der Lösung: Die Lösung wird nicht verlinkt, sonst stünde sie beim Antippen in der Kopfzeile */
async function spoiler() {
  const { page, errs, prompts } = await open({ viewport: { width: 1000, height: 700 } }, 'Nach **f1=D+** nimmt **Kxf1**. Denk an Dxc2+ und das Feld e4.');
  await page.locator('#chips button', { hasText: 'Was war schlecht?' }).click();
  await page.waitForFunction(() => /Denk an Dxc2/.test([...document.querySelectorAll('.msg.coach')].at(-1).textContent), null, { timeout: 30000 });
  const l = () => last(page).locator('.mv').allTextContents();
  ok((await l()).join(' ') === 'f1=D+ Kxf1' && prompts.length === 1, `KI-Text: nur Partiezug und Antwort verlinkt, die Lösung nicht (${await l()})`);
  await page.locator('#chips button', { hasText: 'Lösung zeigen' }).click();
  const ki = page.locator('.msg.coach', { hasText: 'Denk an' }).locator('.mv');
  ok((await ki.allTextContents()).join(' ') === 'f1=D+ Kxf1 Dxc2+', 'nach der Lösung ist auch Dxc2+ verlinkt, das Feld e4 bleibt Text');
  ok(!errs.length, 'KI-Text: keine Fehler in der Konsole ' + errs.join(' | '));
  await page.close();
}
/* Brettprüfung: Auch im Training erscheint keine KI-Antwort mit einer falschen Figur */
async function pruefung() {
  const { page, errs, prompts } = await open({ viewport: { width: 390, height: 760 } }, ['Dein Springer auf b7 greift nichts an.', 'Deine Dame auf b7 kann Schach geben.']);
  await page.locator('#chips button', { hasText: 'Was war schlecht?' }).click();
  await page.waitForFunction(() => /Deine Dame auf b7/.test([...document.querySelectorAll('.msg.coach')].at(-1).textContent), null, { timeout: 30000 });
  const t = await last(page).textContent();
  ok(/Deine Dame auf b7/.test(t) && !/Springer auf b7/.test(t) && prompts.length === 2 && /auf b7 steht eine schwarze Dame/.test(prompts[1]), 'Brettprüfung: falsche Figur wird im Training korrigiert, die KI erfährt den Grund');
  ok(!errs.length, 'Brettprüfung: keine Fehler in der Konsole ' + errs.join(' | '));
  await page.close();
}
try {
  await Promise.all([flow('ipad', { viewport: { width: 1000, height: 698 }, deviceScaleFactor: 2 }), flow('handy', { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), spoiler(), pruefung()]);
} catch (e) { console.log('FEHLER Abbruch: ' + e.message); fails++ }
await browser.close();
console.log(fails ? `${fails} Fehler` : 'Alle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
