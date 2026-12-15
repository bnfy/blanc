import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright';
import poll from './support/poll.js';
import testHookCall from './support/test-hook-call.js';

// The Island's finished-download button clears by itself (owner, 2026-12-14:
// it shouldn't need a click). A real download lands from a real click, the
// button holds full ("Download complete") through the check and a few
// seconds more, then fades out and hides with nothing clicked, and main no
// longer counts the download as unseen.

const { waitForValue } = poll;
const { callTestHook } = testHookCall;
const repo = path.resolve('.');
const { ELECTRON_RUN_AS_NODE: ignored, ...env } = process.env;

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-download-clears-'));
const downloadsDir = path.join(root, 'Downloads');
fs.mkdirSync(downloadsDir);
const userData = path.join(root, 'profile');
fs.mkdirSync(`${userData}-Dev`, { recursive: true });
fs.writeFileSync(path.join(`${userData}-Dev`, 'settings.json'), JSON.stringify({
  onboardingVersion: 1, adblockEnabled: false, usagePing: false, searchSuggestions: false,
}));

const server = http.createServer((request, response) => {
  if (request.url === '/report.txt') {
    response.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment; filename="report.txt"',
    });
    response.end('a finished download\n');
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end('<!doctype html><title>files</title>'
    + '<a id="dl" href="/report.txt" style="display:inline-block;padding:20px">report</a>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const pageUrl = `http://127.0.0.1:${server.address().port}/`;

let app;
try {
  app = await _electron.launch({
    chromiumSandbox: true,
    args: [repo, `--user-data-dir=${userData}`],
    env: { ...env, BLANC_TEST: '1' },
  });
  await app.firstWindow();
  await waitForValue(() => callTestHook(app, 'startupReady'), Boolean, 'startup', 30_000);
  await app.evaluate(({ app: electronApp }, dir) => electronApp.setPath('downloads', dir), downloadsDir);

  // The button as the strip draws it.
  const button = () => app.evaluate(({ webContents }) => {
    const strip = webContents.getAllWebContents().find((wc) => wc.getURL() === 'blanc-chrome://index/');
    return strip?.executeJavaScript(`(() => {
      const b = document.querySelector('.pill-download');
      return b && { hidden: b.hidden, done: b.classList.contains('dl-done'),
        leaving: b.classList.contains('dl-leaving'), label: b.getAttribute('aria-label') };
    })()`);
  });
  assert.equal((await waitForValue(button, Boolean, 'the strip', 15_000)).hidden, true, 'no downloads button before a download');

  const tabId = await callTestHook(app, 'openTab', [pageUrl]);
  const wcId = await waitForValue(() => callTestHook(app, 'tabWebContentsId', [tabId]), Boolean, 'the tab', 15_000);
  const point = await waitForValue(() => app.evaluate(({ webContents }, id) => webContents.fromId(id)?.executeJavaScript(
    '(() => { const e = document.getElementById("dl"); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()',
  ), wcId), Boolean, 'the page', 15_000);
  // A real click, so the download saves without asking.
  await app.evaluate(({ webContents }, [id, at]) => {
    const wc = webContents.fromId(id);
    wc.sendInputEvent({ type: 'mouseDown', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: at.x, y: at.y, button: 'left', clickCount: 1 });
  }, [wcId, point]);

  const held = await waitForValue(button, (b) => b && !b.hidden && b.done, 'the button held full', 15_000);
  const heldAt = Date.now();
  assert.ok(fs.readdirSync(downloadsDir).includes('report.txt'), 'the file downloaded');

  // Still there a few seconds on: it clears, it doesn't vanish.
  await new Promise((resolve) => setTimeout(resolve, 5000));
  const later = await button();
  assert.ok(later && !later.hidden && later.done, `still held five seconds on: ${JSON.stringify(later)}`);

  await waitForValue(button, (b) => b?.hidden === true, 'the button to clear by itself', 12_000);
  const clearedAfter = Date.now() - heldAt;
  assert.ok(clearedAfter >= 7000 && clearedAfter <= 12_000, `cleared ${clearedAfter} ms after it held`);
  // Hidden because main no longer counts the download as unseen, not because
  // the strip was told nothing: the held state has gone with it.
  assert.equal((await button()).done, false, 'the finished download no longer counts as unseen');
  console.log(`download button clears: held "${held.label}", cleared by itself ${(clearedAfter / 1000).toFixed(1)} s later`);
} finally {
  await app?.close().catch(() => {});
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
}
