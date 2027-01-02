// Blanc for Android's Reader Mode (F58), on the emulator, by touch: its three ways in, everything that
// leaves it, what an article may and may not bring along, and its pictures.
//
//   node chromium/tests/android/reader.mjs --apk <ChromePublic.apk> --evidence <dir> [--only '<words>|<words>']
//
// It clears the app before every check. On a person's phone, build it under a name of its own
// (chrome_public_manifest_package) and pass that as --package, so it never touches a Blanc in use.
import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import {execFile, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {devtoolsSocket, rawPixel} from './acceptance/support/parse.mjs';
import {findCount} from './find.mjs';
import {nodeBounds} from './island-menu.mjs';
import {jsLiteral} from '../lib/js-literal.mjs';
import {hostPort} from './support/host-ports.mjs';
import {finishPendingSave} from './support/prefs-file.mjs';

const PORT = 8960;  // on the device
const SITE = `http://localhost:${PORT}`;
const BLOCKED = 'http://ad.doubleclick.net/ad/reader-blocked.png';
const READER = 'chrome-untrusted://blanc-reader/';
const FLAGS = '/data/local/tmp/chrome-command-line';

// A plain picture of any size, in few bytes; without a color, noise that no format can make small.
export function png(width, height, color = [128, 93, 40]) {
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from(color ?? [0]))]);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(color ? Buffer.alloc(row.length * height, row) : noise(width, height))), chunk('IEND', Buffer.alloc(0))]);
}

