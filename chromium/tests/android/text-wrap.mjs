// Blanc for Android's Text wrap, on the emulator: off until it's turned on in Settings, then text wraps
// to the screen after a pinch or a double tap, the reader keeps their place, and it's undone.
//
//   node chromium/tests/android/text-wrap.mjs --apk <ChromePublic.apk> --evidence <dir> [--site <address>]...
//
// With --site it also zooms into each real page and saves before and after pictures to look at.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {devtoolsSocket} from './acceptance/support/parse.mjs';
import {nodeBounds} from './island-menu.mjs';
import {jsLiteral} from '../lib/js-literal.mjs';
import {hostPort} from './support/host-ports.mjs';
import {prepareEmulator} from './support/prepare-emulator.mjs';

const PORT = 8961;  // on the device
const SITE = `http://localhost:${PORT}`;
const PACKAGE = 'me.bnfy.blanc.dev';
const SETTINGS = `${PACKAGE}/org.chromium.chrome.browser.settings.SettingsActivity`;

const sentence = 'A lighthouse keeper writes a long letter about the weather, the ships that passed, and the slow work of keeping one lamp lit. ';
const paragraphs = (n, from = 0) => Array.from({length: n}, (_, i) => `<p id="p${from + i}">${from + i}. ${sentence.repeat(3)}</p>`).join('');
const body = `<nav><a>One</a> <a>Two</a> ${'<a>Another long menu entry</a> '.repeat(6)}</nav><h1>Letters from a lighthouse, collected over one winter</h1>${paragraphs(12)}
<ul><li id="item">${sentence.repeat(2)}</li></ul><pre id="code">const lamp = keeper.light({hours: 'dusk to dawn', every: 'night'}); // one long line</pre>
<div id="more"></div>${paragraphs(20, 12)}<input id="field" style="font-size:9px">`;
const page = viewport => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Letters</title><style>pre { overflow: auto }</style>${viewport}</head><body>${body}</body></html>`;
const PAGES = {'/phone': page('<meta name="viewport" content="width=device-width">'), '/desktop': page('')};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const adb = (...args) => execFileSync('adb', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
const must = (value, problem) => { if (!value) throw Error(problem); return value; };
async function until(probe, ms = 12000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    const value = await Promise.resolve().then(probe).catch(() => null);
    if (value) return value;
  }
  return null;
}

// In the page: how its text sits on the screen.
const LOOK = `(() => {
  const v = visualViewport; let wide = 0, cut = 0, lines = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!/\\S{2}/.test(t.data) || t.parentElement.closest('pre,nav,script,style')) continue;
    const r = document.createRange(); r.selectNodeContents(t);
    for (const b of r.getClientRects()) {
      if (b.width < 2) continue; lines++; if (b.width > v.width) wide++;
      if (b.bottom > v.offsetTop && b.top < v.offsetTop + v.height && (b.left < v.offsetLeft - 1 || b.right > v.offsetLeft + v.width + 1)) cut++;
    }
  }
  return {scale: +v.scale.toFixed(2), width: Math.round(v.width), lines, wide, cut,
    marked: document.querySelectorAll('[data-blanc-text-wrap]').length, sheets: document.adoptedStyleSheets.length,
    seen: typeof blancTextWrap, menu: document.querySelector('nav')?.getBoundingClientRect().height, code: document.getElementById('code')?.getBoundingClientRect().height};
})()`;
// Watches the letter in the middle of the screen on every frame, and says how far it had moved, in
// pixels of the screen, whenever a frame came with the page's text wrapped differently. A letter picked
// before the pinch won't do: the pinch brings another line to the middle, and the text between them wraps.
const WATCH = `(() => {
  if (window.moves) return;
  window.moves = [];
  const wrapping = () => document.adoptedStyleSheets.map(s => [...s.cssRules].map(r => r.cssText).join()).join();
  const v = visualViewport;
  let last = null;
  const frame = () => {
    const now = wrapping();
    if (last && last.range && now !== last.wrapping && v.scale === last.scale)
      window.moves.push(Math.round((last.range.getBoundingClientRect().top - v.offsetTop) * v.scale - last.top));
    const c = document.caretRangeFromPoint(v.offsetLeft + v.width / 2, v.offsetTop + v.height / 2);
    let range = null;
    if (c && c.startContainer.nodeType === 3 && c.startContainer.length) {
      const at = Math.min(c.startOffset, c.startContainer.length - 1);
      range = document.createRange(); range.setStart(c.startContainer, at); range.setEnd(c.startContainer, at + 1);
    }
    last = {wrapping: now, scale: v.scale, range, top: range && (range.getBoundingClientRect().top - v.offsetTop) * v.scale};
    requestAnimationFrame(frame);
  };
  frame();
})()`;

async function main(argv) {
  const all = name => argv.flatMap((value, i) => argv[i - 1] === name ? [value] : []);
  const [apk] = all('--apk'), [evidence] = all('--evidence');
  if (!apk || !evidence) throw Error('Usage: text-wrap.mjs --apk <path> --evidence <dir> [--site <address>]...');
  fs.mkdirSync(evidence, {recursive: true});
  const tools = hostPort(9337), pages = hostPort(PORT);
  const server = http.createServer((request, response) => {
    const html = PAGES[request.url.split('?')[0]];
    response.writeHead(html ? 200 : 404, {'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'"});
    response.end(html ?? '');
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(pages, '127.0.0.1', resolve); });

  // adb is synchronous here, so the fixture answers between calls: never wait inside one.
  const dump = () => { adb('shell', 'uiautomator', 'dump', '--windows', '/sdcard/blanc-ui.xml'); return adb('shell', 'cat', '/sdcard/blanc-ui.xml'); };
  const shot = name => fs.writeFileSync(path.join(evidence, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024}));

  const connect = async start => {
    const target = must(await until(async () => {
      const pid = adb('shell', `pidof ${PACKAGE} || true`).trim().split(' ')[0];
      adb('forward', `tcp:${tools}`, `localabstract:${devtoolsSocket(pid, adb('shell', 'cat', '/proc/net/unix'))}`);
      // A request made just as the app starts can go unanswered for good.
      return (await (await fetch(`http://127.0.0.1:${tools}/json`, {signal: AbortSignal.timeout(3000)})).json()).find(t => t.type === 'page' && t.url.startsWith(start));
    }, 20000), `${start} never opened`);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const waiting = new Map();
    let id = 0;
    ws.onmessage = event => {
      const m = JSON.parse(event.data), answer = waiting.get(m.id);
      waiting.delete(m.id);
      if (typeof answer === 'function') answer(m);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const n = ++id;
      waiting.set(n, m => m.error ? reject(Error(m.error.message)) : resolve(m.result));
      setTimeout(() => { if (waiting.delete(n)) reject(Error(`${method}: no answer`)); }, 20000);
      ws.send(JSON.stringify({id: n, method, params}));
    });
    const evaluate = async expression => (await send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true})).result?.value;
    // Real touches as far as Chromium goes: they pass through its gesture detector, as fingers do.
    const pinch = async scaleFactor => {
      const at = await evaluate('({x: visualViewport.width / 2, y: visualViewport.height / 2})');
      await send('Input.synthesizePinchGesture', {x: at.x, y: at.y, scaleFactor, relativeSpeed: 600, gestureSourceType: 'touch'});
      await sleep(1200);
    };
    const doubleTap = async () => {
      const at = await evaluate("(() => { const b = document.getElementById('p3').getBoundingClientRect(), v = visualViewport; return {x: b.x + b.width / 3 - v.offsetLeft, y: b.y + b.height / 2 - v.offsetTop}; })()");
      await send('Input.synthesizeTapGesture', {x: at.x, y: at.y, duration: 40, tapCount: 2, gestureSourceType: 'touch'});
      await sleep(1500);
    };
    const tapField = async () => {
      const at = await evaluate("(() => { const b = document.getElementById('field').getBoundingClientRect(), v = visualViewport; return {x: b.x + b.width / 2 - v.offsetLeft, y: b.y + b.height / 2 - v.offsetTop}; })()");
      await send('Input.synthesizeTapGesture', {x: at.x, y: at.y, duration: 40, tapCount: 1, gestureSourceType: 'touch'});
      await sleep(2500);
    };
    return {evaluate, pinch, doubleTap, tapField, look: () => evaluate(LOOK), close: () => ws.close()};
  };
  const open = async address => {
    adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', address, '-p', PACKAGE);
    const site = await connect(address.replace(/\/$/, ''));
    must(await until(() => site.evaluate("document.readyState !== 'loading' && document.body?.innerText.length > 50")), `${address} never loaded`);
    await sleep(800);
    return site;
  };
  const setting = async on => {
    adb('shell', 'am', 'start', '-W', '-n', SETTINGS);
    await sleep(1200);
    let row = null;
    for (let turn = 0; turn < 8 && !row; turn++) {
      row = nodeBounds(dump(), {text: 'Text wrap'});
      if (!row) { adb('shell', 'input', 'swipe', '540', '1500', '540', '900', '400'); await sleep(700); }
    }
    must(row, 'Settings has no Text wrap row');
    if (row.bottom > 1900) { adb('shell', 'input', 'swipe', '540', '1500', '540', '1100', '600'); await sleep(900); row = nodeBounds(dump(), {text: 'Text wrap'}); }
    adb('shell', 'input', 'tap', String((row.left + row.right) >> 1), String((row.top + row.bottom) >> 1));
    await sleep(700);
    shot(`settings-${on ? 'on' : 'off'}`);
    const saved = adb('shell', `run-as ${PACKAGE} cat shared_prefs/${PACKAGE}_preferences.xml`);
    must(saved.includes(`name="blanc.text_wrap" value="${on}"`), `the switch didn't save ${on}`);
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    await sleep(800);
  };

  const results = [];
  const check = async (name, run) => {
    let problem = null;
    try { await run(); } catch (error) { problem = error.message; shot(`FAIL-${name.replace(/\W+/g, '-').slice(0, 50)}`); }
    results.push({case: name, problems: problem ? [problem] : []});
    console.log(`${problem ? 'FAIL' : 'pass'} ${name}${problem ? ': ' + problem : ''}`);
  };

  try {
    adb('root');
    adb('wait-for-device');
    prepareEmulator(adb);
    adb('install', '-r', apk);
    adb('shell', 'pm', 'clear', PACKAGE);
    adb('reverse', `tcp:${PORT}`, `tcp:${pages}`);
    adb('logcat', '-c');

    await check('off, a zoomed page is left as it is', async () => {
      const site = await open(`${SITE}/phone`);
      await site.pinch(2);
      const look = await site.look();
      must(look.scale > 1.5, `the pinch didn't zoom: ${JSON.stringify(look)}`);
      must(look.wide > 0 && look.marked === 0 && look.sheets === 0, `something changed: ${JSON.stringify(look)}`);
      shot('1-off');
      site.close();
    });

    await check('the switch in Settings turns it on', () => setting(true));

    await check('after a pinch, text fits the screen and the reader keeps their place', async () => {
      const site = await open(`${SITE}/phone`);
      await site.evaluate('scrollTo(0, 900)');
      if ((await site.look()).scale > 1.05) await site.pinch(0.3);
      await site.evaluate('scrollTo(0, 900)');
      const before = await site.look();
      await site.evaluate(WATCH);
      await site.pinch(1.4);
      await site.pinch(1.5);
      const look = await site.look(), moves = await site.evaluate('window.moves');
      console.log('    ', JSON.stringify({before, look, moves}));
      must(look.marked > 0 && look.wide === 0, `lines are still too wide: ${JSON.stringify(look)}`);
      must(look.cut === 0, `lines are cut off on screen: ${JSON.stringify(look)}`);
      must(moves.length >= 2 && moves.every(m => Math.abs(m) <= 3), `the reader's place moved: ${moves} px`);
      must(look.menu === before.menu && look.code === before.code, 'the menu or the code changed');
      must(look.seen === 'undefined', 'the page can see the script');
      shot('2-wrapped');

      await site.evaluate(`document.getElementById('more').innerHTML = ${jsLiteral(`<p id="late">${sentence.repeat(3)}</p>`)}`);
      must(await until(() => site.evaluate(`document.getElementById('late').getBoundingClientRect().width <= visualViewport.width`), 4000), 'text added later stayed wide');

      await site.pinch(0.2);
      const out = await site.look();
      must(out.scale < 1.05 && out.marked === 0 && out.sheets === 0, `zooming out left something: ${JSON.stringify(out)}`);
      must(!await site.evaluate(`[...document.querySelectorAll('[style]')].filter(e => e.id !== 'field').length`), 'a style was left behind');
      site.close();
    });

    // More than once: how soon the zoom starts after the taps varies, and a slow one was missed.
    for (let turn = 1; turn <= 4; turn++) await check(`a double tap on a desktop page wraps too (${turn} of 4)`, async () => {
      const site = await open(`${SITE}/desktop?tap${turn}`);
      const before = await site.look();
      await site.doubleTap();
      const look = await site.look();
      console.log('    ', JSON.stringify({before, look}));
      must(look.scale > before.scale * 1.05, `the double tap didn't zoom: ${JSON.stringify(look)}`);
      must(look.wide === 0 && look.cut === 0, `lines are too wide or cut off: ${JSON.stringify(look)}`);
      shot('3-double-tap');
      site.close();
    });

    await check('a zoom the browser makes for a form field wraps nothing', async () => {
      const site = await open(`${SITE}/desktop?field`);
      await site.evaluate("document.getElementById('field').scrollIntoView({block: 'center'})");
      const before = await site.look();
      await site.tapField();
      const look = await site.look();
      console.log('    ', JSON.stringify({before, look}));
      must(await site.evaluate("document.activeElement.id === 'field'"), "the tap didn't reach the field");
      must(look.scale > before.scale * 1.05, `the browser didn't zoom to the field: ${JSON.stringify(look)}`);
      must(look.marked === 0, `it wrapped: ${JSON.stringify(look)}`);
      adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
      site.close();
    });

    await check('turning the phone wraps to the new width', async () => {
      const site = await open(`${SITE}/phone?turn`);
      await site.evaluate('scrollTo(0, 900)');
      await site.pinch(2);
      const upright = await site.look();
      must(upright.marked > 0, 'nothing was wrapped to begin with');
      try {
        adb('shell', 'settings put system accelerometer_rotation 0; settings put system user_rotation 1');
        await sleep(2500);
        const turned = await site.look();
        console.log('    ', JSON.stringify({upright, turned}));
        shot('4-turned');
        must(turned.width !== upright.width, "the page didn't turn");
        must(turned.wide === 0 && turned.cut === 0, `lines are too wide or cut off: ${JSON.stringify(turned)}`);
      } finally { adb('shell', 'settings put system user_rotation 0'); await sleep(1500); }
      site.close();
    });

    await check('turning it off puts the page back at once', async () => {
      const site = await open(`${SITE}/desktop?off`);
      if (!(await site.look()).marked) await site.pinch(2.5);
      must((await site.look()).marked > 0, 'nothing was wrapped to begin with');
      await setting(false);
      const look = must(await until(async () => { const l = await site.look(); return l.marked === 0 && l; }, 4000), 'the page stayed wrapped');
      must(look.sheets === 0, 'the stylesheet stayed');
      site.close();
    });

    await check('going Back to a page wrapped before it was turned off unwraps it', async () => {
      await setting(true);
      let site = await open(`${SITE}/phone?back`);
      await site.evaluate("addEventListener('pageshow', event => { window.kept = event.persisted; })");
      await site.pinch(2);
      must((await site.look()).marked > 0, 'nothing was wrapped to begin with');
      await site.evaluate(`location.href = ${jsLiteral(`${SITE}/desktop?next`)}`);
      site.close();
      site = await connect(`${SITE}/desktop?next`);
      site.close();
      await setting(false);
      adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
      site = await connect(`${SITE}/phone?back`);
      const look = must(await until(async () => { const l = await site.look(); return l.marked === 0 && l; }, 5000), 'the page came back wrapped');
      // A page loaded again would pass without the fix.
      must(await site.evaluate('window.kept === true'), "the browser didn't keep the page, so this proves nothing");
      must(look.sheets === 0, 'the stylesheet stayed');
      site.close();
    });

    const sites = all('--site');
    if (sites.length) await setting(true);
    for (const [i, address] of sites.entries()) await check(`real page: ${address}`, async () => {
      const site = await open(address);
      await sleep(4000);
      await site.evaluate(`(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let longest = null;
        for (let t = walker.nextNode(); t; t = walker.nextNode())
          if (t.parentElement.closest('p,td,li,font,article') && t.parentElement.offsetHeight && t.length > (longest?.length ?? 0)) longest = t;
        longest?.parentElement.scrollIntoView({block: 'start'});
      })()`);
      await site.evaluate(WATCH);
      await sleep(500);
      shot(`site-${i}-1`);
      const before = await site.look();
      await site.pinch(before.scale < 0.9 ? 1.9 / before.scale * 0.6 : 1.8);
      const look = await site.look();
      shot(`site-${i}-2`);
      console.log('    ', JSON.stringify({before, look, moves: await site.evaluate('window.moves')}));
      site.close();
    });
    const crashes = adb('logcat', '-d', '-b', 'crash').split('\n').filter(line => line.includes(PACKAGE));
    results.push({case: 'no crash', problems: crashes.slice(0, 5)});
  } finally { server.close(); }
  fs.writeFileSync(path.join(evidence, 'text-wrap.json'), JSON.stringify({cases: results}, null, 2) + '\n');
  if (results.some(r => r.problems.length)) process.exitCode = 1;
}

if (import.meta.filename === process.argv[1]) main(process.argv.slice(2)).catch(error => { console.error(error); process.exit(1); });
