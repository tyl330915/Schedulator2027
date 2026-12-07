import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const ROOT = 'J:/Schedulator2027';
const WEB = 9551;
const CDP = 9552;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-chk-'));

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
  console.log('setup:', JSON.stringify(await ev(`(async () => {
    await localforage.setItem('currentStore', 'COR Fall 2027');
    const cor = openSemesterStore('COR Fall 2027');
    await cor.setItem('courses', [{ div:'COR', num:'COR-100', title:'Intro', loc:'', method:'STN', sem:'FA', sections:2 }]);
    await cor.setItem('faculty', []);
    const base = Date.now() - 5 * 31 * 60000;
    for (let i = 0; i < 5; i++) { await takeBackupSnapshot(cor, 'COR Fall 2027', base + i * 31 * 60000); }

    const ehs = openSemesterStore('EHS Summer 2027');
    await ehs.setItem('courses', [{ div:'EHS', num:'EHS-200', title:'Env', loc:'', method:'STN', sem:'SU', sections:1 }]);
    await ehs.setItem('faculty', []);
    for (let i = 0; i < 3; i++) { await takeBackupSnapshot(ehs, 'EHS Summer 2027', base + i * 31 * 60000); }
    return { corKeys: (await cor.keys()).filter(k => k.startsWith('_autobackup:')).length, ehsKeys: (await ehs.keys()).filter(k => k.startsWith('_autobackup:')).length };
  })()`)));

  await nav(PAGE('backup'));
  await sleep(1500);
  console.log('COR page:', JSON.stringify(await ev(`(async () => {
    const s = openSemesterStore('COR Fall 2027');
    const list = await getAutoBackupList(s);
    const keys = (await s.keys()).filter(k => k.startsWith('_autobackup:'));
    const files = [];
    const origCreate = URL.createObjectURL, origClick = HTMLAnchorElement.prototype.click;
    let blob = null, name = null;
    URL.createObjectURL = function(b) { blob = b; return 'blob:test'; };
    HTMLAnchorElement.prototype.click = function() { name = this.download; };
    try {
      for (const iso of list) {
        blob = null; name = null;
        await downloadBackupSnapshot(s, 'COR Fall 2027', iso);
        const parsed = JSON.parse(await blob.text());
        files.push({ name, timestampMatchesKey: parsed._timestamp === iso, hasAllKeys: ['faculty','courses','semesterData','facultyPreferences'].every(k => k in parsed) });
      }
    } finally { URL.createObjectURL = origCreate; HTMLAnchorElement.prototype.click = origClick; }
    await openRestoreDialog();
    await new Promise(r => setTimeout(r, 400));
    const radios = [...document.querySelectorAll('#restoreBackupList input[type=radio]')];
    const labels = radios.map(r => r.parentNode.textContent);
    closeRestoreDialog();
    return { storedKeys: keys.length, metaList: list.length, uiRows: document.querySelectorAll('#autoBackupList .auto-backup-row').length, dialogRadios: radios.length, labels, uniqueFilenames: new Set(files.map(f => f.name)).size, files };
  })()`)));

  await nav(PAGE('backup'));
  await sleep(1200);
  console.log('EHS page:', JSON.stringify(await ev(`(async () => {
    await switchCurrentStore('EHS Summer 2027');
    await new Promise(r => setTimeout(r, 600));
    await renderAutoBackups();
    await openRestoreDialog();
    await new Promise(r => setTimeout(r, 400));
    const radios = [...document.querySelectorAll('#restoreBackupList input[type=radio]')];
    const out = {
      uiRows: document.querySelectorAll('#autoBackupList .auto-backup-row').length,
      dialogRadios: radios.length,
      labels: radios.map(r => r.parentNode.textContent),
      corStill: (await getAutoBackupList(openSemesterStore('COR Fall 2027'))).length
    };
    closeRestoreDialog();
    return out;
  })()`)));

  console.log('errors:', errors.length ? JSON.stringify(errors) : 'none');
  ws.close(); chrome.kill(); server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('HARNESS ERROR:', e); try { chrome.kill(); } catch (_) {} try { server.close(); } catch (_) {} process.exit(1); });
