/* Zuglotse Coach – Anbindung an Google Gemini, OpenAI oder Anthropic (Claude) mit dem eigenen Schlüssel der Nutzer.
   Alle Anfragen gehen direkt vom Browser an den gewählten Anbieter, kein Server dazwischen.
   Schlüssel: je Anbieter in zlc_keys. Gemini- und OpenAI-Schlüssel stehen zusätzlich im gemeinsamen Speicher
   von Zuglotse (zuglotse_ai_v1), damit man sie nur einmal einträgt. Einen Claude-Schlüssel schreibt der Coach nur dorthin, wenn dort
   schon einer steht: Zuglotse (Stand main, 17.12.2026) liest jeden Anbieter außer „openai“ als Gemini und würde ihn an Google schicken.
   Lesen: Einen Claude-Schlüssel aus Zuglotse übernimmt der Coach als Claude-Schlüssel, einen unbekannten Anbieter gar nicht.
   Bis 17.12.2026 las der Coach selbst jeden Anbieter außer „openai“ als Gemini.
   Rollenverteilung: Die Engine rechnet (index.html), die KI formuliert nur die fertigen Fakten.
   Deshalb ein einziger Aufruf pro Frage, keine Werkzeuge, so wenig Nachdenken wie das Modell erlaubt,
   und als Standard ein Flash-Lite-Modell: Die großen Flash-Modelle brauchten in Messungen (12.12.2026)
   15–37 s bis zum ersten Wort, Flash-Lite mit demselben Schlüssel unter 1,5 s. */
