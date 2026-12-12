/* Browser-Test für den Coach-Ablauf (Engine zuerst, KI danach; ein Versuch, 45-s-Grenze).
   Start im Repo-Ordner:  python3 -m http.server 8765   und dann:  node tests/coach.test.mjs
   Gemini wird simuliert, es geht keine Anfrage an Google. */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const URL = 'http://localhost:8765/index.html';
// 1.e4 e5 2.Sf3 Sc6 3.Lc4 Sf6 4.Sg5 d5 5.exd5 Sxd5 – Weiß (der Schüler) am Zug, mehrere Schlagzüge möglich
const MOVES = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'f6d5'];
const sse = t => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\n\n`;
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FEHLER ') + msg); if (!c) fails++ };

async function setup(browser, { key, gemini }) {
  const page = await browser.newPage();
  await page.route('https://fonts.googleapis.com/**', r => r.abort());
  const prompts = [], urls = [];
  await page.route('https://generativelanguage.googleapis.com/**', async r => {
    prompts.push(r.request().postData() || ''); urls.push(r.request().url());
    await gemini(r, prompts.length);
  });
  await page.addInitScript(({ key, MOVES }) => {
    if (sessionStorage.getItem('init')) return;
    sessionStorage.setItem('init', '1');
    localStorage.clear();
    localStorage.setItem('zlc_game', JSON.stringify({ color: 'w', moves: MOVES, recs: {}, chat: [{ who: 'sys', text: 'Test', id: 1 }], paused: null, log: [], tries: {}, undos: 0, gid: 1 }));
    localStorage.setItem('zlc_busy', JSON.stringify({ model: 'gemini-flash-latest', until: Date.now() + 1e6 }));
    if (key) {
      localStorage.setItem('zuglotse_ai_v1', JSON.stringify({ provider: 'gemini', apiKey: 'test', model: '' }));
      localStorage.setItem('zlc_ai', JSON.stringify({ provider: 'gemini', model: 'gemini-flash-latest', fallback: 'gemini-3.8-flash', choices: ['gemini-flash-latest', 'gemini-3.8-flash'] }));
    }
  }, { key, MOVES });
  await page.goto(URL);
  // warten, bis die Engine die Stellung kennt (Bewertung in der Kopfzeile)
  await page.waitForFunction(() => /·/.test(document.getElementById('state').textContent), null, { timeout: 60000 });
  return { page, prompts, urls };
}
const chip = (page, label) => page.locator('#chips button', { hasText: label }).click();
const lastCoach = page => page.locator('.msg.coach').last();

const browser = await chromium.launch();
try {
  /* 1. Ohne Schlüssel: alle Engine-Knöpfe antworten sofort */
  {
    const { page } = await setup(browser, { key: false, gemini: r => r.abort() });
    for (const [label, re] of [['Bester Zug?', /Bester Zug ist/], ['Was droht?', /droht/], ['Tipp', /Denk|schlagen|Schach|Pass auf|Matt|König/], ['Tauschen?', /Schlagzüge laut Engine/]]) {
      const t0 = Date.now();
      await chip(page, label);
      await page.waitForFunction(re2 => { const m = [...document.querySelectorAll('.msg.coach')].at(-1); return m && new RegExp(re2).test(m.textContent) && !m.querySelector('.typing') }, re.source, { timeout: 15000 });
      ok(true, `ohne Schlüssel „${label}“: ${(await lastCoach(page).textContent()).slice(0, 140)} (${Date.now() - t0} ms)`);
    }
    ok(await page.locator('svg.arrows').count() === 1, 'Bester Zug zeichnet den Pfeil');
    ok(await page.evaluate(() => localStorage.getItem('zlc_busy')) === null, 'alter Ausweich-Speicher zlc_busy wird entfernt');
    await page.close();
  }

  /* 2. Mit Schlüssel, langsame KI: Engine-Antwort sofort, Sekunden im Status, KI-Erklärung danach;
        ein zweiter Knopf wartet mit seiner Engine-Antwort nicht auf die erste KI-Antwort */
  {
    const { page, prompts, urls } = await setup(browser, {
      key: true,
      gemini: async (r, n) => { await new Promise(res => setTimeout(res, n === 1 ? 6000 : 300)); await r.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: sse(`Erklärung ${n}`) }) }
    });
    await chip(page, 'Bester Zug?');
    await page.waitForFunction(() => { const m = [...document.querySelectorAll('.msg.coach')].at(-1); return m && /Bester Zug ist/.test(m.textContent) }, null, { timeout: 15000 });
    ok(await lastCoach(page).locator('.typing').count() === 1, 'Engine-Antwort steht, KI-Erklärung läuft noch');
    await page.waitForTimeout(3500);
    const st = await lastCoach(page).locator('.st').textContent();
    ok(/\d+ s$/.test(st), `Status zeigt die Wartezeit: „${st}“`);
    const t0 = Date.now();
    await chip(page, 'Was droht?');
    await page.waitForFunction(() => /droht/.test([...document.querySelectorAll('.msg.coach')].at(-1).querySelector('.eng')?.textContent || ''), null, { timeout: 15000 });
    ok(Date.now() - t0 < 4000, `zweiter Knopf: Engine-Antwort nach ${Date.now() - t0} ms, obwohl die erste KI-Antwort noch läuft`);
    await page.waitForFunction(() => [...document.querySelectorAll('.msg.coach')].filter(m => /Erklärung/.test(m.textContent)).length === 2, null, { timeout: 20000 });
    ok(true, 'beide KI-Erklärungen sind angekommen, unter der jeweiligen Engine-Antwort');
    ok(prompts.length === 2, `genau ${prompts.length} Anfragen an Gemini (kein Ersatzmodell, keine Wiederholung)`);
    ok(prompts.every(p => p.includes('Der Schüler sieht direkt über deiner Antwort schon diese Antwort der Engine')), 'KI bekommt die Engine-Antwort und soll sie nicht wiederholen');
    const bodies = prompts.map(p => JSON.parse(p));
    ok(bodies.every(b => !b.tools && !b.toolConfig), 'keine Werkzeuge in der Anfrage (ein Aufruf, KI formuliert nur)');
    ok(bodies.every(b => b.generationConfig.thinkingConfig && b.generationConfig.thinkingConfig.thinkingLevel === 'minimal'), 'Denkstufe minimal');
    ok(urls.every(u => u.includes('/models/gemini-flash-lite-latest:')), 'alter Standard gemini-flash-latest wird auf Flash-Lite umgestellt');
    ok(prompts.every(p => !/Stellung \(FEN\)|analyse_moves/.test(p) && /schlägt|zieht nach/.test(p)), 'Prompt ohne FEN und Werkzeug-Hinweise, Folgen als Sätze');
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_ai')).v === 2), 'Umstellung ist gespeichert (zlc_ai.v = 2)');
    await page.close();
  }

  /* 3. Überlastung (503): ein Versuch, Engine-Antwort bleibt, kurze Meldung darunter */
  {
    const { page, prompts } = await setup(browser, {
      key: true,
      gemini: r => r.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: { message: 'high demand' } }) })
    });
    await chip(page, 'Tauschen?');
    await page.waitForFunction(() => { const m = [...document.querySelectorAll('.msg.coach')].at(-1); return m && !m.querySelector('.typing') && /Keine Erklärung/.test(m.textContent) }, null, { timeout: 15000 });
    const txt = await lastCoach(page).textContent();
    ok(/Schlagzüge laut Engine/.test(txt) && /überlastet/.test(txt), `503: ${txt.slice(0, 200)}`);
    ok(prompts.length === 1, `nur ${prompts.length} Anfrage bei 503 (früher 3 + Ersatzmodell)`);
    // freie Frage bei 503: Engine-Ersatz wie bisher nicht nötig, Fehlermeldung kommt
    await page.fill('#q', 'Was hältst du von Sxf7?');
    await page.press('#q', 'Enter');
    await page.waitForFunction(() => { const m = [...document.querySelectorAll('.msg.coach')].at(-1); return m && !m.querySelector('.typing') && /überlastet/.test(m.textContent) }, null, { timeout: 30000 });
    ok(true, 'freie Frage bei 503: Meldung erscheint');
    await page.close();
  }

  /* 4. 45-s-Grenze: Antwort kommt nie -> nach 45 s verständliche Meldung (mit vorgespulter Uhr, nur llm.js) */
  {
    const page = await browser.newPage();
    await page.route('https://generativelanguage.googleapis.com/**', () => {});   // hängt für immer
    await page.route('http://localhost:8765/leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><meta charset="utf-8"><title>leer</title>' }));
    await page.goto('http://localhost:8765/leer.html');
    await page.clock.install();
    await page.evaluate(() => {
      localStorage.setItem('zuglotse_ai_v1', JSON.stringify({ provider: 'gemini', apiKey: 'test' }));
      localStorage.setItem('zlc_ai', JSON.stringify({ provider: 'gemini', model: 'gemini-flash-latest', choices: [] }));
    });
    await page.addScriptTag({ url: '/llm.js?v=test' });
    await page.evaluate(() => { window.res = null; window.ZLLM.makeSample()('Hallo', {}).then(r => window.res = 'ok:' + r.text, e => window.res = e.code + ': ' + e.message) });
    await page.clock.runFor(44000);
    ok(await page.evaluate(() => window.res) === null, 'nach 44 s läuft die Anfrage noch');
    await page.clock.runFor(2000);
    await page.waitForFunction(() => window.res, null, { timeout: 5000 });
    const r = await page.evaluate(() => window.res);
    ok(/^timeout: .*45 s/.test(r), `nach 45 s: ${r}`);
    await page.close();
  }
} finally { await browser.close() }
console.log(fails ? `\n${fails} Fehler` : '\nAlle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
