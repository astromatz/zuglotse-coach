/* Zuglotse Coach – Anbindung an Google Gemini oder OpenAI mit dem eigenen Schlüssel der Nutzer.
   Alle Anfragen gehen direkt vom Browser an den gewählten Anbieter, kein Server dazwischen.
   Der Schlüssel liegt im selben Speicher wie bei Zuglotse (zuglotse_ai_v1), damit man ihn nur einmal einträgt.
   Rollenverteilung: Die Engine rechnet (index.html), die KI formuliert nur die fertigen Fakten.
   Deshalb ein einziger Aufruf pro Frage, keine Werkzeuge, so wenig Nachdenken wie das Modell erlaubt,
   und als Standard ein Flash-Lite-Modell: Die großen Flash-Modelle brauchten in Messungen (12.12.2026)
   15–37 s bis zum ersten Wort, Flash-Lite mit demselben Schlüssel unter 1,5 s. */
(function () {
  const KEY_STORE = 'zuglotse_ai_v1';   // gemeinsam mit Zuglotse: {provider, apiKey, model}
  const COACH_STORE = 'zlc_ai';         // nur Coach: {provider, model, choices, v}, damit Zuglotse sein Modell behält
  const STORE_V = 2;                    // v2: Standard ist Flash-Lite statt gemini-flash-latest
  const LABEL = { gemini: 'Google Gemini', openai: 'OpenAI' };
  const KEY_URL = { gemini: 'https://aistudio.google.com/apikey', openai: 'https://platform.openai.com/api-keys' };
  const DEFAULT_MODEL = { gemini: 'gemini-flash-lite-latest', openai: 'gpt-4.1-mini' };
  const OLD_DEFAULT = 'gemini-flash-latest';
  const LIMIT_MS = 45000;        // so lange höchstens auf eine Coach-Antwort warten (große Modelle sind oft so langsam)
  const TIMEOUT = 20000;         // Modellliste und Schlüsselprüfung
  const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
  const OPENAI = 'https://api.openai.com/v1';

  const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch {} };
  write('zlc_busy', null);       // Rest der früheren Ausweich-Logik

  function load() {
    const k = read(KEY_STORE) || {};
    const provider = k.provider === 'openai' ? 'openai' : 'gemini';
    const apiKey = typeof k.apiKey === 'string' ? k.apiKey.trim() : '';
    const c = read(COACH_STORE) || {};
    const same = c.provider === provider;
    let model = same && typeof c.model === 'string' && c.model ? c.model : DEFAULT_MODEL[provider];
    const choices = same && Array.isArray(c.choices) ? c.choices : [];
    // einmalig: wer noch den alten Standard hat, bekommt den schnellen neuen
    if (same && c.v !== STORE_V) {
      if (model === OLD_DEFAULT) { model = DEFAULT_MODEL.gemini; if (!choices.includes(model)) choices.unshift(model) }
      write(COACH_STORE, { provider, model, choices, v: STORE_V });
    }
    return { provider, apiKey, model, choices };
  }
  function save(provider, apiKey, model, choices) {
    const old = read(KEY_STORE) || {};
    if (!apiKey) { write(KEY_STORE, null); write(COACH_STORE, null); return }
    // Zuglotse-Modell nur behalten, wenn der Anbieter gleich bleibt
    write(KEY_STORE, { provider, apiKey, model: old.provider === provider && typeof old.model === 'string' ? old.model : '' });
    write(COACH_STORE, { provider, model, choices: choices || [], v: STORE_V });
  }
  /* Modell von Hand wählen (Einstellungen). */
  function setModel(model) {
    const c = load();
    if (!c.apiKey) return;
    write(COACH_STORE, { provider: c.provider, model, choices: c.choices, v: STORE_V });
  }
  /* Modelle, die für den Coach in Frage kommen (für die Auswahlliste). */
  function usable(provider, names) {
    if (provider === 'gemini') return names.filter(n => /^gemini-.*(flash|pro)/.test(n) && !/tts|image|audio|live|embedding|thinking-exp|computer|robotics/.test(n)).sort();
    return names.filter(n => /^(gpt-4\.1|gpt-4o|gpt-5|o\d)/.test(n) && !/audio|realtime|search|transcribe|tts|image|codex|nano|chat-latest|\d{4}-\d\d-\d\d/.test(n)).sort();
  }
  /* Langsam, aber genauer: die großen Flash- und Pro-Modelle (für die Beschriftung in der Auswahl). */
  const slow = n => /^gemini-/.test(n) && !/lite/.test(n);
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
    write(COACH_STORE, { provider: c.provider, model: c.model, choices, v: STORE_V });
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
      const lite = names.filter(n => /^gemini-[\d.]+-flash-lite$/.test(n)).sort((a, b) => ver(b) - ver(a));
      model = names.includes(DEFAULT_MODEL.gemini) ? DEFAULT_MODEL.gemini : (lite[0] || names.find(n => n.includes('flash-lite')) || names.find(n => n.includes('flash')) || DEFAULT_MODEL.gemini);
    } else {
      model = ['gpt-4.1-mini', 'gpt-5-mini', 'gpt-4o-mini'].find(id => names.includes(id)) || names.find(id => /^gpt-[\d.o]+-mini$/.test(id)) || DEFAULT_MODEL.openai;
    }
    const choices = usable(provider, names);
    if (!choices.includes(model)) choices.unshift(model);
    return { model, choices };
  }

  /* So wenig Nachdenken wie möglich. Welche Einstellung das Modell kennt, hängt von der Modellgeneration ab:
     der Reihe nach probieren (ein abgelehnter Versuch kommt sofort zurück) und das Ergebnis pro Modell merken. */
  const THINK = [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, { thinkingBudget: 0 }, null];
  const thinkKey = m => 'zlc_think2_' + m;
  const thinkName = t => t ? (t.thinkingLevel || 'Budget ' + t.thinkingBudget) : 'Standard';
  async function gemini(cfg, prompt, o) {
    let ti = Math.min(THINK.length - 1, Math.max(0, +(read(thinkKey(cfg.model)) || 0)));
    for (;;) {
      const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: {} };
      if (THINK[ti]) body.generationConfig.thinkingConfig = THINK[ti];
      let text = '', first = 0, usage = null;
      const t0 = performance.now();
      try {
        await request('gemini', `${GEMINI}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse`,
          { method: 'POST', headers: headers('gemini', cfg.apiKey), body: JSON.stringify(body) }, o.signal, res => sse(res, ev => {
            if (ev && ev.usageMetadata) usage = ev.usageMetadata;
            const ps = (ev && ev.candidates && ev.candidates[0] && ev.candidates[0].content && ev.candidates[0].content.parts) || [];
            for (const p of ps) {
              if (p.thought || !p.text) continue;
              if (!first) first = performance.now();
              text += p.text; if (o.onText) o.onText({ text });
            }
          }));
      } catch (e) {
        // Modell kennt diese Denkstufe nicht: nächste probieren
        if (e.status === 400 && THINK[ti] && /think/i.test(e.detail || '')) { ti++; write(thinkKey(cfg.model), ti); continue }
        throw e;
      } finally {
        const end = performance.now();
        o.stats.think = thinkName(THINK[ti]); o.stats.waitMs = (first || end) - t0; o.stats.writeMs = first ? end - first : 0;
        if (usage) o.stats.thoughtTokens = usage.thoughtsTokenCount || 0;
      }
      text = text.trim();
      if (!text) throw new LlmError('Gemini hat keine Antwort geliefert. Möglicherweise wurde die Anfrage gefiltert.', 'empty');
      return text;
    }
  }

  async function openai(cfg, prompt, o) {
    const body = { model: cfg.model, messages: [{ role: 'user', content: prompt }], stream: true, stream_options: { include_usage: true } };
    if (/^(gpt-5|o\d)/.test(cfg.model)) body.reasoning_effort = /^gpt-5/.test(cfg.model) ? 'minimal' : 'low';
    let text = '', first = 0, usage = null;
    const t0 = performance.now();
    try {
      await request('openai', `${OPENAI}/chat/completions`,
        { method: 'POST', headers: headers('openai', cfg.apiKey), body: JSON.stringify(body) }, o.signal, res => sse(res, ev => {
          if (ev && ev.usage) usage = ev.usage;
          const d = ev && ev.choices && ev.choices[0] && ev.choices[0].delta;
          if (!d || !d.content) return;
          if (!first) first = performance.now();
          text += d.content; if (o.onText) o.onText({ text });
        }));
    } finally {
      const end = performance.now();
      o.stats.think = body.reasoning_effort || ''; o.stats.waitMs = (first || end) - t0; o.stats.writeMs = first ? end - first : 0;
      const r = usage && usage.completion_tokens_details && usage.completion_tokens_details.reasoning_tokens;
      if (r != null) o.stats.thoughtTokens = r;
    }
    text = text.trim();
    if (!text) throw new LlmError('OpenAI hat keine Antwort geliefert.', 'empty');
    return text;
  }

  /* sample(prompt, {signal, onText}) -> {text, stats, model}
     Ein Modell, ein Aufruf. Nach LIMIT_MS ohne fertige Antwort wird abgebrochen. */
  function makeSample() {
    const cfg = load();
    if (!cfg.apiKey) return null;
    return async (prompt, o = {}) => {
      const d = deadline(o.signal, LIMIT_MS);
      const stats = { waitMs: 0, writeMs: 0, think: '', thoughtTokens: null };
      try {
        const text = await (cfg.provider === 'gemini' ? gemini : openai)(cfg, prompt, { ...o, signal: d.signal, stats });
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

  window.ZLLM = { load, save, verify, setModel, ensureChoices, makeSample, slow, LABEL, KEY_URL, DEFAULT_MODEL, LITE_GEMINI: DEFAULT_MODEL.gemini, LIMIT_MS };
})();
