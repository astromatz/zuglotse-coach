/* Zuglotse Coach – Anbindung an Google Gemini oder OpenAI mit dem eigenen Schlüssel der Nutzer.
   Alle Anfragen gehen direkt vom Browser an den gewählten Anbieter, kein Server dazwischen.
   Der Schlüssel liegt im selben Speicher wie bei Zuglotse (zuglotse_ai_v1), damit man ihn nur einmal einträgt.
   Bewusst einfach: ein Modell, ein Versuch, eine feste Wartegrenze. Die Standard-Fragen beantwortet ohnehin
   zuerst die Engine (index.html), die KI erklärt nur. */
(function () {
  const KEY_STORE = 'zuglotse_ai_v1';   // gemeinsam mit Zuglotse: {provider, apiKey, model}
  const COACH_STORE = 'zlc_ai';         // nur Coach: {provider, model, choices}, damit Zuglotse sein Modell behält
  const LABEL = { gemini: 'Google Gemini', openai: 'OpenAI' };
  const KEY_URL = { gemini: 'https://aistudio.google.com/apikey', openai: 'https://platform.openai.com/api-keys' };
  const DEFAULT_MODEL = { gemini: 'gemini-flash-latest', openai: 'gpt-4.1-mini' };
  const LITE_GEMINI = 'gemini-flash-lite-latest';       // schnell, liest Stellungen aber unzuverlässig (nur Beschriftung)
  const LIMIT_MS = 45000;        // so lange höchstens auf eine Coach-Antwort warten, alle Runden zusammen
  const TIMEOUT = 20000;         // Modellliste und Schlüsselprüfung
  const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
  const OPENAI = 'https://api.openai.com/v1';
  const MAX_ROUNDS = 2;          // höchstens so viele Werkzeug-Runden pro Frage, danach muss der Coach antworten

  const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch {} };
  write('zlc_busy', null);       // Rest der früheren Ausweich-Logik

  function load() {
    const k = read(KEY_STORE) || {};
    const provider = k.provider === 'openai' ? 'openai' : 'gemini';
    const apiKey = typeof k.apiKey === 'string' ? k.apiKey.trim() : '';
    const c = read(COACH_STORE) || {};
    const same = c.provider === provider;
    const model = same && typeof c.model === 'string' && c.model ? c.model : DEFAULT_MODEL[provider];
    const choices = same && Array.isArray(c.choices) ? c.choices : [];
    return { provider, apiKey, model, choices };
  }
  function save(provider, apiKey, model, choices) {
    const old = read(KEY_STORE) || {};
    if (!apiKey) { write(KEY_STORE, null); write(COACH_STORE, null); return }
    // Zuglotse-Modell nur behalten, wenn der Anbieter gleich bleibt
    write(KEY_STORE, { provider, apiKey, model: old.provider === provider && typeof old.model === 'string' ? old.model : '' });
    write(COACH_STORE, { provider, model, choices: choices || [] });
  }
  /* Modell von Hand wählen (Einstellungen). */
  function setModel(model) {
    const c = load();
    if (!c.apiKey) return;
    write(COACH_STORE, { provider: c.provider, model, choices: c.choices });
  }
  /* Modelle, die für den Coach in Frage kommen (für die Auswahlliste). */
  function usable(provider, names) {
    if (provider === 'gemini') return names.filter(n => /^gemini-.*(flash|pro)/.test(n) && !/tts|image|audio|live|embedding|thinking-exp|computer|robotics/.test(n)).sort();
    return names.filter(n => /^(gpt-4\.1|gpt-4o|gpt-5|o\d)/.test(n) && !/audio|realtime|search|transcribe|tts|image|codex|nano|chat-latest|\d{4}-\d\d-\d\d/.test(n)).sort();
  }
  async function listModels(provider, apiKey, signal) {
    if (provider === 'gemini') {
      const d = await call(provider, `${GEMINI}/models?pageSize=1000`, { headers: headers(provider, apiKey) }, signal);
      return ((d && d.models) || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
    }
    const d = await call(provider, `${OPENAI}/models`, { headers: headers(provider, apiKey) }, signal);
    return ((d && d.data) || []).map(m => String(m.id));
  }
  /* Modellliste nachladen, wenn sie fehlt (Schlüssel wurde vor der Modellauswahl eingetragen). */
  async function ensureChoices(signal) {
    const c = load();
    if (!c.apiKey || c.choices.length) return c;
    const choices = usable(c.provider, await listModels(c.provider, c.apiKey, signal));
    if (!choices.includes(c.model)) choices.unshift(c.model);
    write(COACH_STORE, { provider: c.provider, model: c.model, choices });
    return load();
  }

  class LlmError extends Error { constructor(msg, code) { super(msg); this.code = code } }

  /* Eigenes Abbruchsignal mit Frist, das auch abbricht, wenn der Aufrufer abbricht. */
  function deadline(outer, ms) {
    const ctl = new AbortController();
    const d = { signal: ctl.signal, late: false };
    const t = setTimeout(() => { d.late = true; ctl.abort() }, ms);
    const stop = () => ctl.abort();
    if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', stop, { once: true }) }
    d.done = () => { clearTimeout(t); if (outer) outer.removeEventListener('abort', stop) };
    return d;
  }
  async function fail(res, provider) {
    let detail = '';
    try { const b = await res.json(); detail = (b && b.error && b.error.message) || '' } catch {}
    let e;
    if (res.status === 401 || res.status === 403 || /api key not valid|incorrect api key|invalid api key/i.test(detail))
      e = new LlmError(`Der ${LABEL[provider]}-Schlüssel wurde abgelehnt. Prüfe ihn in den Einstellungen (⚙︎).`, 'auth');
    else if (res.status === 429) e = new LlmError(`${LABEL[provider]} meldet ein erreichtes Limit oder fehlendes Guthaben. Versuch es später nochmal.`, 'rate_limited');
    else if (res.status === 503) e = new LlmError(`${LABEL[provider]} ist gerade überlastet. Das liegt beim Anbieter, nicht an dir – frag bitte gleich nochmal.`, 'busy');
    else if (res.status >= 500) e = new LlmError(`${LABEL[provider]} hat gerade eine Störung (${res.status}). Frag bitte gleich nochmal.`, 'busy');
    else if (res.status === 404) e = new LlmError(`Das Modell ist bei ${LABEL[provider]} nicht verfügbar. Wähle in den Einstellungen ein anderes oder prüfe den Schlüssel erneut.`, 'model');
    else e = new LlmError(`${LABEL[provider]} konnte die Anfrage nicht bearbeiten (${res.status}).${detail ? ' ' + detail : ''}`, 'http');
    e.status = res.status; e.detail = detail; throw e;
  }
  /* Eine Anfrage senden und die Antwort mit read() lesen. Abbrüche (Nutzer oder Frist) kommen unverändert
     durch, damit der Aufrufer sie unterscheiden kann; alles andere wird zu einer verständlichen Meldung. */
  async function request(provider, url, init, signal, read) {
    let res;
    try { res = await fetch(url, { ...init, signal }) }
    catch (e) {
      if (signal && signal.aborted) throw e;
      throw new LlmError(`${LABEL[provider]} hat nicht geantwortet. Prüfe Internetverbindung und Schlüssel.`, 'network');
    }
    if (!res.ok) await fail(res, provider);
    try { return await read(res) }
    catch (e) {
      if ((signal && signal.aborted) || e instanceof LlmError) throw e;
      throw new LlmError(`Die Verbindung zu ${LABEL[provider]} ist abgebrochen. Frag bitte nochmal.`, 'network');
    }
  }
  async function call(provider, url, init, outer) {
    const d = deadline(outer, TIMEOUT);
    try { return await request(provider, url, init, d.signal, res => res.json()) }
    catch (e) {
      if (d.late && !(outer && outer.aborted)) throw new LlmError(`${LABEL[provider]} hat zu lange gebraucht. Versuch es bitte nochmal.`, 'timeout');
      throw e;
    } finally { d.done() }
  }
  /* Liest eine Server-Sent-Events-Antwort und liefert jedes JSON-Ereignis. */
  async function sse(res, onEvent) {
    const rd = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const d = line.slice(5).trim();
        if (d === '[DONE]') return;
        try { onEvent(JSON.parse(d)) } catch {}
      }
    }
  }
  const headers = (p, key) => p === 'gemini'
    ? { 'Content-Type': 'application/json', 'x-goog-api-key': key }
    : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };

  /* Prüft den Schlüssel und wählt Modell und Auswahlliste. */
  async function verify(provider, apiKey, signal) {
    const names = await listModels(provider, apiKey, signal);
    let model;
    if (provider === 'gemini') {
      const ver = n => parseFloat((n.match(/^gemini-([\d.]+)-/) || [])[1] || 0);
      const flash = names.filter(n => /^gemini-[\d.]+-flash$/.test(n)).sort((a, b) => ver(b) - ver(a));
      model = names.includes(DEFAULT_MODEL.gemini) ? DEFAULT_MODEL.gemini : (flash[0] || names.find(n => n.includes('flash')) || DEFAULT_MODEL.gemini);
    } else {
      model = ['gpt-4.1-mini', 'gpt-5-mini', 'gpt-4o-mini'].find(id => names.includes(id)) || names.find(id => /^gpt-[\d.o]+-mini$/.test(id)) || DEFAULT_MODEL.openai;
    }
    const choices = usable(provider, names);
    if (!choices.includes(model)) choices.unshift(model);
    return { model, choices };
  }

  async function runTool(tools, name, args, o) {
    const t = tools.find(x => x.name === name);
    if (o.onTool) try { o.onTool({ name, args: args || {} }) } catch {}
    o.stats.tools++;
    if (!t) return { fehler: `Unbekanntes Werkzeug ${name}` };
    const t0 = performance.now();
    try { return await t.execute(args || {}) } catch (e) { return { fehler: String((e && e.message) || e) } }
    finally { o.stats.toolMs += performance.now() - t0 }
  }

  /* Gemini denkt sonst vor jeder Antwort lange nach. Welche Einstellung das Modell kennt, hängt von der
     Modellgeneration ab: der Reihe nach probieren und das Ergebnis pro Modell merken.
     Keine eigene Temperatur: Gemini-3-Modelle arbeiten unterhalb des Standardwerts schlechter. */
  const THINK = [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, { thinkingBudget: 0 }, {}, null];
  const thinkKey = m => 'zlc_think_' + m;
  async function gemini(cfg, prompt, tools, o) {
    const decl = tools.map(t => {
      const d = { name: t.name, description: t.description };
      const p = t.inputSchema;
      if (p && p.properties && Object.keys(p.properties).length) d.parameters = p;
      return d;
    });
    const contents = [{ role: 'user', parts: [{ text: prompt }] }];
    let ti = Math.min(THINK.length - 1, Math.max(0, +(read(thinkKey(cfg.model)) || 0)));
    for (let round = 0; round <= MAX_ROUNDS; round++) {
      const last = round === MAX_ROUNDS;
      const body = { contents, generationConfig: {} };
      // includeThoughts: Gemini schickt Zwischenstände beim Nachdenken – so ist Denken von Warteschlange unterscheidbar
      if (THINK[ti]) body.generationConfig.thinkingConfig = { ...THINK[ti], includeThoughts: true };
      if (decl.length) {
        body.tools = [{ functionDeclarations: decl }];
        // letzte Runde: Werkzeuge bleiben bekannt (der Verlauf enthält Aufrufe), dürfen aber nicht mehr genutzt werden
        if (last) body.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
      }
      const parts = [];
      let text = '', first = 0, thought = 0, answer = 0;
      const t0 = performance.now();
      let nextThink = false;
      try {
        await request('gemini', `${GEMINI}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse`,
          { method: 'POST', headers: headers('gemini', cfg.apiKey), body: JSON.stringify(body) }, o.signal, res => sse(res, ev => {
            const now = performance.now();
            if (!first) first = now;
            const ps = (ev && ev.candidates && ev.candidates[0] && ev.candidates[0].content && ev.candidates[0].content.parts) || [];
            for (const p of ps) {
              if (p.thought) {
                if (!thought) { thought = now; if (o.onStatus) try { o.onStatus('Coach denkt nach …') } catch {} }
                if (p.thoughtSignature) parts.push(p);   // Gedanken-Text nicht in den Verlauf, Signaturen schon
                continue;
              }
              parts.push(p);
              if ((p.text || p.functionCall) && !answer) answer = now;
              if (p.text) { text += p.text; if (o.onText) o.onText({ text }) }
            }
          }));
      } catch (e) {
        // Modell kennt diese Denkstufe nicht: nächste probieren (kommt sofort zurück, kostet kaum Zeit)
        if (e.status === 400 && THINK[ti] && /think/i.test(e.detail || '')) nextThink = true;
        else throw e;
      } finally {
        const end = performance.now();
        if (nextThink) { ti++; write(thinkKey(cfg.model), ti) } else {
        o.stats.think = THINK[ti] ? (THINK[ti].thinkingLevel || (THINK[ti].thinkingBudget != null ? 'Budget ' + THINK[ti].thinkingBudget : 'Standard')) : 'Standard';
        o.stats.llmMs += end - t0; o.stats.waitMs += (first || end) - t0; o.stats.rounds++;
        if (thought) o.stats.thinkMs += (answer || end) - thought;
        if (answer) o.stats.writeMs += end - answer; }
      }
      if (nextThink) { round--; continue }
      const calls = parts.filter(p => p.functionCall);
      if (!calls.length || last) {
        text = text.trim();
        if (!text) throw new LlmError(last && calls.length ? 'Der Coach ist nicht zu einer Antwort gekommen. Frag bitte nochmal.' : 'Gemini hat keine Antwort geliefert. Möglicherweise wurde die Anfrage gefiltert.', 'empty');
        return text;
      }
      contents.push({ role: 'model', parts });   // unverändert zurückgeben (enthält ggf. Denk-Signaturen)
      const out = [];
      for (const c of calls) out.push({ functionResponse: { name: c.functionCall.name, response: { result: await runTool(tools, c.functionCall.name, c.functionCall.args, o) } } });
      contents.push({ role: 'user', parts: out });
    }
    throw new LlmError('Der Coach ist nicht zu einer Antwort gekommen. Frag bitte nochmal.', 'rounds');
  }

  async function openai(cfg, prompt, tools, o) {
    const defs = tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema || { type: 'object', properties: {} } } }));
    const messages = [{ role: 'user', content: prompt }];
    for (let round = 0; round <= MAX_ROUNDS; round++) {
      const last = round === MAX_ROUNDS;
      const body = { model: cfg.model, messages, stream: true };
      if (/^(gpt-5|o\d)/.test(cfg.model)) body.reasoning_effort = 'low';
      if (defs.length) { body.tools = defs; if (last) body.tool_choice = 'none' }
      let text = '', first = 0;
      const calls = [];
      const t0 = performance.now();
      try {
        await request('openai', `${OPENAI}/chat/completions`,
          { method: 'POST', headers: headers('openai', cfg.apiKey), body: JSON.stringify(body) }, o.signal, res => sse(res, ev => {
            if (!first) first = performance.now();
            const d = ev && ev.choices && ev.choices[0] && ev.choices[0].delta;
            if (!d) return;
            if (d.content) { text += d.content; if (o.onText) o.onText({ text }) }
            for (const tc of d.tool_calls || []) {
              const c = calls[tc.index] || (calls[tc.index] = { id: '', type: 'function', function: { name: '', arguments: '' } });
              if (tc.id) c.id = tc.id;
              if (tc.function && tc.function.name) c.function.name += tc.function.name;
              if (tc.function && tc.function.arguments) c.function.arguments += tc.function.arguments;
            }
          }));
      } finally {
        const end = performance.now();
        if (first) o.stats.writeMs += end - first;
        o.stats.think = body.reasoning_effort || '';
        o.stats.llmMs += end - t0; o.stats.waitMs += (first || end) - t0; o.stats.rounds++;
      }
      const tc = calls.filter(Boolean);
      if (!tc.length || last) {
        text = text.trim();
        if (!text) throw new LlmError(last && tc.length ? 'Der Coach ist nicht zu einer Antwort gekommen. Frag bitte nochmal.' : 'OpenAI hat keine Antwort geliefert.', 'empty');
        return text;
      }
      messages.push({ role: 'assistant', content: text || null, tool_calls: tc });
      for (const c of tc) {
        let args = {};
        try { args = JSON.parse(c.function.arguments || '{}') } catch {}
        messages.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(await runTool(tools, c.function.name, args, o)) });
      }
    }
    throw new LlmError('Der Coach ist nicht zu einer Antwort gekommen. Frag bitte nochmal.', 'rounds');
  }

  /* sample(prompt, {signal, tools, onText, onTool, onStatus}) -> {text, stats, model}
     Ein Modell, ein Versuch. Nach LIMIT_MS ohne fertige Antwort wird abgebrochen. */
  function makeSample() {
    const cfg = load();
    if (!cfg.apiKey) return null;
    return async (prompt, o = {}) => {
      const d = deadline(o.signal, LIMIT_MS);
      const stats = { rounds: 0, tools: 0, llmMs: 0, waitMs: 0, toolMs: 0, think: '', thinkMs: 0, writeMs: 0 };
      try {
        const text = await (cfg.provider === 'gemini' ? gemini : openai)(cfg, prompt, o.tools || [], { ...o, signal: d.signal, stats });
        return { text, stats, model: cfg.model };
      } catch (e) {
        let x = e;
        if (d.late && !(o.signal && o.signal.aborted))
          x = new LlmError(`${LABEL[cfg.provider]} hat in ${LIMIT_MS / 1000} s keine fertige Antwort geliefert. Das liegt beim Anbieter – frag bitte gleich nochmal.`, 'timeout');
        try { x.stats = stats } catch {}
        throw x;
      } finally { d.done() }
    };
  }

  window.ZLLM = { load, save, verify, setModel, ensureChoices, makeSample, LABEL, KEY_URL, DEFAULT_MODEL, LITE_GEMINI, LIMIT_MS };
})();
