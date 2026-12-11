/* Zuglotse Coach – Anbindung an Google Gemini oder OpenAI mit dem eigenen Schlüssel der Nutzer.
   Alle Anfragen gehen direkt vom Browser an den gewählten Anbieter, kein Server dazwischen.
   Der Schlüssel liegt im selben Speicher wie bei Zuglotse (zuglotse_ai_v1), damit man ihn nur einmal einträgt. */
(function () {
  const KEY_STORE = 'zuglotse_ai_v1';   // gemeinsam mit Zuglotse: {provider, apiKey, model}
  const COACH_STORE = 'zlc_ai';         // nur Coach: {model}, damit Zuglotse sein Modell behält
  const LABEL = { gemini: 'Google Gemini', openai: 'OpenAI' };
  const KEY_URL = { gemini: 'https://aistudio.google.com/apikey', openai: 'https://platform.openai.com/api-keys' };
  const DEFAULT_MODEL = { gemini: 'gemini-flash-latest', openai: 'gpt-4.1-mini' };
  const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
  const OPENAI = 'https://api.openai.com/v1';
  const MAX_ROUNDS = 6;          // höchstens so viele Werkzeug-Runden pro Frage
  const TIMEOUT = 60000;         // pro Anfrage an den Anbieter

  const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch {} };

  function load() {
    const k = read(KEY_STORE) || {};
    const provider = k.provider === 'openai' ? 'openai' : 'gemini';
    const apiKey = typeof k.apiKey === 'string' ? k.apiKey.trim() : '';
    const c = read(COACH_STORE) || {};
    const model = c.provider === provider && typeof c.model === 'string' && c.model ? c.model : DEFAULT_MODEL[provider];
    return { provider, apiKey, model };
  }
  function save(provider, apiKey, model) {
    const old = read(KEY_STORE) || {};
    if (!apiKey) { write(KEY_STORE, null); write(COACH_STORE, null); return }
    // Zuglotse-Modell nur behalten, wenn der Anbieter gleich bleibt
    write(KEY_STORE, { provider, apiKey, model: old.provider === provider && typeof old.model === 'string' ? old.model : '' });
    write(COACH_STORE, { provider, model });
  }

  class LlmError extends Error { constructor(msg, code) { super(msg); this.code = code } }

  async function call(provider, url, init, outer) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT);
    const stop = () => ctl.abort();
    if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', stop, { once: true }) }
    let res;
    try { res = await fetch(url, { ...init, signal: ctl.signal }) }
    catch (e) {
      if (outer && outer.aborted) throw e;
      throw new LlmError(`${LABEL[provider]} hat nicht geantwortet. Prüfe Internetverbindung und Schlüssel.`, 'network');
    } finally { clearTimeout(t); if (outer) outer.removeEventListener('abort', stop) }
    if (!res.ok) {
      let detail = '';
      try { const b = await res.json(); detail = (b && b.error && b.error.message) || '' } catch {}
      if (res.status === 401 || res.status === 403 || /api key not valid|incorrect api key|invalid api key/i.test(detail))
        throw new LlmError(`Der ${LABEL[provider]}-Schlüssel wurde abgelehnt. Prüfe ihn in den Einstellungen (⚙︎).`, 'auth');
      if (res.status === 429) throw new LlmError(`${LABEL[provider]} meldet ein erreichtes Limit oder fehlendes Guthaben. Versuch es später nochmal.`, 'rate_limited');
      if (res.status === 404) throw new LlmError(`Das Modell ist bei ${LABEL[provider]} nicht verfügbar. Prüfe den Schlüssel in den Einstellungen erneut.`, 'model');
      throw new LlmError(`${LABEL[provider]} konnte die Anfrage nicht bearbeiten (${res.status}).${detail ? ' ' + detail : ''}`, 'http');
    }
    return res.json();
  }
  const headers = (p, key) => p === 'gemini'
    ? { 'Content-Type': 'application/json', 'x-goog-api-key': key }
    : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };

  /* Prüft den Schlüssel und wählt ein verfügbares Modell, das Werkzeuge gut nutzt. */
  async function verify(provider, apiKey, signal) {
    if (provider === 'gemini') {
      const d = await call(provider, `${GEMINI}/models?pageSize=1000`, { headers: headers(provider, apiKey) }, signal);
      const names = ((d && d.models) || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
      if (names.includes(DEFAULT_MODEL.gemini)) return DEFAULT_MODEL.gemini;
      const flash = names.filter(n => /^gemini-[\d.]+-flash$/.test(n)).sort((a, b) => parseFloat(b.split('-')[1]) - parseFloat(a.split('-')[1]));
      return flash[0] || names.find(n => n.includes('flash')) || DEFAULT_MODEL.gemini;
    }
    const d = await call(provider, `${OPENAI}/models`, { headers: headers(provider, apiKey) }, signal);
    const ids = ((d && d.data) || []).map(m => String(m.id));
    return ['gpt-4.1-mini', 'gpt-5-mini', 'gpt-4o-mini'].find(id => ids.includes(id)) || ids.find(id => /^gpt-[\d.o]+-mini$/.test(id)) || DEFAULT_MODEL.openai;
  }

  async function runTool(tools, name, args) {
    const t = tools.find(x => x.name === name);
    if (!t) return { fehler: `Unbekanntes Werkzeug ${name}` };
    try { return await t.execute(args || {}) } catch (e) { return { fehler: String((e && e.message) || e) } }
  }

  async function gemini(cfg, prompt, tools, signal) {
    const decl = tools.map(t => {
      const d = { name: t.name, description: t.description };
      const p = t.inputSchema;
      if (p && p.properties && Object.keys(p.properties).length) d.parameters = p;
      return d;
    });
    const contents = [{ role: 'user', parts: [{ text: prompt }] }];
    for (let round = 0; round <= MAX_ROUNDS; round++) {
      const body = { contents, generationConfig: { temperature: 0.4 } };
      if (decl.length && round < MAX_ROUNDS) body.tools = [{ functionDeclarations: decl }];
      const d = await call('gemini', `${GEMINI}/models/${encodeURIComponent(cfg.model)}:generateContent`,
        { method: 'POST', headers: headers('gemini', cfg.apiKey), body: JSON.stringify(body) }, signal);
      const content = d && d.candidates && d.candidates[0] && d.candidates[0].content;
      const parts = (content && content.parts) || [];
      const calls = parts.filter(p => p.functionCall);
      if (!calls.length) {
        const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
        if (!text) throw new LlmError('Gemini hat keine Antwort geliefert. Möglicherweise wurde die Anfrage gefiltert.', 'empty');
        return text;
      }
      contents.push({ role: 'model', parts });   // unverändert zurückgeben (enthält ggf. Denk-Signaturen)
      const out = [];
      for (const c of calls) out.push({ functionResponse: { name: c.functionCall.name, response: { result: await runTool(tools, c.functionCall.name, c.functionCall.args) } } });
      contents.push({ role: 'user', parts: out });
    }
    throw new LlmError('Der Coach hat zu lange gerechnet. Frag bitte nochmal.', 'rounds');
  }

  async function openai(cfg, prompt, tools, signal) {
    const defs = tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema || { type: 'object', properties: {} } } }));
    const messages = [{ role: 'user', content: prompt }];
    for (let round = 0; round <= MAX_ROUNDS; round++) {
      const body = { model: cfg.model, messages };
      if (defs.length && round < MAX_ROUNDS) body.tools = defs;
      const d = await call('openai', `${OPENAI}/chat/completions`,
        { method: 'POST', headers: headers('openai', cfg.apiKey), body: JSON.stringify(body) }, signal);
      const msg = d && d.choices && d.choices[0] && d.choices[0].message;
      if (!msg) throw new LlmError('OpenAI hat keine Antwort geliefert.', 'empty');
      if (!msg.tool_calls || !msg.tool_calls.length) {
        const text = String(msg.content || '').trim();
        if (!text) throw new LlmError('OpenAI hat keine Antwort geliefert.', 'empty');
        return text;
      }
      messages.push(msg);
      for (const c of msg.tool_calls) {
        let args = {};
        try { args = JSON.parse(c.function.arguments || '{}') } catch {}
        messages.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(await runTool(tools, c.function.name, args)) });
      }
    }
    throw new LlmError('Der Coach hat zu lange gerechnet. Frag bitte nochmal.', 'rounds');
  }

  /* Gleiche Form wie zuvor die Claude-Schnittstelle: sample(prompt, {signal, tools, onText}) -> {text} */
  function makeSample() {
    const cfg = load();
    if (!cfg.apiKey) return null;
    return async (prompt, o = {}) => {
      const text = await (cfg.provider === 'gemini' ? gemini : openai)(cfg, prompt, o.tools || [], o.signal);
      if (o.onText) o.onText({ text });
      return { text };
    };
  }

  window.ZLLM = { load, save, verify, makeSample, LABEL, KEY_URL, DEFAULT_MODEL };
})();
