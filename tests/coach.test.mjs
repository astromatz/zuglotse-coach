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
} finally { await browser.close() }
console.log(fails ? `\n${fails} Fehler` : '\nAlle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
