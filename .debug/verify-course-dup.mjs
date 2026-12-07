import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const ROOT = 'J:/Schedulator2027';
const WEB = 9481;
const CDP = 9482;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-dup-'));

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

const ADD = (div, num, title) => `(async () => {
  document.querySelectorAll('dialog').forEach(d => { try { d.close(); } catch (e) {} });
  document.querySelectorAll('.toast').forEach(t => t.remove());
  document.getElementById('addModal').showModal();
  document.getElementById('division').value = '${div}';
  document.getElementById('number').value = ${JSON.stringify(num)};
  document.getElementById('title').value = ${JSON.stringify(title)};
  document.getElementById('location').value = '';
  document.getElementById('method').value = 'STN';
  document.getElementById('semester').value = 'FA';
  addCourse();
  await new Promise(r => setTimeout(r, 400));
  const list = await currentStore.getItem('courses');
  return {
    nums: list.map(c => c.num),
    toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent),
    addModalOpen: document.getElementById('addModal').open,
    tableNums: [...document.querySelectorAll('#course-table tbody tr')].map(tr => tr.children[1].textContent)
  };
})()`;

const EDIT_NUM = (fromNum, toNum) => `(async () => {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const rows = [...document.querySelectorAll('#course-table tbody tr')];
  const row = rows.find(tr => tr.children[1].textContent === '${fromNum}');
  if (!row) return { __exc: 'row ${fromNum} not found' };
  const numCell = row.children[1];
  numCell.click();
  const input = numCell.querySelector('input');
  if (!input) return { __exc: 'no editor opened' };
  input.value = ${JSON.stringify(toNum)};
  input.dispatchEvent(new FocusEvent('blur'));
  await new Promise(r => setTimeout(r, 350));
  const list = await currentStore.getItem('courses');
  return {
    nums: list.map(c => c.num),
    toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent),
    cellText: numCell.textContent
  };
})()`;

(async () => {
  const t = await waitForTarget();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); } else if (m.method) { for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].method === m.method) waiters.splice(i, 1)[0].resolve(m); } });
  await send('Page.enable'); await send('Runtime.enable');

  await nav(`http://127.0.0.1:${WEB}/index.html`);
  await new Promise(r => setTimeout(r, 400));
  await ev(`(async () => {
    await localforage.setItem('currentStore', 'DUP Test FA 2027');
    const s = openSemesterStore('DUP Test FA 2027');
    await s.setItem('courses', []);
    await s.setItem('faculty', []);
    return 'seeded';
  })()`);

  await nav(`http://127.0.0.1:${WEB}/app/html/courses.html`);
  await new Promise(r => setTimeout(r, 1000));

  const cases = [
    ['add COR-100', ADD('COR', 'COR-100', 'Intro One')],
    ['add COR-100 again (expect reject)', ADD('COR', 'COR-100', 'Intro Duplicate')],
    ['add COR-100-01 (expect accept)', ADD('COR', 'COR-100-01', 'Intro Sec 1')],
    ['add COR-100-02 (expect accept)', ADD('COR', 'COR-100-02', 'Intro Sec 2')],
    ['add cor-100-01 lowercase (expect reject)', ADD('COR', 'cor-100-01', 'Intro Sec 1 dup')],
    ['add " COR-100-03 " padded (expect accept)', ADD('COR', ' COR-100-03 ', 'Intro Sec 3')],
    ['add BUS200 (expect invalid-number reject)', ADD('BUS', 'BUS200', 'Invalid')],
    ['edit COR-100-01 -> COR-100-02 (expect reject)', EDIT_NUM('COR-100-01', 'COR-100-02')],
    ['edit COR-100-01 -> COR-100-04 (expect accept)', EDIT_NUM('COR-100-01', 'COR-100-04')]
  ];

  for (const [label, expr] of cases) {
    console.log(label + ': ' + JSON.stringify(await ev(expr)));
  }

  ws.close(); chrome.kill(); server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('HARNESS ERROR:', e); try { chrome.kill(); } catch (_) {} try { server.close(); } catch (_) {} process.exit(1); });
