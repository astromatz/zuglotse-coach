/* Zuglotse Coach – Sicherung als Datei und dauerhafter Speicher.
   iOS kann den Speicher einer Home-Screen-App komplett löschen (Schlüssel, Partie-Analysen, Fortschritt).
   Eine Datei außerhalb des App-Speichers (z. B. iCloud Drive) übersteht das. */
(function () {
  const APP = 'zuglotse-coach', VERSION = 1;
  const SINCE = 'zlc_storage_since';
  const AT = 'zlc_backup_at', LATER = 'zlc_backup_later';
  const DAY = 864e5, REMIND_DAYS = 14, LATER_DAYS = 3;
  // Gesichert: alles vom Coach (zlc_…) und der mit Zuglotse geteilte Schlüssel. Nicht: Angaben zu diesem Gerät und Laufzeit-Caches.
  const isKey = k => (k.startsWith('zlc_') || k === 'zuglotse_ai_v1') && ![SINCE, AT, LATER, 'zlc_busy'].includes(k);

  function create(storage, now) {
    const data = {};
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k || !isKey(k)) continue;
      const v = storage.getItem(k);
      if (v !== null) data[k] = v;
    }
    return JSON.stringify({ app: APP, version: VERSION, created: (now || new Date()).toISOString(), data }, null, 1);
  }

  /* Prüft die Datei und wirft bei fremden oder kaputten Dateien. */
  function read(text) {
    let b;
    try { b = JSON.parse(text) } catch { throw new Error('Die Datei ist keine Coach-Sicherung.') }
    if (b && b.app === 'zuglotse') throw new Error('Das ist eine Sicherung von Zuglotse, nicht vom Coach.');
    if (!b || b.app !== APP || !b.data || typeof b.data !== 'object') throw new Error('Die Datei ist keine Coach-Sicherung.');
    if (b.version !== VERSION) throw new Error('Diese Sicherung stammt aus einer anderen Coach-Version.');
    const entries = Object.entries(b.data).filter(([k, v]) => isKey(k) && typeof v === 'string');
    if (!entries.length) throw new Error('Die Sicherung enthält keine Daten.');
    return { created: Date.parse(b.created) || 0, entries };
  }

  /* Schreibt die Sicherung zurück und gibt die Zahl der Einträge zurück. */
  function apply(storage, text) {
    const b = read(text);
    for (const [k, v] of b.entries) storage.setItem(k, v);
    if (b.created) storage.setItem(AT, String(b.created));
    return b.entries.length;
  }

  /* Was liegt auf dem Gerät, fehlt aber in der Sicherung und ginge beim Wiederherstellen verloren?
     Einträge, die in der Datei gar nicht vorkommen, bleiben auf dem Gerät und zählen deshalb nicht. */
  function missing(storage, text) {
    const b = read(text), file = Object.fromEntries(b.entries);
    const obj = v => { try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {} } catch { return {} } };
    const list = v => Array.isArray(v) ? v : [];
    const pair = k => k in file ? [obj(storage.getItem(k)), obj(file[k])] : [{}, {}];
    const lost = (a, c, id) => { const have = new Set(list(c).map(x => x[id])); return list(a).filter(x => !have.has(x[id])).length };
    const [st, st0] = pair('zlc_stat'), [im, im0] = pair('zlc_imp'), [pr, pr0] = pair('zlc_prof'), [ke, ke0] = pair('zlc_keys'), [ga, ga0] = pair('zlc_game');
    const box = new Map(list(pr0.puzzles).map(p => [p.id, p.box]));
    return {
      created: b.created,
      games: Math.max(lost(st.games, st0.games, 'id'), lost(im.games, im0.games, 'id')),
      engine: lost(pr.games, pr0.games, 'gid'),
      training: (pr.learned || 0) > (pr0.learned || 0) || list(pr.puzzles).some(p => box.has(p.id) ? p.box > box.get(p.id) : p.box > 0),
      keys: Object.keys(ke).some(k => ke[k] && !ke0[k]),
      live: list(ga.moves).length >= 6 && (ga.gid !== ga0.gid || ga.moves.length > list(ga0.moves).length)
    };
  }

  /* Erinnerung: null = nichts zu tun, sonst {days} seit der letzten Sicherung (days null = noch nie). */
  function remind(storage, games, now) {
    const t = now || Date.now(), num = k => +storage.getItem(k) || 0, at = num(AT);
    if (num(LATER) > t || games < (at ? 1 : 3)) return null;
    if (!at) return { days: null };
    const days = Math.floor((t - at) / DAY);
    return days >= REMIND_DAYS ? { days } : null;
  }
  const setItem = (s, k, v) => { try { s.setItem(k, String(v)) } catch (e) { console.error('Sicherungsdatum nicht gespeichert:', e) } };
  const done = (storage, now) => setItem(storage, AT, now || Date.now());
  const later = (storage, now) => setItem(storage, LATER, (now || Date.now()) + LATER_DAYS * DAY);
  const last = storage => +storage.getItem(AT) || 0;

  const fileName = now => `zuglotse-coach-sicherung-${(now || new Date()).toISOString().slice(0, 10)}.json`;

  /* Teilen-Menü (iPhone: „In Dateien sichern“), sonst Download. */
  async function share(text) {
    const file = new File([text], fileName(), { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Zuglotse-Coach-Sicherung' }); return 'shared' }
      catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; console.error('Teilen fehlgeschlagen:', e) }
    }
    const url = URL.createObjectURL(file), a = document.createElement('a');
    a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return 'downloaded';
  }

  /* Seit wann besteht dieser Speicher? Springt das Datum auf heute, hat das System ihn gelöscht. */
  function since(storage, now) {
    try {
      const v = storage.getItem(SINCE);
      if (v && !isNaN(Date.parse(v))) return v;
      const s = (now || new Date()).toISOString(); storage.setItem(SINCE, s); return s;
    } catch { return null }
  }

  /* Bittet den Browser, den Speicher nicht automatisch zu löschen. true/false, null = unbekannt. */
  async function persist() {
    try {
      const sm = navigator.storage;
      if (!sm || !sm.persist) return null;
      if (sm.persisted && await sm.persisted()) return true;
      return await sm.persist();
    } catch (e) { console.error('Dauerhafter Speicher nicht verfügbar:', e); return null }
  }

  const api = { create, apply, missing, remind, done, later, last, share, since, persist, isKey, fileName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.ZLBAK = api;
})();
