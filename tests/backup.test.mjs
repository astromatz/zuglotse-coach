/* Sicherung: Logik (ohne Browser) und Ablauf im Browser.
   Start im Repo-Ordner:  python3 -m http.server 8765   und dann:  node tests/backup.test.mjs */
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const B = require('../backup.js');
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FEHLER ') + msg); if (!c) fails++ };
const mem = init => { const d = new Map(Object.entries(init || {})); return { get length() { return d.size }, key: i => [...d.keys()][i] ?? null, getItem: k => d.get(k) ?? null, setItem: (k, v) => d.set(k, v), d } };

const src = mem({ zlc_keys: '{"gemini":"AIza1"}', zlc_imp: '{"games":[1]}', zlc_prof: '{}', zuglotse_ai_v1: '{"apiKey":"AIza1"}', zlc_busy: 'x', zlc_storage_since: '2026-01-01T00:00:00Z', fremd: 'y' });
const text = B.create(src);
const keys = Object.keys(JSON.parse(text).data).sort();
ok(keys.join() === 'zlc_imp,zlc_keys,zlc_prof,zuglotse_ai_v1', 'Sicherung enthält Schlüssel, Analysen, Fortschritt, aber keine Caches und fremden Einträge');
const dst = mem();
ok(B.apply(dst, text) === 4 && dst.getItem('zlc_keys') === '{"gemini":"AIza1"}', 'Wiederherstellen in leeren Speicher');
let msg = ''; try { B.apply(mem(), '{"app":"zuglotse","version":1,"data":{"zuglotse_ai_v1":"x"}}') } catch (e) { msg = e.message }
ok(/Zuglotse/.test(msg), 'Zuglotse-Sicherung wird mit Hinweis abgelehnt');
let threw = false; try { B.apply(mem(), 'kaputt') } catch { threw = true }
ok(threw, 'Kaputte Datei wird abgelehnt');

/* Erinnerung */
const D = 864e5, T = Date.UTC(2026, 11, 16), m1 = mem();
ok(B.remind(m1, 2, T) === null && B.remind(m1, 3, T).days === null, 'noch nie gesichert: Erinnerung ab 3 Partien');
B.done(m1, T - 13 * D); ok(B.remind(m1, 9, T) === null, 'nach 13 Tagen keine Erinnerung');
B.done(m1, T - 14 * D); ok(B.remind(m1, 9, T).days === 14, 'nach 14 Tagen Erinnerung');
B.later(m1, T); ok(B.remind(m1, 9, T + 2 * D) === null && B.remind(m1, 9, T + 3 * D).days === 17, '„Später“ verschiebt um 3 Tage');
ok(!Object.keys(JSON.parse(B.create(m1)).data).length, 'Datum und „Später“ gehören zum Gerät, nicht in die Datei');
/* Was ginge beim Wiederherstellen verloren? */
const J = JSON.stringify, dev = (st, pr, x = {}) => mem({ zlc_stat: J({ games: st.map(id => ({ id })) }), zlc_prof: J(pr), ...x });
const old = B.create(dev(['a'], { games: [{ gid: 1 }], puzzles: [{ id: 1, box: 1 }], learned: 0 }), new Date(T - D));
const none = B.missing(dev(['a'], { games: [{ gid: 1 }], puzzles: [{ id: 1, box: 0 }], learned: 0 }), old);
ok(!none.games && !none.engine && !none.training && !none.keys && !none.live, 'Gerät nicht neuer: keine Rückfrage');
const mi = B.missing(dev(['a', 'b', 'c'], { games: [{ gid: 1 }, { gid: 2 }], puzzles: [{ id: 1, box: 2 }], learned: 0 }), old);
ok(mi.games === 2 && mi.engine === 1 && mi.training && mi.created === T - D, 'neuere Partien und Trainingsfortschritt werden erkannt');
ok(B.missing(dev(['a', 'b'], {}), B.create(mem({ zlc_set: '{}' }))).games === 0, 'alte Sicherung ohne Statistik: nichts geht verloren, keine Rückfrage');
const back = dev([], {}); B.apply(back, old); ok(B.last(back) === T - D, 'nach dem Wiederherstellen zählt das Datum der Datei');