// Rows of random pixels, each after its filter byte (0: none).
const noise = (width, height) => {
  const rows = randomBytes((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) rows[y * (width * 3 + 1)] = 0;
  return rows;
};

const sentence = 'A lighthouse keeper writes a long letter about the weather, the ships that passed, and the '
  + 'slow work of keeping one lamp lit through a winter when nobody came to visit the island at all. ';
const paragraphs = n => `<p>${sentence.repeat(3)}</p>`.repeat(n);
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width"></head><body>${body}<footer>Only on the site itself</footer></body></html>`;
const article = page('Letters from a lighthouse', `<article><h1>Letters from a lighthouse</h1>${paragraphs(2)}
<p><a id="next" href="/second">The second letter is here</a>, <a href="javascript:window.ran=1">a script link</a> and
<a href="chrome://version/">a browser link</a>. ${sentence}</p>
<p style="display:none">HIDDEN WORDS ${sentence}</p>
<figure><img src="/lamp.png" alt="The lamp" width="600" height="300"></figure>${paragraphs(1)}
<figure><img src="${BLOCKED}" alt="The refused picture" width="600" height="300"></figure>${paragraphs(1)}
<form action="/form"><input name="card"><button>Send</button></form><iframe src="/frame"></iframe>
<p onclick="window.ran=1">${sentence}<img src="/none.png" alt="Broken" onerror="window.ran=1"></p>
<script>window.ran = 1</script>${paragraphs(8)}</article>`);
const pictures = (title, src) => page(title, `<article><h1>${title}</h1>${paragraphs(3)}${Array.from({length: 40}, (_, i) =>
  `<p>${sentence}</p><img loading="lazy" src="${src}?${i}" alt="Picture ${i}" width="400" height="300">`).join('')}</article>`);
const PAGES = {
  '/article': article,
  '/dated': page('A dated letter', `<article><h1>A dated letter</h1>${paragraphs(12)}</article>`)
    .replace('</head>', '<meta property="article:published_time" content="2026-12-25T18:00:00.173Z"></head>'),
  '/second': page('The second letter', `<article><h1>The second letter</h1>${paragraphs(12)}</article>`),
  // A header that stays at the top, with a button wide enough to be mistaken for the page's color.
  '/header': page('A page with a header', `<style>body { margin: 0 } header { position: sticky; top: 0; background: #fff; padding: 8px }
    header b { display: block; width: 80%; height: 44px; background: #c8d8f0 }</style><header><b></b></header><main>${paragraphs(9)}</main>`)
    .replace('</head>', '<meta name="theme-color" content="#052962"></head>'),
  '/slow': page('A slow picture', `<article><h1>A slow picture</h1>${paragraphs(3)}<img src="/hang.png?reader" alt="Never comes" width="600" height="300">${paragraphs(6)}</article>`),
  '/many': pictures('Forty pictures', '/big.png'),
  '/heavy': pictures('Forty heavy pictures', '/noise.png'),
  '/strict': page('A strict page', `<article><h1>A strict page</h1>${paragraphs(4)}<noscript><img src="/lamp.png"></noscript>${paragraphs(8)}</article>`),
  '/login': page('Sign in', '<h1>Sign in</h1><form><input name="user"><input type="password"><button>Go</button></form>'),
  '/sandboxed': page('Boxed in', `<article><h1>Boxed in</h1>${paragraphs(12)}</article>`),
};

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const PACKAGE = option('--package') ?? 'me.bnfy.blanc.dev';
  const apk = option('--apk'), evidence = option('--evidence'), only = option('--only');
  if (!apk || !evidence) throw Error('Usage: reader.mjs --apk <path> --evidence <dir> [--only <words>]');
  fs.mkdirSync(evidence, {recursive: true});
  const run = promisify(execFile);
  // Asynchronous, so the fixture server in this process keeps answering while adb works.
  const adb = async (...args) => (await run('adb', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000})).stdout;
  const nap = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (probe, ms = 12000) => {
    for (const end = Date.now() + ms; Date.now() < end; await nap(150)) {
      const value = await probe().catch(() => null);
      if (value) return value;
    }
    return null;
  };
  // Every window: from Android 17 a menu over the page is left out otherwise.
  const dump = async () => { await adb('shell', 'uiautomator', 'dump', '--windows', '/sdcard/blanc-ui.xml'); return adb('shell', 'cat', '/sdcard/blanc-ui.xml'); };
  const shot = name => fs.writeFileSync(path.join(evidence, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024}));
  const tapAt = (x, y) => adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)));
  const key = name => adb('shell', 'input', 'keyevent', name);
  const must = (value, problem) => { if (!value) throw Error(problem); return value; };
  // Taps a control once it's on screen, by resource id or by its words.
  const tap = async query => {
    const b = must(await until(async () => nodeBounds(await dump(), query)), `no ${query.id || query.text} on screen`);
    await tapAt((b.left + b.right) / 2, (b.top + b.bottom) / 2);
  };

  const pages = hostPort(PORT), tools = hostPort(9336);
  const served = [];
  const lamp = png(600, 300), big = png(4000, 3000), noisy = png(1200, 900, null);
  const server = http.createServer((request, response) => {
    served.push(`${request.headers.host}${request.url}`);
    const name = request.url.split('?')[0];
    if (name === '/hang.png') return;  // never answers
    const picture = {'/lamp.png': lamp, '/big.png': big, '/noise.png': noisy, '/ad/reader-blocked.png': lamp}[name];
    const html = PAGES[name];
    response.writeHead(picture || html ? 200 : 404, {
      'content-type': picture ? 'image/png' : 'text/html; charset=utf-8',
      ...(name === '/strict' && {'content-security-policy': "require-trusted-types-for 'script'"}),
      ...(name === '/sandboxed' && {'content-security-policy': 'sandbox allow-scripts allow-same-origin'}),
    });
    response.end(picture ?? html ?? '');
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(pages, '127.0.0.1', resolve); });

  const devtools = async what => (await fetch(`http://127.0.0.1:${tools}/json${what}`, {signal: AbortSignal.timeout(2000)})).json();
  // Chrome and other Blancs on a phone have DevTools too, so only ever read this app's.
  let bound = '';
  const targets = async () => {
    const pid = (await adb('shell', `pidof ${PACKAGE} || true`)).trim().split(' ')[0];
    if (!pid) return [];
    if (pid !== bound) {
      await adb('forward', `tcp:${tools}`, `localabstract:${devtoolsSocket(pid, await adb('shell', 'cat', '/proc/net/unix'))}`);
      if ((await devtools('/version'))['Android-Package'] !== PACKAGE) return [];
      bound = pid;
    }
    return devtools('');
  };
  const connections = [];
  // DevTools on the page whose address starts with `start`, or null.
  const connect = async (start, ms = 12000) => {
    const target = await until(async () => (await targets()).find(t => t.url.startsWith(start) && t.webSocketDebuggerUrl), ms);
    if (!target) return null;
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const waiting = new Map();
    let id = 0;
    ws.onmessage = event => {
      const message = JSON.parse(event.data);
      const done = waiting.get(message.id);
      if (typeof done === 'function') done(message.result ?? message);
      waiting.delete(message.id);
    };
    const evaluate = expression => new Promise((resolve, reject) => {
      const n = ++id;
      waiting.set(n, r => resolve(r.result?.value));
      setTimeout(() => { if (waiting.delete(n)) reject(Error('the page gave no answer')); }, 8000);
      ws.send(JSON.stringify({id: n, method: 'Runtime.evaluate', params: {expression, returnByValue: true, awaitPromise: true}}));
    });
    connections.push(ws);
    const crash = () => ws.send(JSON.stringify({id: ++id, method: 'Page.crash'}));
    return {evaluate, crash, close: () => ws.close()};
  };
  const readerOpen = async () => (await targets()).some(t => t.url.startsWith(READER));
  const left = async (ms = 8000) => !!await until(async () => !await readerOpen(), ms);
  const open = async (name, loaded = 'complete') => {
    await adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', SITE + name, '-p', PACKAGE);
    const site = must(await connect(SITE + name), `${name} never opened`);
    // A new tab is an empty page for a moment, and that is complete too.
    must(await until(async () => await site.evaluate(`document.readyState === '${loaded}' && location.href === ${jsLiteral(SITE + name)}`)), `${name} never loaded`);
    return site;
  };
  // One of Blanc's files on the phone. In one string: adb hands separate words to the phone's shell.
  const file = async names => (await run('adb', ['exec-out', `run-as ${PACKAGE} sh -c "cat ${names}"`],
    {encoding: 'latin1', maxBuffer: 64 * 1024 * 1024, timeout: 60000})).stdout;
  const history = () => file('app_chrome/Default/History app_chrome/Default/History-wal');
  const PREFS = `shared_prefs/${PACKAGE}_preferences.xml`;
  // Waits until the menu offers the reader, which it does once the page has loaded and been looked at.
  const offered = () => until(async () => {
    await tap({id: 'blanc_island_menu'});
    await nap(400);
    const shown = nodeBounds(await dump(), {text: 'Enter Reader Mode'});
    await key('KEYCODE_BACK');
    await nap(300);
    return shown;
  }, 20000);
  // Opens the menu and picks an entry.
  const menu = async text => { await tap({id: 'blanc_island_menu'}); await tap({text}); };
  const reading = async (title = 'Letters from a lighthouse') => {
    const reader = must(await connect(READER), 'the reader never opened');
    must(await until(async () => (await reader.evaluate("document.getElementById('title').textContent")) === title), `the reader never showed ${title}`);
    return reader;
  };
  const command = async text => {
    await tap({id: 'blanc_island_domain'});
    await until(async () => /EditText/.test(await dump()));
    await adb('shell', 'input', 'text', text);
    await key('KEYCODE_ENTER');
  };
  const statusBar = async () => Number(/statusBars[^\n]*?frame=\[0,0\]\[\d+,(\d+)\]/.exec(await adb('shell', 'dumpsys', 'window', 'displays'))?.[1] ?? 0);
  // Where an element of the reading page is on the screen.
  const onScreen = async (reader, selector) => {
    const r = await reader.evaluate(`(() => { const e = document.querySelector(${jsLiteral(selector)}); e.scrollIntoView({block: 'center'});
      const b = e.getBoundingClientRect(); return {x: b.x + Math.min(b.width / 2, 60), y: b.y + b.height / 2, d: devicePixelRatio}; })()`);
    await nap(400);
    return {x: r.x * r.d, y: r.y * r.d + await statusBar()};
  };

  // An app nobody has used, past its first-run card.
  const fresh = async () => {
    await adb('shell', 'pm', 'clear', PACKAGE);
    await adb('shell', 'monkey', '-p', PACKAGE, '-c', 'android.intent.category.LAUNCHER', '1');
    must(await until(async () => {
      const screen = await dump();
      for (const text of ['Browse without pairing', 'Continue', 'Not now']) {
        const b = nodeBounds(screen, {text});
        if (b) await tapAt((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      }
      return nodeBounds(screen, {id: 'blanc_island_domain'});
    }, 20000), 'the first-run card never went away');
  };

  // Long enough for an emulator that takes a second to call it a hold.
  const hold = ({x, y}) => adb('shell', 'input', 'swipe', ...[x, y, x, y].map(n => String(Math.round(n))), '2500');

  const results = [];
  const check = async (name, body) => {
    if (only && !only.toLowerCase().split('|').some(words => name.toLowerCase().includes(words))) return;
    let problem = null;
    // Every check starts in an app nobody has used.
    for (const ws of connections.splice(0)) ws.close();
    try { await fresh(); await body(); } catch (error) { problem = error.message; shot(`FAIL-${name.replace(/\W+/g, '-').slice(0, 50)}`); }
    results.push({case: name, problems: problem ? [problem] : []});
    console.log(`${problem ? 'FAIL' : 'pass'} ${name}${problem ? ': ' + problem : ''}`);
  };

  try {
    const flags = path.join(evidence, 'flags');
    fs.writeFileSync(flags, `_ --host-resolver-rules="MAP *.doubleclick.net 127.0.0.1:${PORT}"\n`);
    await adb('install', '-r', apk);
    await adb('push', flags, FLAGS);
    await adb('shell', 'chmod', '644', FLAGS);
    await adb('reverse', `tcp:${PORT}`, `tcp:${pages}`);
    await adb('logcat', '-c');

    await check('the menu opens an article, with nothing of the page that could run', async () => {
      const site = await open('/article');
      await site.evaluate('scrollTo(0, 600); window.marker = "still here"');
      served.length = 0;
      must(await offered(), 'the menu never offered it');
      await menu('Enter Reader Mode');
      const reader = await reading();
      const seen = await reader.evaluate(`({text: document.getElementById('article').textContent, ran: window.ran,
        bad: [...document.querySelectorAll('#article script, #article form, #article iframe, #article input, #article [onclick], #article [onerror]')].map(e => e.outerHTML),
        links: [...document.querySelectorAll('#article a')].map(a => a.getAttribute('href')), wide: document.documentElement.scrollWidth - innerWidth})`);
      must(seen.text.includes('ships that passed'), 'the article is missing');
      must(!seen.text.includes('HIDDEN WORDS'), 'it shows hidden text');
      must(!seen.ran && !seen.bad.length, `markup that can run came along: ${seen.bad}`);
      must(seen.links.every(href => href === null || /^https?:/.test(href)), `links: ${seen.links}`);
      must(seen.wide <= 0, 'it scrolls sideways');
      const pictures = must(await until(async () => {
        const p = await reader.evaluate(`({shown: [...document.querySelectorAll('#article img')].map(i => [i.alt, i.naturalWidth]), missing: [...document.querySelectorAll('.missing-image')].map(p => p.textContent)})`);
        return p.missing.includes('The refused picture') && p.shown.some(([alt, width]) => alt === 'The lamp' && width > 0) && p;
      }), 'the pictures never settled');
      must(!pictures.shown.some(([alt]) => alt === 'The refused picture'), 'the blocked picture shows');
      must(!served.some(s => s.split('/')[0] === new URL(BLOCKED).host), 'the blocked picture was asked for');
      await reader.evaluate('scrollTo(0, 0)');
      await nap(300);
      shot('1-reading');
      const screen = await dump();
      must(nodeBounds(screen, {text: 'localhost'}) || /text="localhost/.test(screen), "the Island doesn't show the article's site");
      // The compressed tree is the one TalkBack reads: without views marked as not for accessibility.
      await adb('shell', 'uiautomator', 'dump', '--compressed', '/sdcard/blanc-ui.xml');
      const spoken = await adb('shell', 'cat', '/sdcard/blanc-ui.xml');
      must(spoken.includes('Exit Reader Mode'), "TalkBack can't reach the reader");
      must(!spoken.includes('Only on the site itself'), 'TalkBack can still reach the page underneath');
      await tap({id: 'blanc_island_back'});
      must(await left(), "the Island's Back didn't leave the reader");
      const after = await site.evaluate('({marker: window.marker, y: Math.round(scrollY)})');
      must(after.marker === 'still here' && after.y === 600, `the page came back as ${JSON.stringify(after)}`);
    });

    await check('Back and the toolbar leave it, and the panel and /reader open it', async () => {
      await open('/article');
      must(await offered(), 'the menu never offered it');
      await tap({id: 'blanc_island_domain'});
      const button = must(await until(async () => /content-desc="Enter Reader Mode"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(await dump())), 'the panel has no reader button');
      shot('2-panel');
      await tapAt((+button[1] + +button[3]) / 2, (+button[2] + +button[4]) / 2);
      await reading();
      await key('KEYCODE_BACK');
      must(await left(), 'Back didn\'t leave it');
      await command('/reader');
      const reader = await reading();
      const exit = await onScreen(reader, '#exit');
      await tapAt(exit.x, exit.y);
      must(await left(), 'Exit Reader Mode didn\'t leave it');
      await command('/reader');
      await reading();
      const size = /(\d+)x(\d+)/.exec(await adb('shell', 'wm', 'size'));
      await adb('shell', 'input', 'swipe', '2', String(size[2] >> 1), String(size[1] >> 1), String(size[2] >> 1), '120');
      must(await left(), 'the back gesture didn\'t leave it');
      await menu('Enter Reader Mode');
      await reading();
      await menu('Exit Reader Mode');
      must(await left(), "the menu's Exit Reader Mode didn't leave it");
    });

    await check("Share and Copy Link give the article's own address", async () => {
      await open('/article');
      await command('/reader');
      await reading();
      await menu('Copy Link');
      await nap(9000);  // Android's own clipboard card covers the Island for a few seconds
      await tap({id: 'blanc_island_domain'});
      await until(async () => /EditText/.test(await dump()));
      await adb('shell', 'input', 'text', 'x');
      await key('KEYCODE_DEL');
      await key('KEYCODE_PASTE');
      must(await until(async () => (await dump()).includes(`text="${SITE}/article"`), 5000), 'Copy Link copied something else');
      await key('KEYCODE_BACK');
      await key('KEYCODE_BACK');
      if (!await readerOpen()) { await command('/reader'); await reading(); }
      await menu('Share');
      const sheet = must(await until(async () => {
        const top = await adb('shell', 'dumpsys', 'activity', 'activities');
        return /ResumedActivity[^\n]*(Chooser|Resolver)Activity/i.test(top) && top;
      }), 'no share sheet');
      const screen = await dump();
      shot('3-share');
      must(!/blanc-reader/.test(screen + sheet) && screen.includes('localhost'), "the sheet doesn't show the article's address");
      await key('KEYCODE_BACK');
    });

    await check('Find counts the article\'s matches', async () => {
      await open('/article');
      await command('/reader');
      const reader = await reading();
      const words = await reader.evaluate("document.body.innerText.toLowerCase().split('lighthouse').length - 1");
      await menu('Find in Page');
      await nap(500);
      await adb('shell', 'input', 'text', 'lighthouse');
      const count = must(await until(async () => findCount(await dump())), 'the find bar shows no count');
      shot('3-find');
      must(count[0] === 1 && count[1] === words, `the bar says ${count}, the page has ${words}`);
      for (let i = 2; i < 9; i++) {
        const next = /content-desc="Next match"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(await dump());
        await tapAt((+next[1] + +next[3]) / 2, (+next[2] + +next[4]) / 2);
        must(await until(async () => findCount(await dump())?.[0] === i), `it never reached match ${i}`);
      }
      const bar = nodeBounds(await dump(), {text: 'Done'});
      const scrolled = await reader.evaluate('scrollY');
      const covers = await reader.evaluate('innerHeight * devicePixelRatio') + await statusBar();
      shot('3-find-next');
      await tap({text: 'Done'});  // which leaves the match selected
      const match = must(await until(() => reader.evaluate(`(() => { const s = getSelection(); if (!s.toString()) return null;
        const b = s.getRangeAt(0).getBoundingClientRect(); return {bottom: b.bottom + scrollY, d: devicePixelRatio}; })()`)), 'the match is not selected');
      const bottom = (match.bottom - scrolled) * match.d + await statusBar();
      must(covers >= bar.bottom, `the article ends at ${Math.round(covers)} and shows the page under it above the find bar at ${bar.top}`);
      must(bottom < bar.top, `match 8 ends at ${Math.round(bottom)}, under the find bar at ${bar.top}`);
    });

    await check('a link opens in the same tab, and by touch and hold in another', async () => {
      await open('/article');
      await command('/reader');
      let reader = await reading();
      let at = await onScreen(reader, '#article a[href$="/second"]');
      await hold(at);
      const entries = must(await until(async () => { const x = await dump(); return /Open in new tab/i.test(x) && x; }), 'touch and hold shows no link menu');
      shot('4-link-menu');
      await tap({text: /text="(Open in new tab[^"]*)"/i.exec(entries)[1]});
      must(await until(async () => (await targets()).some(t => t.url === `${SITE}/second`)), 'the new tab never came');
      must(await readerOpen(), 'the reader closed');
      reader = await reading();
      at = await onScreen(reader, '#article a[href$="/second"]');
      await tapAt(at.x, at.y);
      must(await left(), 'the reader stayed over the link\'s page');
      must(await until(async () => !(await targets()).some(t => t.url === `${SITE}/article`)), 'the link opened somewhere else');
    });

    await check('a held picture offers nothing of the reader\'s own, and a preview opens over the article', async () => {
      await open('/article');
      await command('/reader');
      const reader = await reading();
      must(await until(() => reader.evaluate("document.querySelector('#article img[alt=\"The lamp\"]')?.naturalWidth")), 'the picture never came');
      let at = await onScreen(reader, '#article img[alt="The lamp"]');
      await hold(at);
      await nap(1200);
      const offered = [...(await dump()).matchAll(/text="([^"]*image[^"]*)"/gi)].map(m => m[1]);
      shot('4-picture-held');
      must(!offered.length, `it offers ${offered.join(', ')}`);
      at = await onScreen(reader, '#article a[href$="/second"]');
      await hold(at);
      await tap({text: 'Preview page'});
      await nap(2500);
      shot('4-preview');
      // The article is behind the sheet: a swipe over it doesn't move the article.
      const place = await reader.evaluate('Math.round(scrollY)');
      const [, width, height] = /(\d+)x(\d+)/.exec(await adb('shell', 'wm', 'size')).map(Number);
      const across = [width / 2, height * 0.6, width / 2, height * 0.45].map(n => String(Math.round(n)));
      await adb('shell', 'input', 'swipe', ...across, '300');
      await nap(800);
      must(await reader.evaluate('Math.round(scrollY)') === place, 'the preview is behind the article');
    });

    await check('switching tabs and back keeps it', async () => {
      await open('/article');
      await command('/reader');
      const reader = await reading();
      await reader.evaluate('scrollTo(0, 500)');
      await open('/login');
      must(await readerOpen(), 'the reader closed with its tab in the back');
      shot('5-other-tab');
      must(!/Exit Reader Mode/.test(await dump()), 'the reader covers the other tab');
      await tap({id: 'blanc_island_domain'});
      await tap({text: 'Letters from a lighthouse'});
      must(await until(async () => await reader.evaluate('document.visibilityState') === 'visible'), 'the reader never came back');
      must(await reader.evaluate('Math.round(scrollY)') === 500, 'it lost its place');
      // Back pressed the moment the panel closes can go nowhere, so wait until it's gone.
      must(await until(async () => !/EditText/.test(await dump())), 'the panel never closed');
      await key('KEYCODE_BACK');
      must(await left(), 'Back didn\'t leave it');
    });

    await check('Reload, the desktop site and a page that moves itself leave it', async () => {
      const site = await open('/article');
      for (const [what, how] of [
        ['a new address', () => site.evaluate("history.pushState({}, '', '/article?moved')")],
        ['Reload', () => menu('Reload')],
        ['Request Desktop Website', () => menu('Request Desktop Website')],
      ]) {
        await until(async () => await site.evaluate('document.readyState') === 'complete');
        await command('/reader');
        await reading();
        await how();
        must(await left(), `${what} left the reader open`);
      }
      await until(async () => await site.evaluate('document.readyState') === 'complete');
      await menu('Request Mobile Website');
    });

    await check('a page without an article says so, and a boxed-in page is left alone', async () => {
      for (const name of ['/login', '/sandboxed']) {
        await open(name);
        // A busy emulator can lose a tap, so up to three.
        let shown = null;
        for (let tries = 0; tries < 3 && !shown; tries++) {
          await tap({id: 'blanc_island_menu'});
          shown = await until(async () => /text="Share"/.test(await dump()), 6000);
        }
        must(shown, 'the menu never opened');
        must(!/Enter Reader Mode/.test(await dump()), `${name} offers the reader`);
        await key('KEYCODE_BACK');
        await command('/reader');
        must(await until(async () => /text="Reader Mode couldn’t find an article on this page\."/.test(await dump()), 6000), `${name} shows no notice`);
        must(!await readerOpen(), `${name} opened the reader`);
      }
    });

    await check('a page with strict rules for scripts can be read', async () => {
      await open('/strict');
      await command('/reader');
      const reader = await reading('A strict page');
      must((await reader.evaluate("document.getElementById('article').textContent")).includes('ships that passed'), 'the article is missing');
    });

    await check('the date under the headline reads as a date', async () => {
      await open('/dated');
      await command('/reader');
      const line = await (await reading('A dated letter')).evaluate("document.getElementById('metadata').textContent");
      must(line === 'December 25, 2026', `it says "${line}"`);
    });

    await check('the reader goes when the page under it crashes', async () => {
      const site = await open('/article');
      await command('/reader');
      await reading();
      site.crash();
      must(await left(), 'the reader stayed over a crashed page');
    });

    await check('the look is kept, in every theme, upright and turned', async () => {
      await open('/article');
      await command('/reader');
      let reader = await reading();
      const set = (id, value) => reader.evaluate(`(() => { const c = document.getElementById('${id}'); c.value = '${value}'; c.dispatchEvent(new Event('change')); })()`);
      for (const theme of ['light', 'dark', 'sepia']) {
        await set('theme', theme);
        await nap(1500);
        shot(`6-${theme}`);
        const [bar, paper] = [4, 200].map(y => rawPixel(execFileSync('adb', ['exec-out', 'screencap'], {maxBuffer: 64 * 1024 * 1024}), 600, y));
        must(bar.every((c, i) => Math.abs(c - paper[i]) < 12), `in ${theme} the status bar is ${bar} over a page of ${paper}`);
      }
      await set('size', 24);
      await set('font', 'sans');
      await nap(300);
      await reader.evaluate("document.getElementById('appearanceToggle').click()");
      await nap(400);
      shot('6-appearance');
      await key('KEYCODE_BACK');
      await left();
      await command('/reader');
      reader = await reading();
      const kept = await reader.evaluate('({...document.documentElement.dataset, size: getComputedStyle(document.documentElement).getPropertyValue("--size")})');
      const sans = await reader.evaluate(`(async () => {
        const loaded = await document.fonts.load('24px Allo');
        const selectors = ['#article p', '#fontSelected', '.font-option .font-preview[data-font="sans"]'];
        return loaded.length > 0 && selectors.every(s => getComputedStyle(document.querySelector(s)).fontFamily.includes('Allo'));
      })()`);
      must(sans, 'Reader should reopen with Allo in both the article and the Sans-serif previews');
      must(kept.theme === 'sepia' && kept.font === 'sans' && kept.size === '24px', `it came back as ${JSON.stringify(kept)}`);
      await reader.evaluate('scrollTo(0, 1e6)');
      await nap(400);
      shot('6-end');
      await adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
      await adb('shell', 'settings', 'put', 'system', 'user_rotation', '1');
      must(await until(async () => await reader.evaluate('innerWidth > innerHeight')), 'it never turned');
      await nap(800);
      shot('6-turned');
      await adb('shell', 'settings', 'put', 'system', 'user_rotation', '0');
      await until(async () => await reader.evaluate('innerWidth < innerHeight'));
    });

    await check("the status bar keeps the page's color when it's scrolled to its end", async () => {
      const [width, height] = /(\d+)x(\d+)/.exec(await adb('shell', 'wm', 'size')).slice(1).map(Number);
      const bar = async () => rawPixel((await run('adb', ['exec-out', 'screencap'], {encoding: 'buffer', maxBuffer: 64 * 1024 * 1024})).stdout, Math.round(width * 0.55), 4);
      // By touch: Android stretches a page that is flung against its end.
      const toTheEnd = async (contents, name) => {
        for (let i = 0; i < 12 && !await contents.evaluate('Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2'); i++) {
          await adb('shell', 'input', 'swipe', ...[width / 2, height * 0.8, width / 2, height * 0.2].map(n => String(Math.round(n))), '120');
          await nap(400);
        }
        for (let i = 0; i < 2; i++) {
          await adb('shell', 'input', 'swipe', ...[width / 2, height * 0.8, width / 2, height * 0.2].map(n => String(Math.round(n))), '120');
          await nap(2000);
          const color = await bar();
          must(color.every(c => c > 250), `at the end of ${name} the status bar is ${color}, not the white at its top`);
        }
      };
      await toTheEnd(await open('/header'), 'an ordinary page');
      await open('/article');
      await command('/reader');
      const reader = await reading();
      await reader.evaluate("(() => { const c = document.getElementById('theme'); c.value = 'light'; c.dispatchEvent(new Event('change')); })()");
      await nap(500);
      await toTheEnd(reader, 'an article');
      shot('6-end-by-touch');
    });

    await check('with the Island at the top, nothing is under it', async () => {
      await open('/article');
      await adb('shell', 'am', 'force-stop', PACKAGE);
      await finishPendingSave(command => adb('shell', command), PREFS, PACKAGE);
      const prefs = (await file(PREFS)).replace(/\s*<string name="blanc\.island_position">[^<]*<\/string>/, '');
      must(prefs.includes('</map>'), "Blanc's preferences weren't read");
      await adb('shell', `run-as ${PACKAGE} sh -c 'cat > ${PREFS}' <<'EOF'\n${prefs.replace('</map>', '    <string name="blanc.island_position">top</string>\n</map>')}\nEOF`);
      await open('/second');
      await command('/reader');
      const reader = await reading('The second letter');
      await nap(500);
      shot('6-top');
      const island = must(nodeBounds(await dump(), {id: 'blanc_island_domain'}), 'no Island');
      const exit = await onScreen(reader, '#exit');
      must(exit.y > island.bottom, `Exit Reader Mode is at ${Math.round(exit.y)}, under the Island, which ends at ${island.bottom}`);
      await tapAt(exit.x, exit.y);
      must(await left(), "Exit Reader Mode can't be tapped");
    });

    await check('a picture that never arrives is given up, and forty large ones stay within the limits', async () => {
      await open('/slow', 'interactive');  // its picture keeps it from finishing
      await command('/reader');
      let reader = await reading('A slow picture');
      const asked = Date.now();
      must(await until(async () => (await reader.evaluate("document.querySelector('.missing-image')?.textContent")) === 'Never comes', 14000), 'it still waits for the picture');
      must(Date.now() - asked > 4000, 'it gave up at once');
      await key('KEYCODE_BACK');
      await left();
      const before = (await adb('shell', 'pidof', PACKAGE)).trim();
      await open('/many');
      await command('/reader');
      reader = await reading('Forty pictures');
      const counts = must(await until(async () => {
        const c = await reader.evaluate("({shown: [...document.querySelectorAll('#article img')].filter(i => i.naturalWidth).length, missing: document.querySelectorAll('.missing-image').length, widest: Math.max(...[...document.querySelectorAll('#article img')].map(i => i.naturalWidth))})");
        return c.shown + c.missing === 40 && c;
      }, 60000), 'the pictures never settled');
      must(counts.shown > 0 && counts.shown <= 30 && counts.widest <= 2048, JSON.stringify(counts));
      shot('7-many');
      await key('KEYCODE_BACK');
      await left();
      await open('/heavy');
      await command('/reader');
      reader = await reading('Forty heavy pictures');
      const heavy = must(await until(async () => {
        const c = await reader.evaluate("({shown: [...document.querySelectorAll('#article img')].filter(i => i.naturalWidth).length, missing: document.querySelectorAll('.missing-image').length})");
        return c.shown + c.missing === 40 && c;
      }, 90000), 'the heavy pictures never settled');
      must(heavy.shown > 0 && heavy.shown < 30, `${heavy.shown} heavy pictures shown: 20 MB in all should stop it sooner`);
      console.log(`     heavy pictures: ${JSON.stringify(heavy)}`);
      must((await adb('shell', 'pidof', PACKAGE)).trim() === before, 'the app restarted');
    });

    await check('a private article leaves nothing behind', async () => {
      await open('/login');
      await menu('New Private Tab');
      must(await until(async () => /content-desc="Page actions, Private tab"/.test(await dump())), 'no private tab opened');
      await command(`${SITE}/article`);
      must(await until(async () => (await targets()).some(t => t.url === `${SITE}/article`)), 'the private article never opened');
      await nap(1500);
      await command('/reader');
      const reader = await reading();
      await reader.evaluate("(() => { const c = document.getElementById('theme'); c.value = 'dark'; c.dispatchEvent(new Event('change')); })()");
      await nap(500);
      const prefs = await file(PREFS);
      must(prefs.includes('</map>'), "Blanc's preferences weren't read");
      must(!/blanc.reader.appearance[^\n]*dark/.test(prefs), 'the private look was saved');
      await nap(11000);  // Chromium writes history within ten seconds
      const visits = await history();
      must(visits.includes(`${SITE}/login`), "the history file wasn't read");
      must(!visits.includes(`${SITE}/article`), 'history has the private article');
      await menu('Close Private Tab');
      must(await left(), 'the reader outlived its tab');
      await menu('New Private Tab');
      must(await until(async () => /content-desc="Page actions, Private tab"/.test(await dump())), 'no second private tab');
      await command(`${SITE}/article`);
      must(await until(async () => (await targets()).some(t => t.url === `${SITE}/article`)), 'the second private article never opened');
      await nap(1500);
      await command('/reader');
      const theme = await (await reading()).evaluate('document.documentElement.dataset.theme');
      must(theme === 'system', `the closed private tab's ${theme} look came back`);
    });

    await check('restarting brings back the page, not the reader, and history has no reader address', async () => {
      await open('/article');
      await command('/reader');
      await reading();
      await nap(11000);  // Chromium writes history within ten seconds
      await adb('shell', 'am', 'force-stop', PACKAGE);
      const visits = await history();
      must(visits.includes(`${SITE}/article`), "the history file wasn't read");
      must(!visits.includes('blanc-reader'), 'history has a reader address');
      await adb('shell', 'monkey', '-p', PACKAGE, '-c', 'android.intent.category.LAUNCHER', '1');
      must(await until(async () => (await targets()).some(t => t.url.startsWith(`${SITE}/article`)), 20000), 'the page never came back');
      await nap(1500);
      must(!await readerOpen(), 'the reader came back');
    });

    const log = await adb('logcat', '-d');
    const bad = log.split('\n').filter(l => /bad_message|Terminating renderer|FATAL EXCEPTION|Check failed|JavaScript error|Refused to|CONSOLE.*blanc-reader/.test(l));
    fs.writeFileSync(path.join(evidence, 'log.txt'), bad.join('\n') + '\n');
    results.push({case: 'the app logged no crash and no refused call', problems: bad.slice(0, 4).map(l => l.slice(31, 260))});
    console.log(bad.length ? `FAIL log: ${bad.slice(0, 4).map(l => l.slice(31, 260)).join(' | ')}` : 'pass the app logged no crash and no refused call');
  } finally {
    for (const ws of connections) ws.close();
    server.closeAllConnections();
    server.close();
    for (const undo of [['shell', 'rm', '-f', FLAGS], ['reverse', '--remove', `tcp:${PORT}`], ['forward', '--remove', `tcp:${tools}`],
      ['shell', 'settings', 'put', 'system', 'user_rotation', '0']]) await adb(...undo).catch(() => {});
    fs.writeFileSync(path.join(evidence, 'reader.json'), JSON.stringify({results, checkedAt: new Date().toISOString()}, null, 2) + '\n');
  }
  if (!results.length || results.some(r => r.problems.length)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(`Reader: ${error.stack}`); process.exitCode = 1; });
}
