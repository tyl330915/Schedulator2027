import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const ROOT = 'J:/Schedulator2027';
const WEB = 9591;
const CDP = 9592;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-block3-'));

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
const PAGE = p => `http://127.0.0.1:${WEB}/app/html/${p}.html`;

const OPEN_ON = storeName => `(async () => {
    await switchCurrentStore(${JSON.stringify(storeName)});
    await new Promise(r => setTimeout(r, 600));
    await openRestoreDialog();
    await new Promise(r => setTimeout(r, 300));
    return currStore;
})()`;

const PICK_FILE = (storeTag, filename, num) => `(async () => {
    const payload = JSON.stringify({ _type:'schedulator-backup', _store:${JSON.stringify(storeTag)}, faculty: [], courses: [{ div:'X', num:${JSON.stringify(num)}, title:'t', loc:'', method:'STN', sem:'FA', sections:1 }], semesterData: {}, facultyPreferences: [] });
    const input = document.getElementById('restoreJsonFile');
    const dt = new DataTransfer();
    dt.items.add(new File([payload], ${JSON.stringify(filename)}, { type: 'application/json' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 400));
    return document.getElementById('restoreMessage').textContent;
})()`;

//answer = true accepts the prompt (Restore anyway?), false declines it
const TRY_RESTORE = (storeName, answer) => `(async () => {
    const s = openSemesterStore(${JSON.stringify(storeName)});
    const prompts = [];
    const origConfirm = window.confirm;
    window.confirm = function(m) { prompts.push(m); return ${answer ? 'true' : 'false'}; };
    try { await restoreSelectedBackup(); } finally { window.confirm = origConfirm; }
    await new Promise(r => setTimeout(r, 150));
    s.clearCache('courses');
    return {
      prompts,
      message: document.getElementById('restoreMessage').textContent,
      dialog: document.getElementById('restoreBackupModal').style.display,
      courses: (await s.getItem('courses')).map(c => c.num)
    };
})()`;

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
  await sleep(600);
  console.log('seed:', JSON.stringify(await ev(`(async () => {
    const cor = openSemesterStore('COR Fall 2027');
    await cor.setItem('courses', [{ div:'COR', num:'COR-100', title:'COR 27', loc:'', method:'STN', sem:'FA', sections:2 }]);
    await cor.setItem('faculty', []);
    await takeBackupSnapshot(cor, 'COR Fall 2027');

    const ehs = openSemesterStore('EHS Summer 2027');
    await ehs.setItem('courses', [{ div:'EHS', num:'EHS-200', title:'EHS 27', loc:'', method:'STN', sem:'SU', sections:1 }]);
    await ehs.setItem('faculty', []);
    await takeBackupSnapshot(ehs, 'EHS Summer 2027');

    await localforage.setItem('currentStore', 'EHS Summer 2027');
    return 'ok';
  })()`)));

  console.log('helpers:', JSON.stringify(await ev(`({
    corToCor: backupDepartmentDiffers({ _store:'COR Fall 2026' }, 'COR Fall 2027'),
    corToEhs: backupDepartmentDiffers({ _store:'COR Fall 2026' }, 'EHS Spring 2026'),
    storeDiffersTerm: backupStoreDiffers({ _store:'COR Fall 2026' }, 'COR Fall 2027'),
    storeDiffersSame: backupStoreDiffers({ _store:'COR Fall 2027' }, 'COR Fall 2027'),
    legacy: backupStoreDiffers({}, 'EHS Summer 2027')
  })`)));

  // ---- 1. COR needs to be blocked out of EHS entirely
  await nav(PAGE('backup'));
  await sleep(1500);
  console.log('COR -> EHS open:', JSON.stringify(await ev(OPEN_ON('EHS Summer 2027'))));
  console.log('COR -> EHS notice:', JSON.stringify(await ev(PICK_FILE('COR Fall 2026', 'CORbackup 10-01-26 09-00.json', 'COR-100'))));
  console.log('COR -> EHS restore:', JSON.stringify(await ev(TRY_RESTORE('EHS Summer 2027', true))));

  // ---- 2. COR Fall 26 file into COR Fall 27: warned, accepts, restores
  await nav(makeUrl());
  await sleep(1400);
  console.log('Fall26 -> Fall27 notice:', JSON.stringify(await ev(`(async () => {
    await (${OPEN_ON('COR Fall 2027')});
    return await (${PICK_FILE('COR Fall 2026', 'CORbackup 10-01-26 09-00.json', 'COR-100')});
  })()`)));
  console.log('Fall26 -> Fall27 accept:', JSON.stringify(await ev(TRY_RESTORE('COR Fall 2027', true))));

  // ---- 3. same-dept different-semester but declined leaves data alone
  await nav(PAGE('backup'));
  await sleep(1400);
  console.log('Fall26 -> Fall27 decline:', JSON.stringify(await ev(`(async () => {
    await (${OPEN_ON('COR Fall 2027')});
    const s = openSemesterStore('COR Fall 2027');
    await s.setItem('courses', [{ div:'COR', num:'KEEP-ME', title:'x', loc:'', method:'STN', sem:'FA', sections:0 }]);
    await (${PICK_FILE('COR Fall 2026', 'CORbackup 10-01-26 09-00.json', 'COR-100')});
    return await (${TRY_RESTORE('COR Fall 2027', false)});
  })()`)));

  // ---- 4. EHS Spring 25 file into EHS Spring 26: same rule, allowed after warning
  await nav(PAGE('backup'));
  await sleep(1400);
  console.log('Spring25 -> Spring26:', JSON.stringify(await ev(`(async () => {
    await switchCurrentStore('EHS Spring 2026');
    await new Promise(r => setTimeout(r, 600));
    const s = openSemesterStore('EHS Spring 2026');
    await s.setItem('courses', [{ div:'EHS', num:'OLD', title:'x', loc:'', method:'STN', sem:'SP', sections:0 }]);
    await s.setItem('faculty', []);
    await openRestoreDialog();
    await new Promise(r => setTimeout(r, 300));
    const notice = await (${PICK_FILE('EHS Spring 2025', 'EHSbackup 03-02-25 10-00.json', 'EHS-999')});
    const result = await (${TRY_RESTORE('EHS Spring 2026', true)});
    return { notice, ...result };
  })()`)));

  // ---- 5. same semester still just one ordinary confirmation
  await nav(PAGE('backup'));
  await sleep(1400);
  console.log('same semester:', JSON.stringify(await ev(`(async () => {
    await (${OPEN_ON('EHS Summer 2027')});
    const notice = await (${PICK_FILE('EHS Summer 2027', 'EHSbackup 10-01-26 09-00.json', 'EHS-300')});
    const result = await (${TRY_RESTORE('EHS Summer 2027', true)});
    return { notice, ...result };
  })()`)));

  // ---- 6. planted foreign snapshot (dept) in the list is blocked
  await nav(PAGE('backup'));
  await sleep(1400);
  console.log('planted snapshot:', JSON.stringify(await ev(`(async () => {
    await (${OPEN_ON('EHS Summer 2027')});
    const iso = (await getAutoBackupList(currentStore))[0];
    const snap = await currentStore.getItem(backupSnapshotKey(iso));
    snap._store = 'COR Fall 2027';
    await currentStore.setItem(backupSnapshotKey(iso), snap);
    await openRestoreDialog(iso);
    await new Promise(r => setTimeout(r, 300));
    return await (${TRY_RESTORE('EHS Summer 2027', true)});
  })()`)));

  console.log('exceptions:', errors.length ? JSON.stringify(errors) : 'none');
  ws.close(); chrome.kill(); server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('HARNESS ERROR:', e); try { chrome.kill(); } catch (_) {} try { server.close(); } catch (_) {} process.exit(1); });

function makeUrl() { return PAGE('backup'); }