const { chromium } = require('playwright');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, hasTouch: true });
await ctx.route('https://fonts.googleapis.com/**', r => r.abort());
const page = await ctx.newPage();
page.on('pageerror', e => ok(false, 'Seitenfehler: ' + e.message));
await page.goto('http://localhost:8765/index.html');
await page.evaluate(() => { localStorage.setItem('zlc_keys', '{"gemini":"AIzaTEST"}'); localStorage.setItem('zlc_imp', '{"games":[{"id":"t"}]}') });
await page.reload(); await page.waitForTimeout(800);
await page.locator('[aria-label="Einstellungen"]').first().click().catch(() => {});
await page.evaluate(() => openSheet());
ok(/Speicher dieses Geräts seit/.test(await page.locator('#bakNote').innerText()), 'Einstellungen zeigen das Speicherdatum');
const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#bBackup').click()]);
const file = '/tmp/zlc-backup-test.json'; await dl.saveAs(file);
ok(/zuglotse-coach-sicherung-\d{4}-\d\d-\d\d\.json/.test(dl.suggestedFilename()), 'Dateiname ' + dl.suggestedFilename());
await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(800);
await page.evaluate(() => openSheet());
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#bRestore').tap()]);
ok(!(await fc.element().getAttribute('accept')), 'Dateiauswahl ohne Typfilter, öffnet per Antippen');
await fc.setFiles(file);
await page.waitForLoadState('load'); await page.waitForTimeout(1500);
const restored = await page.evaluate(() => [localStorage.getItem('zlc_keys'), localStorage.getItem('zlc_imp')]);
ok(restored[0] === '{"gemini":"AIzaTEST"}' && restored[1] === '{"games":[{"id":"t"}]}', 'Nach dem Wiederherstellen sind Schlüssel und Analysen wieder da');

/* Rückfrage im Browser: abbrechen, erst sichern, ersetzen */
const stat = () => page.evaluate(() => JSON.parse(localStorage.getItem('zlc_stat') || '{"games":[]}').games.length);
const G = [1, 2, 3].map(i => ({ id: 'g' + i, d: i, skip: 1 })), older = '/tmp/zlc-backup-alt.json';
fs.writeFileSync(older, B.create(mem({ zlc_stat: J({ games: G.slice(0, 1) }) }), new Date(Date.now() - 20 * D)));
await page.evaluate(g => { localStorage.setItem('zlc_stat', JSON.stringify({ games: g })); localStorage.removeItem('zlc_backup_at') }, G);
await page.reload(); await page.waitForTimeout(800);
ok(/Noch keine Sicherung/.test(await page.locator('#remind').innerText()), 'Hinweis über dem Chat: noch keine Sicherung');
await page.screenshot({ path: '/tmp/bak-hinweis.png' });
await page.evaluate(() => openSheet()); await page.setInputFiles('#bakFile', older); await page.waitForTimeout(300);
ok(/2 Partien aus Analyse und Statistik/.test(await page.locator('#bakAsk').innerText()) && await stat() === 3, 'Rückfrage nennt, was fehlt, und ändert noch nichts');
await page.screenshot({ path: '/tmp/bak-frage.png' });
await page.locator('#bakAsk button', { hasText: 'Abbrechen' }).click(); await page.waitForTimeout(600);
ok(await stat() === 3 && !(await page.locator('#bakAsk').isVisible()), '„Abbrechen“ lässt alles, wie es ist');
await page.setInputFiles('#bakFile', older); await page.waitForTimeout(300);
const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('#bakAsk button', { hasText: 'Zuerst' }).click()]);
await dl2.saveAs(file); ok(JSON.parse(JSON.parse(fs.readFileSync(file, 'utf8')).data.zlc_stat).games.length === 3, '„Zuerst sichern“ sichert den neueren Stand');
await page.waitForTimeout(200); ok(await page.locator('#bakAsk').isVisible() && !(await page.locator('#remind').isVisible()), 'danach bleibt die Frage offen, der Hinweis verschwindet');
await page.locator('#bakAsk button', { hasText: 'Trotzdem' }).click(); await page.waitForTimeout(2000);
ok(await stat() === 1, '„Trotzdem ersetzen“ spielt die ältere Sicherung ein');
ok(/vor 20 Tagen/.test(await page.locator('#remind').innerText()), 'danach erinnert der Hinweis an das Alter der Datei');
await page.locator('#bRemindLater').click(); ok(!(await page.locator('#remind').isVisible()), '„Später“ blendet den Hinweis aus');
fs.unlinkSync(older);
fs.unlinkSync(file);
await browser.close();
console.log(fails ? `${fails} Fehler` : 'Alle Tests bestanden');
process.exit(fails ? 1 : 0);