(function () {
  const KEY_STORE = 'zuglotse_ai_v1';   // gemeinsam mit Zuglotse: {provider, apiKey, model}, nur gemini/openai
  const KEYS = 'zlc_keys';              // nur Coach: {gemini, openai, anthropic}
  const COACH_STORE = 'zlc_ai';         // nur Coach: {provider, v, per: {<anbieter>: {model, choices}}}
  const STORE_V = 3;                    // v2: Flash-Lite statt gemini-flash-latest; v3: Modelle je Anbieter
  const PROVIDERS = ['gemini', 'openai', 'anthropic'];
  const SHARED = p => p === 'gemini' || p === 'openai';
  // Anbieter im gemeinsamen Eintrag: ohne Angabe Gemini (ältestes Zuglotse-Format), unbekannt -> null (Schlüssel bleibt unbeachtet)
  const sharedProvider = z => !z.provider ? 'gemini' : PROVIDERS.includes(z.provider) ? z.provider : null;
  const LABEL = { gemini: 'Google Gemini', openai: 'OpenAI', anthropic: 'Claude' };
  const KEY_URL = { gemini: 'https://aistudio.google.com/apikey', openai: 'https://platform.openai.com/api-keys', anthropic: 'https://platform.claude.com/settings/keys' };
  const KEY_HINT = { gemini: 'AIza…', openai: 'sk-…', anthropic: 'sk-ant-…' };
  const DEFAULT_MODEL = { gemini: 'gemini-flash-lite-latest', openai: 'gpt-4.1-mini', anthropic: 'claude-haiku-5-5' };
  const OLD_DEFAULT = 'gemini-flash-latest';
  const LIMIT_MS = 45000;        // so lange höchstens auf eine Coach-Antwort warten (große Modelle sind oft so langsam)
  const TIMEOUT = 20000;         // Modellliste und Schlüsselprüfung
  const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
  const OPENAI = 'https://api.openai.com/v1';
  const ANTHROPIC = 'https://api.anthropic.com/v1';

  const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch {} };
  write('zlc_busy', null);       // Rest der früheren Ausweich-Logik

  /* Liest alle Speicher, übernimmt ältere Formate und liefert den aktiven Anbieter. */
  function state() {
    const z = read(KEY_STORE) || {};
    const keys = read(KEYS) || {};
    const c = read(COACH_STORE) || {};
    let dirty = false;
    // Schlüssel aus Zuglotse übernehmen (dort evtl. neu eingetragen)
    const zp = sharedProvider(z);
    const zk = typeof z.apiKey === 'string' ? z.apiKey.trim() : '';
    if (zp && zk && keys[zp] !== zk) { keys[zp] = zk; dirty = true }
    let per = c.per && typeof c.per === 'object' ? c.per : null;
    let provider = PROVIDERS.includes(c.provider) ? c.provider : zp || 'gemini';
    if (c.v !== STORE_V) {
      per = per || {};
      // v1/v2: ein Modell für den einen Anbieter
      if (!c.per && PROVIDERS.includes(c.provider) && typeof c.model === 'string' && c.model) {
        let model = c.model; const choices = Array.isArray(c.choices) ? c.choices : [];
        if (c.v !== 2 && model === OLD_DEFAULT) { model = DEFAULT_MODEL.gemini; if (!choices.includes(model)) choices.unshift(model) }
        per[c.provider] = { model, choices };
      }
      dirty = true;
    }
    per = per || {};
    if (!keys[provider]) provider = PROVIDERS.find(p => keys[p]) || provider;
    if (dirty) { write(KEYS, keys); write(COACH_STORE, { provider, v: STORE_V, per }) }
    return { provider, keys, per };
  }
  function store(st) { write(KEYS, st.keys); write(COACH_STORE, { provider: st.provider, v: STORE_V, per: st.per }) }
  function load() {
    const st = state(), p = st.provider, m = st.per[p] || {};
    return { provider: p, apiKey: st.keys[p] || '', model: typeof m.model === 'string' && m.model ? m.model : DEFAULT_MODEL[p], choices: Array.isArray(m.choices) ? m.choices : [] };
  }
  /* Gespeicherte Schlüssel je Anbieter (für die Einstellungen). */
  const keyFor = p => state().keys[p] || '';
  /* Schlüssel speichern und den Anbieter aktiv machen; ohne Schlüssel: diesen Anbieter löschen. */
  function save(provider, apiKey, model, choices) {
    const st = state(), z = read(KEY_STORE) || {};
    if (!apiKey) {
      delete st.keys[provider]; delete st.per[provider];
      // auch einen Claude-Schlüssel aus Zuglotse dort löschen, sonst käme er beim nächsten Lesen wieder
      if (sharedProvider(z) === provider) write(KEY_STORE, null);
      if (st.provider === provider) st.provider = PROVIDERS.find(p => st.keys[p]) || provider;
      store(st); return;
    }
    st.keys[provider] = apiKey; st.per[provider] = { model, choices: choices || [] }; st.provider = provider;
    // Zuglotse-Modell nur behalten, wenn der Anbieter gleich bleibt. Claude nur, wenn dort schon Claude steht: Dann kennt Zuglotse
    // Claude, und der alte Eintrag überschriebe sonst beim nächsten Lesen den neuen Schlüssel.
    if (SHARED(provider) || sharedProvider(z) === provider) write(KEY_STORE, { provider, apiKey, model: z.provider === provider && typeof z.model === 'string' ? z.model : '' });
    store(st);
  }
  /* Auf einen Anbieter umschalten, dessen Schlüssel schon gespeichert ist. */
  function use(provider) {
    const st = state();
    if (!st.keys[provider]) return false;
    st.provider = provider; store(st); return true;
  }
  /* Modell von Hand wählen (Einstellungen). */
  function setModel(model) {
    const st = state(), p = st.provider;
    if (!st.keys[p]) return;
    st.per[p] = { model, choices: (st.per[p] && st.per[p].choices) || [] }; store(st);
  }
  /* Modelle, die für den Coach in Frage kommen (für die Auswahlliste). */
  function usable(provider, names) {
    if (provider === 'gemini') return names.filter(n => /^gemini-.*(flash|pro)/.test(n) && !/tts|image|audio|live|embedding|thinking-exp|computer|robotics/.test(n)).sort();
    if (provider === 'anthropic') return names.filter(n => /^claude-/.test(n)).sort();
    return names.filter(n => /^(gpt-4\.1|gpt-4o|gpt-5|o\d)/.test(n) && !/audio|realtime|search|transcribe|tts|image|codex|nano|chat-latest|\d{4}-\d\d-\d\d/.test(n)).sort();
  }
  /* Langsam, aber genauer: die großen Flash- und Pro-Modelle (für die Beschriftung in der Auswahl). */
  const slow = n => /^gemini-/.test(n) && !/lite/.test(n);
  async function listModels(provider, apiKey, signal) {
    if (provider === 'gemini') {
      const d = await call(provider, `${GEMINI}/models?pageSize=1000`, { headers: headers(provider, apiKey) }, signal);
      return ((d && d.models) || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
    }
    const d = await call(provider, provider === 'anthropic' ? `${ANTHROPIC}/models?limit=1000` : `${OPENAI}/models`, { headers: headers(provider, apiKey) }, signal);
    return ((d && d.data) || []).map(m => String(m.id));
  }
  /* Modellliste nachladen, wenn sie fehlt (Schlüssel wurde vor der Modellauswahl eingetragen). */
  async function ensureChoices(signal) {
    const c = load();
    if (!c.apiKey || c.choices.length) return c;
    const choices = usable(c.provider, await listModels(c.provider, c.apiKey, signal));
    if (!choices.includes(c.model)) choices.unshift(c.model);
    const st = state(); st.per[c.provider] = { model: c.model, choices }; store(st);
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
    if (res.status === 401 || res.status === 403 || /api key not valid|incorrect api key|invalid api key|invalid x-api-key/i.test(detail))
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
        let ev; try { ev = JSON.parse(d) } catch { continue }
        onEvent(ev);
      }
    }
  }
  const headers = (p, key) => p === 'gemini'
    ? { 'Content-Type': 'application/json', 'x-goog-api-key': key }
    : p === 'anthropic'
      // Anthropic erlaubt Aufrufe direkt aus dem Browser nur mit diesem Kopf (BYOK: der Schlüssel gehört dem Nutzer)
      ? { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' }
      : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };

  /* Prüft den Schlüssel und wählt Modell und Auswahlliste. */
  async function verify(provider, apiKey, signal) {
    const names = await listModels(provider, apiKey, signal);
    let model;
    if (provider === 'gemini') {
      const ver = n => parseFloat((n.match(/^gemini-([\d.]+)-/) || [])[1] || 0);
      const lite = names.filter(n => /^gemini-[\d.]+-flash-lite$/.test(n)).sort((a, b) => ver(b) - ver(a));
      model = names.includes(DEFAULT_MODEL.gemini) ? DEFAULT_MODEL.gemini : (lite[0] || names.find(n => n.includes('flash-lite')) || names.find(n => n.includes('flash')) || DEFAULT_MODEL.gemini);
    } else if (provider === 'anthropic') {
      const haiku = names.filter(n => /^claude-haiku-\d+(-\d+)?$/.test(n)).sort().reverse();
      model = names.includes(DEFAULT_MODEL.anthropic) ? DEFAULT_MODEL.anthropic : (haiku[0] || names.find(n => n.includes('haiku')) || names.find(n => n.includes('sonnet')) || DEFAULT_MODEL.anthropic);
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

  /* Eine Einstellungs-Kette der Reihe nach probieren: Lehnt das Modell eine Stufe mit 400 ab (Text passt zu re),
     kommt die nächste. Die funktionierende Stufe wird pro Modell gemerkt. */
  async function chain(key, steps, re, run) {
    let i = Math.min(steps.length - 1, Math.max(0, +(read(key) || 0)));
    for (;;) {
      try { return await run(steps[i]) }
      catch (e) {
        if (e.status === 400 && i < steps.length - 1 && re.test(e.detail || '')) { i++; write(key, i); continue }
        throw e;
      }
    }
  }

  // gpt-5.1 und neuer kennen „none“, gpt-5 nur „minimal“, o-Modelle nur „low“
  const OA_REASON = ['none', 'minimal', 'low', null];
  async function openai(cfg, prompt, o) {
    const reasoning = /^(gpt-5|o\d)/.test(cfg.model);
    const steps = reasoning ? (/^o\d/.test(cfg.model) ? ['low', null] : OA_REASON) : [null];
    return chain('zlc_reason_' + cfg.model, steps, /reasoning/i, async effort => {
      const body = { model: cfg.model, messages: [{ role: 'user', content: prompt }], stream: true, stream_options: { include_usage: true } };
      if (effort) body.reasoning_effort = effort;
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
        o.stats.think = effort || ''; o.stats.waitMs = (first || end) - t0; o.stats.writeMs = first ? end - first : 0;
        const r = usage && usage.completion_tokens_details && usage.completion_tokens_details.reasoning_tokens;
        if (r != null) o.stats.thoughtTokens = r;
      }
      text = text.trim();
      if (!text) throw new LlmError('OpenAI hat keine Antwort geliefert.', 'empty');
      return text;
    });
  }

  /* Claude: so wenig Nachdenken wie das Modell erlaubt. Haiku 5.5 nimmt „aus“ + niedrige Stufe; Sonnet/Opus 5.5
     lassen sich nicht abschalten (dann nur niedrige Stufe); ältere Modelle kennen die Stufe nicht. */
  const AN_THINK = [
    { thinking: { type: 'disabled' }, output_config: { effort: 'low' } },
    { output_config: { effort: 'low' } },
    { thinking: { type: 'disabled' } },
    {},
  ];
  const anName = t => [t.thinking ? 'aus' : '', t.output_config ? t.output_config.effort : ''].filter(Boolean).join(' · ') || 'Standard';
  async function anthropic(cfg, prompt, o) {
    return chain('zlc_anthink_' + cfg.model, AN_THINK, /think|effort|output_config/i, async t => {
      const body = { model: cfg.model, max_tokens: 2048, stream: true, messages: [{ role: 'user', content: prompt }], ...t };
      let text = '', first = 0, outTok = null, stop = '';
      const t0 = performance.now();
      try {
        await request('anthropic', `${ANTHROPIC}/messages`,
          { method: 'POST', headers: headers('anthropic', cfg.apiKey), body: JSON.stringify(body) }, o.signal, res => sse(res, ev => {
            if (!ev) return;
            if (ev.type === 'error') throw new LlmError(`Claude hat die Antwort abgebrochen${ev.error && ev.error.type === 'overloaded_error' ? ' (überlastet)' : ''}. Frag bitte gleich nochmal.`, 'busy');
            if (ev.type === 'message_delta') { if (ev.usage) outTok = ev.usage.output_tokens; if (ev.delta && ev.delta.stop_reason) stop = ev.delta.stop_reason }
            if (ev.type !== 'content_block_delta' || !ev.delta || ev.delta.type !== 'text_delta' || !ev.delta.text) return;
            if (!first) first = performance.now();
            text += ev.delta.text; if (o.onText) o.onText({ text });
          }));
      } finally {
        const end = performance.now();
        o.stats.think = anName(t); o.stats.waitMs = (first || end) - t0; o.stats.writeMs = first ? end - first : 0;
        if (outTok != null) o.stats.outTokens = outTok;
      }
      text = text.trim();
      if (!text) throw new LlmError(stop === 'refusal' ? 'Claude hat die Antwort abgelehnt.' : 'Claude hat keine Antwort geliefert.', 'empty');
      return text;
    });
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
        const text = await ({ gemini, openai, anthropic })[cfg.provider](cfg, prompt, { ...o, signal: d.signal, stats });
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

  window.ZLLM = { load, save, use, keyFor, verify, setModel, ensureChoices, makeSample, slow, LABEL, KEY_URL, KEY_HINT, DEFAULT_MODEL, PROVIDERS, LITE_GEMINI: DEFAULT_MODEL.gemini, LIMIT_MS };
})();
