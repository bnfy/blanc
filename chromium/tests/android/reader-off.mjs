// Blanc for Android offers no way into Chromium's reader, whose page asked Google for fonts
// (patches 0102, 0124 and 0133). On the emulator, over a local article:
//   - The page menu (a mouse right-click) has no "Open in reading mode".
//   - The same article in a Custom Tab shows no reader prompt and no reader button. Chromium shows its
//     button for only a second or two, so this watches from the moment the tab opens.
//   - The reader's own page, which a tab restored from an older version can still open, asks no other
//     host for anything.
// Fails closed: the menu must show an entry it always has, and the Custom Tab must load the article.
// --expect-reader is the control: run it on a build without those patches, where every case must find
// the reader. The text selection menu lists it only as a dropdown, which this phone-sized emulator
// doesn't use; chromium/tools/android-context-menu.test.mjs covers that one in the source.
//
//   node chromium/tests/android/reader-off.mjs --apk <ChromePublic.apk> --evidence <dir> [--expect-reader]
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {execFile, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {hostPort} from './support/host-ports.mjs';

const PACKAGE = 'me.bnfy.blanc.dev';
const PAGE_PORT = 8960;  // on the device
const ARTICLE = `http://localhost:${PAGE_PORT}/article.html`;
export const READER = /reading mode|simplified view|reader mode/i;

// Every text and description on screen.
export const labels = xml => [...xml.matchAll(/(?:text|content-desc)="([^"]+)"/g)].map(m => m[1]);

// The address Chromium's reader opens for a page (WebDistillerUrlUtils.getDistillerViewUrlFromUrl).
export function distillerUrl(url, id = crypto.randomUUID()) {
  const hash = crypto.createHash('sha256').update(url).digest('hex');
  return `chrome-distiller://${id}_${hash}/?title=Article&url=${encodeURIComponent(url)}`;
}

// The hosts a page asked for something, apart from the emulator's own fixture.
export const otherHosts = urls => [...new Set(urls.filter(u => /^https?:/.test(u)).map(u => new URL(u).hostname))]
  .filter(host => host !== 'localhost');

const paragraph = 'A lighthouse keeper writes a long letter about the weather, the ships that passed, and the '
  + 'slow work of keeping one lamp lit through a winter when nobody came to visit the island at all. ';
const article = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Letters from a lighthouse</title>
<meta property="og:type" content="article"><meta property="og:title" content="Letters from a lighthouse"></head>
<body><article><h1>Letters from a lighthouse</h1>${`<p>${paragraph.repeat(3)}</p>`.repeat(14)}</article></body></html>`;

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence'), expected = argv.includes('--expect-reader');
  if (!apk || !evidence) throw Error('Usage: reader-off.mjs --apk <path> --evidence <dir> [--expect-reader]');
  fs.mkdirSync(evidence, {recursive: true});
  const run = promisify(execFile);
  // Asynchronous, so the fixture server in this process keeps answering while adb works.
  const adb = async (...args) => (await run('adb', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000})).stdout;
  const nap = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (probe, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await nap(250)) {
      const value = await probe().catch(() => null);
      if (value) return value;
    }
    return null;
  };
  const dump = async () => { await adb('shell', 'uiautomator', 'dump', '/sdcard/blanc-ui.xml'); return adb('shell', 'cat', '/sdcard/blanc-ui.xml'); };
  const shot = name => fs.writeFileSync(path.join(evidence, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024}));
  const results = [];
  const check = (name, problems) => results.push({case: name, problems});

  const pages = hostPort(PAGE_PORT), tools = hostPort(9334);
  const served = [];
  const server = http.createServer((request, response) => {
    served.push(request.url);
    response.writeHead(request.url === '/article.html' ? 200 : 404, {'content-type': 'text/html; charset=utf-8'});
    response.end(request.url === '/article.html' ? article : '');
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(pages, '127.0.0.1', resolve); });

  // A DevTools connection to the tab showing `match`, recording what it requests.
  const connect = async match => {
    const target = await until(async () => {
      const list = await (await fetch(`http://127.0.0.1:${tools}/json`, {signal: AbortSignal.timeout(2000)})).json();
      return list.find(t => t.type === 'page' && t.url.includes(match));
    }, 15000);
    if (!target) return null;
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const requested = [], waiting = new Map();
    let id = 0;
    ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const done = waiting.get(message.id);
        waiting.delete(message.id);
        if (typeof done === 'function') done(message.result ?? message);
      } else if (message.method === 'Network.requestWillBeSent') requested.push(message.params.request.url);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const n = ++id;
      waiting.set(n, resolve);
      setTimeout(() => { if (waiting.delete(n)) reject(Error(`${method} got no answer`)); }, 10000);
      ws.send(JSON.stringify({id: n, method, params}));
    });
    const evaluate = async expression => (await send('Runtime.evaluate', {expression, returnByValue: true})).result?.value;
    await send('Network.enable');
    return {requested, send, evaluate, close: () => ws.close()};
  };

  try {
    await adb('install', '-r', apk);
    await adb('shell', 'pm', 'clear', PACKAGE);
    await adb('reverse', `tcp:${PAGE_PORT}`, `tcp:${pages}`);
    await adb('forward', `tcp:${tools}`, 'localabstract:chrome_devtools_remote');
    await adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', ARTICLE, '-p', PACKAGE);
    const page = await connect('/article.html');
    if (!page) throw Error('the article never opened');
    await until(async () => await page.evaluate('document.readyState') === 'complete', 10000);

    const menu = async (x, y) => {
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', {type, x, y, button: 'right', clickCount: 1});
    };
    const reading = (name, control, shown) => check(name, !control ? ['it never opened']
      : expected && !shown ? ['no reader on a build that should have one']
        : !expected && shown ? [`offers "${shown}"`] : []);

    await menu(4, Math.round(await page.evaluate('innerHeight') / 2));
    const entries = await until(async () => { const l = labels(await dump()); return l.includes('Reload') && l; }, 12000);
    shot('page-menu');
    reading("the page menu doesn't offer the reader", entries, entries?.find(l => READER.test(l)));
    await adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    await until(async () => !labels(await dump()).includes('Reload'), 8000);

    page.requested.length = 0;
    await page.send('Page.navigate', {url: distillerUrl(ARTICLE)});
    const text = await until(async () => { const t = await page.evaluate('document.body?.innerText'); return t?.includes('lighthouse keeper') && t; }, 20000);
    shot('reader-page');
    const hosts = otherHosts(page.requested);
    fs.writeFileSync(path.join(evidence, 'reader-page-requests.json'), JSON.stringify(page.requested, null, 2) + '\n');
    check("the reader's page asks no other host for anything", expected
      ? (hosts.some(host => host === 'fonts.googleapis.com') ? [] : [`asked ${hosts.join(', ') || 'no one'} on a build that should ask for fonts`])
      : hosts.length ? [`asked ${hosts.join(', ')}`] : text ? [] : ['the page never showed the article']);
    page.close();

    // An empty session extra is all that makes a VIEW intent a Custom Tab. From a cold start, as when
    // another app opens a link.
    await adb('shell', 'am', 'force-stop', PACKAGE);
    served.length = 0;
    await adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', ARTICLE, '-p', PACKAGE,
      '--esn', 'android.support.customtabs.extra.SESSION');
    let opened = false;
    const offered = await until(async () => {
      const seen = labels(await dump());
      opened ||= seen.includes('Close tab') && served.includes('/article.html');
      return opened && seen.find(l => READER.test(l));
    }, 14000);
    shot('custom-tab');
    reading('a Custom Tab shows no reader prompt or button', opened, offered);
  } finally {
    server.close();
    for (const undo of [['reverse', '--remove', `tcp:${PAGE_PORT}`], ['forward', '--remove', `tcp:${tools}`]]) await adb(...undo).catch(() => {});
  }
  fs.writeFileSync(path.join(evidence, 'reader-off.json'), JSON.stringify({expected, results, checkedAt: new Date().toISOString()}, null, 2) + '\n');
  for (const r of results) console.log(`${r.problems.length ? 'FAIL' : 'pass'} ${r.case}${r.problems.length ? ': ' + r.problems.join('; ') : ''}`);
  process.exitCode = results.length === 3 && results.every(r => !r.problems.length) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(`Reader off: ${error.message}`); process.exitCode = 1; });
}
