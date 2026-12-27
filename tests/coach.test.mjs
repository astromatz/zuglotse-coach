/* Browser-Test für den Coach-Ablauf (Engine zuerst, KI danach; ein Versuch, 45-s-Grenze).
   Start im Repo-Ordner:  python3 -m http.server 8765   und dann:  node tests/coach.test.mjs
   Gemini, OpenAI und Claude werden simuliert, es geht keine Anfrage an die Anbieter. */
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

/* Stellung vom iPad (27.12.2026): Der Coach schrieb „Sein Springer auf d5“, dort steht ein Bauer. Der Schüler hat Weiß und ist am Zug. */
const IPAD = 'e2e4 c7c6 d2d4 d7d5 e4d5 c6d5 b1c3 e7e6 f1b5 b8d7 b5a4 a7a6 a4b3 b7b5 c1e3 d7f6 g1f3 d8c7 e1g1 a8b8 f3e5 b8b7 d1f3 f8d6 f1e1 g8e7'.split(' ');
const KI = {
  gemini: sse,
  anthropic: t => [{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } }, { type: 'message_stop' }].map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
  openai: t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\ndata: [DONE]\n\n`
};
/* Laufende Partie mit simulierter KI. Die Antworten kommen der Reihe nach (503 = überlastet), window.seen sammelt alles, was je im Chat stand. */
async function partie(browser, { ki = 'gemini', antworten = [], moves = IPAD, vp, haengt } = {}) {
  const page = await browser.newPage(vp), prompts = [], errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(/^https:\/\/(generativelanguage\.googleapis|api\.anthropic|api\.openai)\.com\//, async r => {
    prompts.push(r.request().postData() || '');
    const a = antworten[Math.min(prompts.length, antworten.length) - 1], headers = { 'access-control-allow-origin': '*' };
    await r.fulfill(a === 503 ? { status: 503, headers, contentType: 'application/json', body: '{"error":{"message":"high demand"}}' } : { status: 200, headers, contentType: 'text/event-stream', body: KI[ki](a) });
  });
  await page.addInitScript(({ ki, moves, key, haengt }) => {
    window.seen = ''; new MutationObserver(() => { const m = document.getElementById('msgs'); if (m) window.seen += '\n' + m.textContent }).observe(document, { childList: true, subtree: true, characterData: true });
    if (haengt) { const f = window.fetch; window.fetch = (u, o = {}) => /googleapis/.test(String(u)) ? Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(haengt)); o.signal && o.signal.addEventListener('abort', () => c.error(new DOMException('Stopp', 'AbortError'))) } }))) : f(u, o) }
    if (sessionStorage.getItem('init')) return;
    sessionStorage.setItem('init', '1'); localStorage.clear();
    localStorage.setItem('zlc_game', JSON.stringify({ color: 'w', moves, recs: {}, chat: [], paused: null, log: [], tries: {}, undos: 0, gid: 1 }));
    localStorage.setItem('zlc_set', JSON.stringify({ batch: false, times: true }));
    if (key) localStorage.setItem('zuglotse_ai_v1', JSON.stringify({ provider: ki, apiKey: 'test', model: '' }));
  }, { ki, moves, key: !!antworten.length || !!haengt, haengt });
  await page.goto(URL);
  await page.waitForFunction(() => /·/.test(document.getElementById('state').textContent), null, { timeout: 60000 });
  return { page, prompts, errs };
}
const fertig = page => page.waitForFunction(() => { const m = [...document.querySelectorAll('.msg.coach')].at(-1); return m && !m.querySelector('.typing') }, null, { timeout: 30000 });
const kiText = page => lastCoach(page).locator('.txt').innerText();
const frage = async (page, q) => { await page.fill('#q', q); await page.press('#q', 'Enter') };
const brett = page => page.evaluate(() => [...document.querySelectorAll('#board .sq')].map(d => { const p = d.querySelector('.pc'); return p ? d.dataset.sq + p.className.at(-1) + p.textContent : '' }).filter(Boolean).sort().join(' '));
const pfeil = page => page.locator('#board svg.arrows g').evaluateAll(e => e.map(x => x.getAttribute('fill')).join());
const kopfzeile = page => page.locator('#state').innerText();
const partieStand = page => page.evaluate(() => JSON.parse(localStorage.getItem('zlc_game')));
const GRUEN = '#1f9d5c', ORANGE = '#d9731a';

/* Sätze zur Stellung vom iPad: so darf der Coach schreiben … */
const WAHR = [
  'Auf d5 steht kein Springer, dort ist ein Bauer (Schwarz).', 'Die Figuren, die d5 angreifen, sind Springer c3, Dame f3 und Läufer b3.', 'Dein Springer auf e5 wird vom Läufer auf d6 angegriffen.',
  'Der schwarze Bauer auf d5 wird von deinem Läufer auf b3 angegriffen, ist aber durch den Bauern e6 gedeckt.', 'Sein Läufer auf d6 greift deinen Springer auf e5 an, aber der Bauer auf d4 deckt ihn.',
  'Deine Dame auf f3 zielt auf f7 und schaut zusätzlich auf d5.', 'Dein schwarzfeldriger Läufer steht auf e3.', 'Dein Turm auf e1 steht auf der halboffenen e-Linie.', 'Dein Gegner hat gerade seinen Springer nach e7 gezogen.',
  'Der Bauer d5 ist von drei weißen Figuren angegriffen.', 'Deine Springer auf c3 und e5 stehen aktiv.', 'Seine Figuren auf f6 und e7 schützen den Bauern d5.', 'Du hast schon rochiert, dein Gegner noch nicht.',
  'Material ist ausgeglichen.', 'Nach Lg5 Sf5 kannst du mit Lxf6 den Springer schlagen.', 'Dein Läufer kann von e3 nach g5 ziehen.', 'Achte darauf, dass dein Springer auf e5 nicht verloren geht.',
  'Dein Springer auf e5 ist im Visier des Läufers d6.', 'Sein Läufer d6 greift deinen Springer e5 an, und dieser ist gedeckt.', 'Dein Gegner hat mit cxd5 deinen Bauern geschlagen und greift nun deinen Springer e5 an.', 'Er greift deinen Springer an.'
];
/* … und das darf nie erscheinen: falsche Figur, falsches Feld, falscher Besitzer, falscher Zug, falsche Wirkung */
const FALSCHE = [
  'Sein Springer auf d5 wird von deinen Figuren schon unter Druck gesetzt.', 'Dein Springer auf d5 steht gut.', 'Auf d5 steht ein schwarzer Springer.', 'Dein Läufer auf d3 zielt auf h7.', 'Dein Läufer auf d6 greift an.',
  'Der weiße Springer auf f6 ist aktiv.', 'Dein schwarzer Springer steht gut.', 'Dein Damenspringer auf d5 steht gut.', 'Deine Springer stehen auf c3 und d5.', 'Dein Turm auf der d-Linie ist stark.',
  'Mit Sxd5 schlägst du den Läufer.', 'Mit Dxb7 gewinnst du einen Turm.', 'Spiele 13. Lg5 und greif an.', 'Mit Nxd5 gewinnst du einen Bauern.', 'Dein Springer auf e5 ist ungedeckt.', 'Dein Springer auf e5 hängt.',
  'Dein Läufer auf b3 greift den Springer auf f6 an.', 'Dein Springer auf c3 deckt den Springer auf e5.', 'Der Springer auf f6 ist an den König gefesselt.', 'Mit Lg5 fesselst du den Springer auf f6.', 'Schwarz steht im Schach.',
  'Dein Gegner kann matt setzen.', 'Dein weißfeldriger Läufer auf e3 ist stark.', 'Dein Turm auf e1 steht auf der offenen e-Linie.', 'Nutze deinen Freibauern.', 'Du hast einen Bauern mehr.', 'Du liegst materiell vorne.', 'Dein Gegner hat bereits rochiert.',
  'Deine Dame auf f3 ist im Visier seines Läufers d6.', 'Sein Läufer d6 greift deinen Springer e5 an, und dieser ist ungedeckt.', 'Mit deinem Zug Lg5 hast du Druck gemacht.', 'Dein Läufer b3 hat den Springer auf d5 geschlagen.'
];

const browser = await chromium.launch();
try {
  /* 0. Datenschutz: Beim Öffnen geht keine Anfrage an fremde Server, die Schrift kommt aus dem Repo */
  {
    const page = await browser.newPage(), fremd = [];
    page.on('request', r => { if (/^(https?|wss?):/.test(r.url()) && !r.url().startsWith('http://localhost:8765/')) fremd.push(r.url()) });
    await page.goto(URL); await page.waitForTimeout(4500); // die Automatik startet nach 3 s
    ok(!fremd.length, 'frische App: keine Anfrage an fremde Server ' + fremd.join(' '));
    ok(await page.evaluate(() => [...document.fonts].some(f => f.family.replace(/["']/g, '') === 'Inter' && f.status === 'loaded')), 'Schrift Inter aus dem Repo geladen');
    // Ohne eigenes apple-touch-icon zeigt iOS das Symbol einer anderen App unter astromatz.github.io
    const symbole = await page.evaluate(() => Promise.all([...document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]')].map(l => new Promise(res => { const i = new Image(), a = l.getAttribute('href'); i.onload = () => res({ rel: l.rel, ok: !a.startsWith('/'), w: i.naturalWidth }); i.onerror = () => res({ rel: l.rel, ok: false }); i.src = l.href }))));
    ok(symbole.length === 3 && symbole.every(x => x.ok) && symbole.some(x => x.rel === 'apple-touch-icon' && x.w === 180), 'eigene App-Symbole laden, Pfade relativ');
    await page.close();
  }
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
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('zlc_ai')).v === 3), 'Umstellung ist gespeichert (zlc_ai.v = 3)');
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
  /* 5. Claude und OpenAI (nur llm.js): Schlüssel je Anbieter, Zuglotse-Speicher bleibt unberührt, Denkstufen-Ketten */
  {
    const page = await browser.newPage();
    const an = [], oa = [];
    const anSse = t => [{ type: 'message_start', message: { usage: { input_tokens: 10 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } }, { type: 'message_stop' }]
      .map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
    await page.route('https://api.anthropic.com/**', async r => {
      const u = r.request().url();
      if (u.includes('/v1/models')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'claude-sonnet-5-5' }, { id: 'claude-haiku-5-5' }, { id: 'claude-opus-5-5' }] }) });
      const body = JSON.parse(r.request().postData()); an.push({ body, h: r.request().headers() });
      if (body.model === 'claude-sonnet-5-5' && body.thinking && body.thinking.type === 'disabled')
        return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'thinking.type: disabled is not supported for this model' } }) });
      r.fulfill({ contentType: 'text/event-stream', body: anSse('Hallo von Claude') });
    });
    await page.route('https://api.openai.com/**', async r => {
      const body = JSON.parse(r.request().postData()); oa.push(body);
      if (body.reasoning_effort === 'none') return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { message: "Unsupported value: 'reasoning_effort' does not support 'none' with this model." } }) });
      r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ choices: [{ delta: { content: 'Hallo von GPT' } }] })}\n\ndata: [DONE]\n\n` });
    });
    await page.route('http://localhost:8765/leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><meta charset="utf-8"><title>leer</title>' }));
    await page.goto('http://localhost:8765/leer.html');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('zuglotse_ai_v1', JSON.stringify({ provider: 'gemini', apiKey: 'gem-key', model: 'gemini-flash-latest' }));
      localStorage.setItem('zlc_ai', JSON.stringify({ provider: 'gemini', model: 'gemini-flash-lite-latest', choices: ['gemini-flash-lite-latest'], v: 2 }));
    });
    await page.addScriptTag({ url: '/llm.js?v=test5' });
    const r1 = await page.evaluate(async () => {
      const Z = window.ZLLM, before = Z.load();
      const v = await Z.verify('anthropic', 'sk-ant-test'); Z.save('anthropic', 'sk-ant-test', v.model, v.choices);
      const s = await Z.makeSample()('Hallo', {});
      return { before, v, s, now: Z.load(), shared: JSON.parse(localStorage.getItem('zuglotse_ai_v1')) };
    });
    ok(r1.before.provider === 'gemini' && r1.before.model === 'gemini-flash-lite-latest' && r1.before.apiKey === 'gem-key', 'Übernahme aus v2: Gemini-Schlüssel und -Modell bleiben');
    ok(r1.v.model === 'claude-haiku-5-5', `Claude-Standardmodell: ${r1.v.model}`);
    ok(r1.s.text === 'Hallo von Claude' && r1.s.model === 'claude-haiku-5-5', `Claude antwortet: ${r1.s.text}`);
    ok(r1.shared.provider === 'gemini' && r1.shared.apiKey === 'gem-key', 'Zuglotse-Speicher bleibt beim Gemini-Schlüssel (Claude-Schlüssel landet nicht dort)');
    const h = an[0].h, b = an[0].body;
    ok(h['x-api-key'] === 'sk-ant-test' && h['anthropic-dangerous-direct-browser-access'] === 'true' && /^\d{4}-\d\d-\d\d$/.test(h['anthropic-version'] || ''), 'Claude-Anfrage: Schlüssel, Browser-Freigabe, API-Version');
    ok(b.stream === true && b.thinking && b.thinking.type === 'disabled' && b.output_config.effort === 'low' && !('temperature' in b) && !b.tools, 'Claude: Streaming, Denken aus, Stufe low, keine Werkzeuge');
    ok(r1.s.stats.think === 'aus · low' && r1.s.stats.waitMs >= 0, `Claude-Zeitwerte: Denkstufe ${r1.s.stats.think}`);
    // Sonnet 5.5 lehnt „Denken aus“ ab -> nächste Stufe, gemerkt
    const r2 = await page.evaluate(async () => { window.ZLLM.setModel('claude-sonnet-5-5'); const s = await window.ZLLM.makeSample()('Hallo', {}); const s2 = await window.ZLLM.makeSample()('Hallo', {}); return [s.stats.think, s2.stats.think] });
    const sonnet = an.filter(x => x.body.model === 'claude-sonnet-5-5');
    ok(sonnet.length === 3 && !sonnet[1].body.thinking && sonnet[1].body.output_config.effort === 'low' && !sonnet[2].body.thinking, `Sonnet: 400 auf „aus“, dann nur Stufe low, beim nächsten Mal direkt (${r2.join(' / ')})`);
    // Umschalten ohne neue Eingabe, OpenAI dazu, Löschen
    const r3 = await page.evaluate(async () => {
      const Z = window.ZLLM; const sw = Z.use('gemini'); const g = Z.load();
      Z.save('openai', 'sk-oa', 'gpt-5.2-mini', ['gpt-5.2-mini']); const s = await Z.makeSample()('Hallo', {});
      const shared = JSON.parse(localStorage.getItem('zuglotse_ai_v1'));
      Z.save('openai', '', ''); const after = Z.load();
      return { sw, g, s, shared, after, claudeKey: Z.keyFor('anthropic'), sharedAfter: localStorage.getItem('zuglotse_ai_v1') };
    });
    ok(r3.sw && r3.g.provider === 'gemini' && r3.g.apiKey === 'gem-key', 'Umschalten auf Gemini ohne neuen Schlüssel');
    ok(r3.s.text === 'Hallo von GPT' && oa.length === 2 && oa[0].reasoning_effort === 'none' && oa[1].reasoning_effort === 'minimal', `OpenAI gpt-5.2-mini: none abgelehnt, dann minimal (${r3.s.stats.think})`);
    ok(r3.shared.provider === 'openai' && r3.shared.apiKey === 'sk-oa', 'OpenAI-Schlüssel geht wie bisher auch an Zuglotse');
    ok(r3.after.provider !== 'openai' && r3.after.apiKey && r3.claudeKey === 'sk-ant-test' && r3.sharedAfter === null, `OpenAI gelöscht: Coach nutzt ${r3.after.provider}, Claude-Schlüssel bleibt`);
    await page.close();
  }
  /* 6. Gemeinsamer Eintrag mit Zuglotse (zuglotse_ai_v1): Ein Claude-Schlüssel bleibt Claude-Schlüssel und geht nie an Google,
        ein unbekannter Anbieter wird nicht übernommen (bis 17.12.2026 las der Coach jeden Anbieter außer „openai“ als Gemini) */
  {
    const page = await browser.newPage(), google = [], an = [];
    const anSse = t => [{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }, { type: 'message_stop' }].map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
    await page.route('https://generativelanguage.googleapis.com/**', r => { google.push(r.request().headers()['x-goog-api-key'] || ''); r.abort() });
    await page.route('https://api.anthropic.com/**', r => { an.push(r.request().headers()['x-api-key']); r.fulfill({ contentType: 'text/event-stream', body: anSse('Hallo von Claude') }) });
    await page.route('http://localhost:8765/leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><meta charset="utf-8"><title>leer</title>' }));
    await page.goto('http://localhost:8765/leer.html');
    await page.addScriptTag({ url: '/llm.js?v=test6' });
    const r = await page.evaluate(async () => {
      const Z = window.ZLLM, out = {}, zl = v => { localStorage.clear(); localStorage.setItem('zuglotse_ai_v1', JSON.stringify(v)) };
      zl({ provider: 'anthropic', apiKey: 'sk-ant-zl', model: '' });
      out.a = Z.load(); out.aGem = Z.keyFor('gemini'); try { out.s = (await Z.makeSample()('Hallo', {})).text } catch (e) { out.s = 'Fehler: ' + e.message }
      Z.save('anthropic', 'sk-ant-neu', 'claude-haiku-5-5', []); out.neu = Z.keyFor('anthropic'); out.slotNeu = JSON.parse(localStorage.getItem('zuglotse_ai_v1'));
      Z.save('anthropic', '', ''); out.del = Z.keyFor('anthropic'); out.slotDel = localStorage.getItem('zuglotse_ai_v1');
      zl({ provider: 'gemini', apiKey: 'AIza-zl', model: '' }); Z.save('anthropic', 'sk-ant-coach', 'claude-haiku-5-5', []); out.slotGem = JSON.parse(localStorage.getItem('zuglotse_ai_v1'));
      zl({ provider: 'mistral', apiKey: 'fremd', model: '' }); out.m = Z.load(); out.mAll = Z.PROVIDERS.map(p => Z.keyFor(p)).join('');
      zl({ apiKey: 'AIza-alt' }); out.old = Z.load();
      return out;
    });
    ok(r.a.provider === 'anthropic' && r.a.apiKey === 'sk-ant-zl' && !r.aGem, 'Claude-Schlüssel aus Zuglotse wird Claude-Schlüssel, nicht Gemini-Schlüssel');
    ok(r.s === 'Hallo von Claude' && an[0] === 'sk-ant-zl' && !google.length, `Frage geht an Claude, keine Anfrage an Google (${google.length})`);
    ok(r.neu === 'sk-ant-neu' && r.slotNeu.provider === 'anthropic' && r.slotNeu.apiKey === 'sk-ant-neu', 'neuer Claude-Schlüssel gilt auch in Zuglotse, wenn dort schon Claude steht');
    ok(!r.del && r.slotDel === null, 'gelöschter Claude-Schlüssel kommt nicht aus Zuglotse zurück');
    ok(r.slotGem.provider === 'gemini' && r.slotGem.apiKey === 'AIza-zl', 'steht in Zuglotse Gemini, landet der Claude-Schlüssel nicht dort');
    ok(!r.m.apiKey && !r.mAll, 'unbekannter Anbieter aus Zuglotse wird nicht übernommen');
    ok(r.old.provider === 'gemini' && r.old.apiKey === 'AIza-alt', 'altes Zuglotse-Format ohne Anbieter gilt weiter als Gemini');
    await page.close();
  }
  /* 7. Brettprüfung: Keine KI-Antwort erscheint, bevor sie Satz für Satz mit dem Brett verglichen ist, egal von welchem Anbieter */
  const FALSCH = 'Sein Springer auf **d5** wird von deinen Figuren schon unter Druck gesetzt.', RICHTIG = 'Sein Bauer auf **d5** wird von deinem Springer c3, deiner Dame f3 und deinem Läufer b3 angegriffen.';
  await Promise.all(Object.keys(KI).map(async ki => {
    const { page, prompts, errs } = await partie(browser, { ki, antworten: [FALSCH, RICHTIG] });
    await chip(page, 'Was droht?'); await fertig(page);
    ok(prompts.length === 2 && /=== Korrektur ===/.test(prompts[1]) && /auf d5 steht ein schwarzer Bauer \(gehört dem Gegner\)/.test(prompts[1]), `${ki}: falsche Antwort geht mit der Begründung einmal zurück (${prompts.length} Anfragen)`);
    ok(await kiText(page) === RICHTIG.replace(/\*/g, '') && !(await page.evaluate(() => window.seen)).includes('Springer auf d5'), `${ki}: die falsche Antwort war nie zu sehen, die korrigierte steht da`);
    ok(/nach Brettprüfung korrigiert/.test(await lastCoach(page).locator('.tm').innerText()) && !errs.length, `${ki}: Zeitzeile nennt die Korrektur ${errs.join(' | ')}`);
    await page.close();
  }));
  await Promise.all([
    (async () => {
      const { page, prompts } = await partie(browser, { antworten: [FALSCH + ' Achte auf deinen Springer e5.', FALSCH + ' Dein Springer e5 wird vom Läufer d6 angegriffen.', FALSCH, FALSCH, RICHTIG] });
      await chip(page, 'Was droht?'); await fertig(page);
      ok(prompts.length === 2 && await kiText(page) === 'Dein Springer e5 wird vom Läufer d6 angegriffen.', `zweimal falsch: nur der richtige Satz bleibt (${await kiText(page)})`);
      ok(/nach Brettprüfung gekürzt/.test(await lastCoach(page).locator('.tm').innerText()), 'Zeitzeile nennt die Kürzung');
      await chip(page, 'Bester Zug?'); await fertig(page);
      ok(prompts.length === 4 && /passte nicht zum Brett/.test(await kiText(page)) && /Bester Zug ist/.test(await lastCoach(page).innerText()), 'nichts Richtiges übrig: Engine-Antwort bleibt, kurzer Hinweis statt falscher Erklärung');
      await frage(page, 'Was greife ich an?'); await fertig(page);
      ok(prompts.length === 5 && await kiText(page) === RICHTIG.replace(/\*/g, ''), 'richtige Antwort: keine zweite Anfrage');
      await page.close();
    })(),
    (async () => {
      const { page, prompts } = await partie(browser, { antworten: [FALSCH + ' Dein Springer e5 wird vom Läufer d6 angegriffen.', 503, FALSCH] });
      await frage(page, 'Was ist hier los?'); await fertig(page);
      ok(prompts.length === 2 && await kiText(page) === 'Dein Springer e5 wird vom Läufer d6 angegriffen.', 'Korrektur scheitert an 503: geprüfter Rest der ersten Antwort bleibt');
      await frage(page, 'Und sonst?'); await fertig(page);
      ok(/keine Antwort, die zum Brett passt/.test(await kiText(page)), 'freie Frage, nur Falsches: klare Meldung');
      await page.close();
    })(),
    (async () => {
      const { page } = await partie(browser, { haengt: sse('Dein Läufer b3 greift d5 an. ' + FALSCH + ' Und dann komm') });
      await frage(page, 'Was ist hier los?');
      await page.waitForFunction(() => /Coach formuliert/.test(document.getElementById('msgs').textContent), null, { timeout: 20000 }); await page.waitForTimeout(400);
      ok(!/greift d5 an/.test(await page.evaluate(() => window.seen)), 'während die KI schreibt, steht nur der Status da');
      await page.click('#bSend'); await fertig(page);
      ok(await kiText(page) === 'Dein Läufer b3 greift d5 an. …(abgebrochen)', `Stopp: nur fertige, geprüfte Sätze (${await kiText(page)})`);
      await page.close();
    })(),
    /* Prüfregeln einzeln: richtige Sätze zur selben Stellung müssen durchgehen, falsche auffallen */
    (async () => {
      const { page } = await partie(browser);
      const r = await page.evaluate(({ IPAD, wahr, falsch }) => {
        const t = new Chess(), sans = []; let vor = ''; for (const u of IPAD) { vor = t.fen(); sans.push(de2(t.move({ from: u.slice(0, 2), to: u.slice(2, 4) }).san)) }
        function de2(x) { return x.replace(/[NBRQ]/g, c => ({ N: 'S', B: 'L', R: 'T', Q: 'D' })[c]).replace(/O-O/g, '0-0') }
        const C = { me: 'w', base: [t.fen()], lines: [[t.fen(), ['Lg5', 'Sf5', 'Lxf6', 'Sxd4', 'Dg4']], [vor, ['Se7']], [new Chess().fen(), sans, 1]], seed: '', facts: '', v: 60 }, f = s => checkText(s, C).map(b => b.m);
        return { alarm: wahr.filter(s => f(s).length).map(s => s + ' → ' + f(s)), durch: falsch.filter(s => !f(s).length) };
      }, { IPAD, wahr: WAHR, falsch: FALSCHE });
      ok(!r.alarm.length, `${WAHR.length} richtige Sätze gehen durch ${r.alarm.join(' | ')}`);
      ok(!r.durch.length, `${FALSCHE.length} falsche Sätze fallen auf ${r.durch.join(' | ')}`);
      await page.close();
    })()
  ]);

  /* 8. Züge im Chat der laufenden Partie sind Links wie im Fehler-Training: Stellung davor, ein Pfeil, zurück mit ↶ oder Tipp aufs Brett */
  await Promise.all([
    (async () => {
      const { page, errs } = await partie(browser, { vp: { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true } }), start = await brett(page);
      await chip(page, 'Bester Zug?'); await fertig(page);
      const l = lastCoach(page).locator('.mv'), t = await l.allTextContents();
      ok(t.length >= 4 && t[0] === t[1] && (await lastCoach(page).innerText()).includes(`Folge: ${t.slice(1).join(' ')}`), `ohne Schlüssel: alle Züge der Engine-Antwort sind Links (${t.join(' ')})`);
      await l.nth(3).click();
      ok(await kopfzeile(page) === `Variante · 14. ${t.slice(1, 4).join(' ')}` && await pfeil(page) === GRUEN && await brett(page) !== start, `Zug antippen: ${await kopfzeile(page)}`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390) && /Zur Partie/.test(await page.locator('#strip').innerText()), 'Handybreite: nichts ragt heraus, Hinweis zum Zurück steht da');
      await page.click('#bUndo');
      ok(await brett(page) === start && (await partieStand(page)).moves.length === 26 && /Du bist am Zug/.test(await kopfzeile(page)), '↶ schließt die Variante und nimmt keinen Zug zurück');
      await l.nth(2).click(); await page.click('#board [data-sq="e5"]');
      ok(await brett(page) === start && !(await page.locator('#board .sel').count()), 'Tipp aufs Brett schließt die Variante, ohne eine Figur zu wählen');
      /* Zurücknehmen und neu laden: Der Link zeigt weiter die Stellung, zu der die Antwort gehört */
      await page.click('#bUndo');
      ok((await partieStand(page)).moves.length === 24, '↶ ohne offene Variante nimmt wie bisher den Zug zurück');
      await page.reload(); await page.waitForFunction(() => /·/.test(document.getElementById('state').textContent), null, { timeout: 60000 });
      ok((await page.locator('.msg.coach .mv').allTextContents()).join() === t.join(), 'nach dem Neuladen sind die Links noch da');
      const vorher = await brett(page); await page.locator('.msg.coach .mv').first().click();
      ok(await brett(page) === start && await kopfzeile(page) === `Variante · 14. ${t[0]}`, 'der Link zeigt die Stellung von damals, nicht die nach dem Zurücknehmen');
      await page.click('#bUndo');
      ok(await brett(page) === vorher && !errs.length, 'danach steht wieder die laufende Partie da ' + errs.join(' | '));
      await page.close();
    })(),
    (async () => {
      const { page, errs, prompts } = await partie(browser, { antworten: ['Mit 14. Dxf6 verlierst du die Dame, denn er antwortet **gxf6**. Vor 13. Tfe1 stand sie noch sicher.', 'Mit Lg5 greifst du seinen Springer f6 an. Auf e5 steht dein Springer.'] });
      /* Fehlermeldung: Dame schlägt auf f6 und geht verloren */
      await page.click('#board [data-sq="f3"]'); await page.click('#board [data-sq="f6"]');
      await page.waitForSelector('.acts button'); await fertig(page);
      const m = lastCoach(page), zug = x => m.locator('.mv', { hasText: x });
      ok(prompts.length === 1 && await zug('Dxf6').count() >= 2 && await zug('gxf6').count() >= 2 && await zug('Tfe1').count() === 1, `Fehlermeldung: Züge in App-Hinweis und KI-Text sind Links (${(await m.locator('.mv').allTextContents()).join(' ')})`);
      const nach = await brett(page);
      await zug('gxf6').first().click();
      ok(/^Variante · 14\. Dxf6 gxf6$/.test(await kopfzeile(page)) && await pfeil(page) === ORANGE && await brett(page) === nach, 'Antwort des Gegners: Stellung nach dem Fehler, oranger Pfeil');
      await zug('Dxf6').first().click();
      ok(await kopfzeile(page) === 'Gespielt · 14. Dxf6' && await pfeil(page) === ORANGE && await brett(page) !== nach, 'der eigene Fehler ist als gespielt gekennzeichnet');
      await zug('Tfe1').click();
      ok(await kopfzeile(page) === 'Gespielt · 13. Tfe1' && await pfeil(page) === GRUEN, 'auch ein früherer Partiezug zeigt seine Stellung');
      await m.locator('.eng .mv').last().click();
      ok(await pfeil(page) === GRUEN && /^Variante · 14\. /.test(await kopfzeile(page)), `besserer Zug mit grünem Pfeil (${await kopfzeile(page)})`);
      await page.click('#bUndo');
      ok(await brett(page) === nach && (await partieStand(page)).moves.length === 27, 'Partie pausiert: ↶ schließt zuerst nur die Variante');
      await page.click('#bUndo');
      ok((await partieStand(page)).moves.length === 26, 'zweites ↶ nimmt den Fehler zurück');
      /* offene Variante, während der Gegner zieht: Sie schließt sich, das Brett zeigt die Partie */
      await frage(page, 'Was macht Lg5?'); await fertig(page);
      ok((await lastCoach(page).locator('.mv').allTextContents()).join() === 'Lg5', 'KI-Text: Zug ist ein Link, das Feld in „Auf e5“ bleibt Text');
      await page.click('#board [data-sq="e3"]'); await page.click('#board [data-sq="g5"]');
      await lastCoach(page).locator('.mv').first().click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('zlc_game')).moves.length === 28 || document.querySelector('.app.paused'), null, { timeout: 30000 });
      await page.waitForFunction(() => /Du bist am Zug|Pause|pausiert/.test(document.getElementById('state').innerText), null, { timeout: 30000 });
      const b2 = await brett(page); await page.reload(); await page.waitForFunction(() => /·/.test(document.getElementById('state').textContent), null, { timeout: 60000 });
      ok(await brett(page) === b2 && !errs.length, 'zieht der Gegner bei offener Variante, steht danach die Partie auf dem Brett ' + errs.join(' | '));
      await page.close();
    })()
  ]);
} finally { await browser.close() }
console.log(fails ? `\n${fails} Fehler` : '\nAlle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
