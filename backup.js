/* Zuglotse Coach – Sicherung als Datei und dauerhafter Speicher.
   iOS kann den Speicher einer Home-Screen-App komplett löschen (Schlüssel, Partie-Analysen, Fortschritt).
   Eine Datei außerhalb des App-Speichers (z. B. iCloud Drive) übersteht das. */
(function () {
  const APP = 'zuglotse-coach', VERSION = 1;
  const SINCE = 'zlc_storage_since';
  // Gesichert: alles vom Coach (zlc_…) und der mit Zuglotse geteilte Schlüssel. Nicht: reine Laufzeit-Caches.
  const isKey = k => (k.startsWith('zlc_') || k === 'zuglotse_ai_v1') && k !== SINCE && k !== 'zlc_busy';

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

  /* Schreibt die Sicherung zurück, gibt die Zahl der Einträge zurück und wirft bei fremden Dateien. */
  function apply(storage, text) {
    let b;
    try { b = JSON.parse(text) } catch { throw new Error('Die Datei ist keine Coach-Sicherung.') }
    if (b && b.app === 'zuglotse') throw new Error('Das ist eine Sicherung von Zuglotse, nicht vom Coach.');
    if (!b || b.app !== APP || !b.data || typeof b.data !== 'object') throw new Error('Die Datei ist keine Coach-Sicherung.');
    if (b.version !== VERSION) throw new Error('Diese Sicherung stammt aus einer anderen Coach-Version.');
    const entries = Object.entries(b.data).filter(([k, v]) => isKey(k) && typeof v === 'string');
    if (!entries.length) throw new Error('Die Sicherung enthält keine Daten.');
    for (const [k, v] of entries) storage.setItem(k, v);
    return entries.length;
  }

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

  const api = { create, apply, share, since, persist, isKey, fileName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.ZLBAK = api;
})();
