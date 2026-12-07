import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const ROOT = 'J:/Schedulator2027';
const WEB = 9531;
const CDP = 9532;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-ab3-'));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(WEB, r));

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--remote-debugging-port=' + CDP, '--user-data-dir=' + userDataDir, 'about:blank'], { stdio: 'ignore' });
function getJSON(p) { return new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: CDP, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); }); }
async function waitForTarget() { for (let i = 0; i < 150; i++) { try { const l = await getJSON('/json/list'); const p = l.find(t => t.type === 'page' && t.webSocketDebuggerUrl); if (p) return p; } catch (e) {} await new Promise(r => setTimeout(r, 200)); } throw new Error('no target'); }
let ws; const pending = new Map(); const waiters = []; let nextId = 1;
function send(m, p = {}) { const id = nextId++; return new Promise((res, rej) => { pending.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method: m, params: p })); }); }
function waitForEvent(m, t = 15000) { return new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('timeout ' + m)), t); waiters.push({ method: m, resolve: x => { clearTimeout(to); res(x); } }); }); }
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __exc: (r.exceptionDetails.exception || r.exceptionDetails).description || r.exceptionDetails.text }; return r.result.value; }
async function nav(url) { const p = waitForEvent('Page.loadEventFired'); await send('Page.navigate', { url }); await p; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL_PAGE = p => `http://127.0.0.1:${WEB}/app/html/${p}.html`;

(async () => {
  const t = await waitForTarget();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const errors = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || m.params.exceptionDetails).description || m.params.exceptionDetails.text);
    for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].method === m.method) waiters.splice(i, 1)[0].resolve(m);
  });
  await send('Page.enable'); await send('Runtime.enable');

  await nav(`http://127.0.0.1:${WEB}/index.html`);
  await sleep(400);
  console.log('seed:', JSON.stringify(await ev(`(async () => {
    await localforage.setItem('currentStore', 'COR Fall 2027');
    const s = openSemesterStore('COR Fall 2027');
    await s.setItem('courses', [{ div:'COR', num:'COR-100', title:'Intro', loc:'', method:'STN', sem:'FA', sections:2 }]);
    await s.setItem('faculty', [{ firstName:'Jane', lastName:'Doe', status:'FT', email:'jd@x.com', available:true, currentCourses:[{ num:'COR-100', days:'M', time:'Block 1: 8:30 AM-9:45 AM', method:'', perWeek:1 }] }]);
    await s.setItem('semesterData', { currProf:'', currRequiredCoursesCount:1, currSections:[], currSectionCount:1 });
    await s.setItem('facultyPreferences', []);
    return await s.keys();
  })()`)));

  // 1. first page load creates exactly one auto-backup
  await nav(URL_PAGE('courses'));
  await sleep(1600);
  console.log('first load:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const meta = await getAutoBackupMeta(s);
    const snap = meta.snapshots.length ? await s.getItem('_autobackup:' + meta.snapshots[0]) : null;
    return {
      snapshots: meta.snapshots,
      keys: (await s.keys()).filter(k => k.startsWith('_autobackup:')).length,
      snapKeys: snap ? Object.keys(snap) : null,
      snapStore: snap ? snap._store : null,
      snapCourses: snap ? snap.courses.length : null,
      toast: [...document.querySelectorAll('.toast')].map(x => x.textContent)
    };
  })()`)));

  // 2. filename/stamp formatting is padded, per-department
  console.log('filename:', JSON.stringify(await ev(`({
    f1: backupFilename('COR Fall 2027', '2026-10-03T12:30:05'),
    f2: backupFilename('EHS Summer 2027', '2026-11-09T09:05:00'),
    f3: backupFilename('BUS Spring 2028', '2026-01-04T07:00:00')
  })`)));

  // 3. interval guard
  console.log('interval:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const before = (await getAutoBackupList(s)).length;
    await scheduleAutoBackup(s, 'COR Fall 2027');
    return { before, after: (await getAutoBackupList(s)).length };
  })()`)));

  // 4. retention keeps 5
  console.log('retention:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const base = Date.now() + 3600000;
    for (let i = 0; i < 8; i++) { await takeBackupSnapshot(s, 'COR Fall 2027', base + i * 60000); }
    const list = await getAutoBackupList(s);
    return { listLen: list.length, keyLen: (await s.keys()).filter(k => k.startsWith('_autobackup:')).length, list };
  })()`)));

  // 5. download uses the department filename
  console.log('download:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const list = await getAutoBackupList(s);
    const clicks = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() { clicks.push(this.download); };
    let ok;
    try { ok = await downloadBackupSnapshot(s, 'COR Fall 2027', list[0]); } finally { HTMLAnchorElement.prototype.click = orig; }
    return { ok, clicks };
  })()`)));

  // 6. restore overwrites data
  console.log('restore:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const list = await getAutoBackupList(s);
    const iso = list[0];
    const snap = await s.getItem('_autobackup:' + iso);
    await s.setItem('courses', [{ div:'COR', num:'OTHER-999', title:'Broken', loc:'', method:'STN', sem:'FA', sections:0 }]);
    const ok = await restoreBackupSnapshot(s, iso);
    const after = await s.getItem('courses');
    return { ok, restoredNums: after.map(c => c.num), expectedNums: snap.courses.map(c => c.num) };
  })()`)));

  // 7. Backup page list renders one row per snapshot
  await nav(URL_PAGE('backup'));
  await sleep(1500);
  console.log('UI list:', JSON.stringify(await ev(`(async () => ({
    rows: document.querySelectorAll('#autoBackupList .auto-backup-row').length,
    stamps: [...document.querySelectorAll('#autoBackupList .auto-backup-stamp')].map(e => e.textContent)
  }))()`)));

  // 8. Restore dialog lists snapshots
  console.log('UI dialog:', JSON.stringify(await ev(`(async () => {
    await openRestoreDialog();
    await new Promise(r => setTimeout(r, 400));
    const radios = [...document.querySelectorAll('#restoreBackupList input[type=radio]')];
    const out = { display: getComputedStyle(document.getElementById('restoreBackupModal')).display, radios: radios.length, checked: radios.filter(r => r.checked).length };
    closeRestoreDialog();
    return out;
  })()`)));

  // 9. "Backup All Data" makes a new snapshot with the padded name
  console.log('manual backup:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const before = await getAutoBackupList(s);
    const clicks = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() { clicks.push(this.download); };
    try { await backupAllData(); } finally { HTMLAnchorElement.prototype.click = orig; }
    return { before: before.length, clicks, pageMeta: (await getAutoBackupMeta(currentStore)).snapshots };
  })()`)));

  // 10. ... and it is still there after a reload (persisted)
  await sleep(600);
  await nav(URL_PAGE('backup'));
  await sleep(1500);
  console.log('after reload:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const meta = await getAutoBackupMeta(s);
    return {
      meta: meta.snapshots,
      keys: (await s.keys()).filter(k => k.startsWith('_autobackup:')).length,
      rows: document.querySelectorAll('#autoBackupList .auto-backup-row').length,
      stamps: [...document.querySelectorAll('#autoBackupList .auto-backup-stamp')].map(e => e.textContent)
    };
  })()`)));

  // 11. restore from a parsed .json object
  console.log('restore object:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const payload = { _type:'schedulator-backup', _timestamp:'2026-01-01T00:00:00', _store:'COR Fall 2027', faculty:[], courses:[{ div:'COR', num:'UPLOAD-1', title:'Uploaded', loc:'', method:'STN', sem:'FA', sections:1 }], semesterData:{ currProf:'', currRequiredCoursesCount:1, currSections:[], currSectionCount:1 }, facultyPreferences:[] };
    const ok = await restoreBackupSnapshot(s, payload);
    return { ok, nums: (await s.getItem('courses')).map(c => c.num), faculty: (await s.getItem('faculty')).length };
  })()`)));

  // 11b. each department has its own history and filename
  console.log("departments:", JSON.stringify(await ev(`(async () => {
    await localforage.setItem('currentStore', 'EHS Summer 2027');
    const e = openSemesterStore('EHS Summer 2027');
    await e.setItem('courses', [{ div:'EHS', num:'EHS-200', title:'Env', loc:'', method:'STN', sem:'SU', sections:1 }]);
    await scheduleAutoBackup(e, 'EHS Summer 2027');
    const cor = openSemesterStore('COR Fall 2027');
    const ehsList = await getAutoBackupList(e);
    return {
      ehs: ehsList.length,
      ehsFilename: ehsList.length ? backupFilename('EHS Summer 2027', ehsList[0]) : null,
      cor: (await getAutoBackupList(cor)).length,
      corHasEhsKey: (await cor.keys()).some(k => k.indexOf('EHS-200') !== -1)
    };
  })()`)));

  // 11c. delete one snapshot
  console.log("delete:", JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const before = await getAutoBackupList(s);
    const iso = before[before.length - 1];
    await deleteBackupSnapshot(s, iso);
    const after = await getAutoBackupList(s);
    return { before: before.length, after: after.length, removed: after.indexOf(iso) === -1, keyGone: (await s.keys()).indexOf('_autobackup:' + iso) === -1 };
  })()`)));

  // 11d. restore through the dialog using an uploaded .json file
  console.log("upload restore:", JSON.stringify(await ev(`(async () => {
    await localforage.setItem('currentStore', 'COR Fall 2027');
    const s = openSemesterStore('COR Fall 2027');
    await s.setItem('courses', [{ div:'COR', num:'WIPED', title:'x', loc:'', method:'STN', sem:'FA', sections:0 }]);
    const payload = JSON.stringify({ _type:'schedulator-backup', _store:'COR Fall 2027', faculty: [], courses: [{ div:'COR', num:'FILE-1', title:'From file', loc:'', method:'STN', sem:'FA', sections:3 }], semesterData: { currProf:'', currRequiredCoursesCount:3, currSections:[], currSectionCount:3 }, facultyPreferences: [] });
    await openRestoreDialog();
    await new Promise(r => setTimeout(r, 300));
    const input = document.getElementById('restoreJsonFile');
    const dt = new DataTransfer();
    dt.items.add(new File([payload], 'CORbackup 01-02-26 03-04.json', { type: 'application/json' }));
    input.files = dt.files;
    const origConfirm = window.confirm;
    window.confirm = function() { return true; };
    try { await restoreSelectedBackup(); } finally { window.confirm = origConfirm; }
    s.clearCache('courses');
    const courses = await s.getItem('courses');
    return { nums: courses.map(c => c.num), sections: courses[0].sections, dialog: document.getElementById('restoreBackupModal').style.display };
  })()`)));

  // 11e. timer installed
  console.log("timer:", JSON.stringify(await ev(`({ hasTimer: !!autoBackupTimer })`)));

  // 11f. page button wiring
  await nav(URL_PAGE('backup'));
  await sleep(1400);
  console.log('wiring:', JSON.stringify(await ev(`(async () => {
    document.getElementById('loadSpreadsheetButton').click();
    const ssOpen = document.getElementById('uploadSSModal').style.display;
    document.getElementById('uploadSSModal').style.display = 'none';
    document.querySelector('#autoBackupList .auto-backup-row button:nth-child(2)').click();
    await new Promise(r => setTimeout(r, 400));
    const dialogOpen = document.getElementById('restoreBackupModal').style.display;
    const preselect = document.querySelector('input[name="restoreSnapshot"]:checked');
    closeRestoreDialog();
    const cardButtons = document.querySelectorAll('.card-wide .card-actions button').length;
    return { ssOpen, dialogOpen, preselect: preselect ? preselect.value : null, cardButtons };
  })()`)));

  // 11h. with no auto-backups at all, the empty state still offers the restore/upload entry point
  await nav(URL_PAGE('backup'));
  await sleep(1400);
  console.log('empty state:', JSON.stringify(await ev(`(async () => {
    await switchCurrentStore('EMPTY Test FA 2027');
    await new Promise(r => setTimeout(r, 700));
    await renderAutoBackups();
    const note = document.querySelector('#autoBackupList .auto-backup-empty');
    const btn = note ? note.querySelector('button') : null;
    const out = { rows: document.querySelectorAll('#autoBackupList .auto-backup-row').length, note: note ? note.textContent : null, button: btn ? btn.textContent : null, cardButtons: document.querySelectorAll('.card-wide .card-actions button').length };
    if (btn) { btn.click(); }
    await new Promise(r => setTimeout(r, 400));
    out.dialog = document.getElementById('restoreBackupModal').style.display;
    out.dialogRadios = document.querySelectorAll('#restoreBackupList input[type=radio]').length;
    out.dialogNote = document.getElementById('restoreBackupList').textContent;
    closeRestoreDialog();
    await switchCurrentStore('COR Fall 2027');
    await new Promise(r => setTimeout(r, 600));
    return out;
  })()`)));

  // 12. every page loads cleanly
  await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    await s.setItem('courses', [{ div:'COR', num:'COR-100', title:'Intro', loc:'', method:'STN', sem:'FA', sections:2 }]);
    await s.setItem('faculty', [{ firstName:'Jane', lastName:'Doe', status:'FT', email:'jd@x.com', available:true, currentCourses:[{ num:'COR-100', days:'M', time:'Block 1: 8:30 AM-9:45 AM', method:'', perWeek:1 }] }]);
    return 'ok';
  })()`);
  for (const p of ['index', 'faculty', 'courses', 'weekGrid', 'assignCourses', 'scheduleIndividuals', 'report', 'spreadsheet', 'survey', 'backup']) {
    errors.length = 0;
    await nav(p === 'index' ? `http://127.0.0.1:${WEB}/index.html` : URL_PAGE(p));
    await sleep(900);
    console.log('page ' + p + ': ' + (errors.length ? 'ERRORS ' + JSON.stringify(errors) : 'ok'));
  }

  ws.close(); chrome.kill(); server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('HARNESS ERROR:', e); try { chrome.kill(); } catch (_) {} try { server.close(); } catch (_) {} process.exit(1); });
