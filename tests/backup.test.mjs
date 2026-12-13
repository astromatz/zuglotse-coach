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
fs.unlinkSync(file);
await browser.close();
console.log(fails ? `${fails} Fehler` : 'Alle Tests bestanden');
process.exit(fails ? 1 : 0);
