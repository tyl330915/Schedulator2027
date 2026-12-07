import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const ROOT = 'J:/Schedulator2027';
const WEB = 9451;
const CDP = 9452;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-tc3-'));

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
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=1280,800', '--remote-debugging-port=' + CDP, '--user-data-dir=' + userDataDir, 'about:blank'], { stdio: 'ignore' });
function getJSON(p) { return new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: CDP, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); }); }
async function waitForTarget() { for (let i = 0; i < 150; i++) { try { const l = await getJSON('/json/list'); const p = l.find(t => t.type === 'page' && t.webSocketDebuggerUrl); if (p) return p; } catch (e) {} await new Promise(r => setTimeout(r, 200)); } throw new Error('no target'); }
let ws; const pending = new Map(); const waiters = []; const events = []; let nextId = 1;
function send(m, p = {}) { const id = nextId++; return new Promise((res, rej) => { pending.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method: m, params: p })); }); }
function waitForEvent(m, t = 15000) { return new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('timeout ' + m)), t); waiters.push({ method: m, resolve: x => { clearTimeout(to); res(x); } }); }); }
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __exc: (r.exceptionDetails.exception || r.exceptionDetails).description || r.exceptionDetails.text }; return r.result.value; }
async function nav(url) { const p = waitForEvent('Page.loadEventFired'); await send('Page.navigate', { url }); await p; }

const MEASURE = (tableId) => `(() => {
  const t = document.getElementById('${tableId}');
  const ths = [...t.querySelectorAll('tr:first-child th')];
  const timeW = ths[0].getBoundingClientRect().width;
  const dayWs = ths.slice(1).map(th => th.getBoundingClientRect().width);
  const timeCells = [...t.querySelectorAll('tr')].map(r => r.querySelector('th')).filter(Boolean);
  return {
    timeColW: timeW.toFixed(1),
    dayColW: dayWs.map(w => w.toFixed(1)),
    daySpreadPx: (Math.max(...dayWs) - Math.min(...dayWs)).toFixed(1),
    timeOverflowPx: timeCells.map(th => (th.scrollWidth - th.clientWidth)),
    widestLabel: timeCells.map(th => th.textContent.trim().replace(/\\s+/g, ' ')).reduce((a, b) => a.length > b.length ? a : b, '')
  };
})()`;

(async () => {
  const t = await waitForTarget();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); } else if (m.method) { events.push(m); for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].method === m.method) waiters.splice(i, 1)[0].resolve(m); } });
  await send('Page.enable'); await send('Runtime.enable');

  await nav(`http://127.0.0.1:${WEB}/index.html`);
  await new Promise(r => setTimeout(r, 400));
  await ev(`(async () => {
    await localforage.setItem('currentStore', 'BUS Fall 2027');
    const s = openSemesterStore('BUS Fall 2027');
    await s.setItem('faculty', [{ firstName:'Jane', lastName:'Doe', status:'FT', email:'jd@x.com', available:true, currentCourses:[{ num:'BUS-120', days:'M', time:'Block 1: 8:30 AM-9:45 AM', method:'', perWeek:1 }] }]);
    await s.setItem('courses', [{ div:'BUS', num:'BUS-120', title:'Intro', loc:'', method:'', sem:'', sections:1 }]);
    return 'ok';
  })()`);

  await nav(`http://127.0.0.1:${WEB}/app/html/weekGrid.html`);
  await new Promise(r => setTimeout(r, 1200));
  console.log('WEEKGRID:', JSON.stringify(await ev(MEASURE('dayTable'))));

  await nav(`http://127.0.0.1:${WEB}/app/html/scheduleIndividuals.html`);
  await new Promise(r => setTimeout(r, 800));
  console.log('INDIVIDUALS:', JSON.stringify(await ev(MEASURE('daysTable'))));

  ws.close(); chrome.kill(); server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('HARNESS ERROR:', e); try { chrome.kill(); } catch (_) {} try { server.close(); } catch (_) {} process.exit(1); });
