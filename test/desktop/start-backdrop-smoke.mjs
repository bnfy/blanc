// The Start Page's wallpaper continues behind the Island's band (ported from
// the fork's native-island-backdrop.mjs): on Sunrise and over a photo the
// band's last row and the page's first row meet without a seam; a website tab
// drops it; with vertical tabs the band paints only above the page, and the
// rail keeps its own surface. (Each reason the band stands aside is in
// test/unit/start-backdrop.test.js.)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { _electron } from 'playwright';
import poll from './support/poll.js';

const require = createRequire(import.meta.url);
const { callTestHook } = require('./support/test-hook-call.js');
const { waitForValue } = poll;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-start-backdrop-'));
const profile = path.join(root, 'profile');
const userData = `${profile}-Dev`;
fs.mkdirSync(userData);
fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({
  onboardingVersion: 1, presentationDefaultsResetVersion: 1,
  adblockEnabled: false, usagePing: false, searchSuggestions: false,
  // The launch Sunrise plays on the first Start Page; the band plays its sky.
  launchSunrise: true,
}));
const { ELECTRON_RUN_AS_NODE: ignored, ...env } = process.env;

// Mean absolute difference per channel between the band's last row and the
// page's first row, captured from the real views.
const seam = (app) => app.evaluate(async ({ BrowserWindow, webContents }) => {
  const window = BrowserWindow.getAllWindows()[0];
  const page = webContents.getAllWebContents().find((wc) => wc.getURL().startsWith('blanc://newtab/'));
  const view = window.contentView.children.find((child) => child.webContents === page);
  const bounds = view.getBounds();
  const width = Math.min(bounds.width, 900);
  const band = await window.webContents.capturePage({ x: bounds.x, y: bounds.y - 1, width, height: 1 });
  const top = await page.capturePage({ x: 0, y: 0, width, height: 1 });
  const a = band.resize({ width, height: 1 }).toBitmap();
  const b = top.resize({ width, height: 1 }).toBitmap();
  let total = 0;
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c += 1) total += Math.abs(a[i + c] - b[i + c]);
  return { mean: total / ((a.length / 4) * 3), x: bounds.x, y: bounds.y };
});
const strip = async (app) => {
  // The window's own strip document, not the overlay, a float view or Glance.
  const chrome = (await app.windows()).find((p) => p.url() === 'blanc-chrome://index/');
  return chrome.evaluate(async () => {
    const backdrop = document.getElementById('bandBackdrop');
    const r = backdrop.getBoundingClientRect();
    // Every image the band draws loads in this document (the strip runs in
    // the chrome session, which has no blanc:// handler).
    const urls = [...backdrop.querySelectorAll('.band-backdrop-box > div')]
      .flatMap((layer) => [...getComputedStyle(layer).backgroundImage.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]));
    const loads = await Promise.all(urls.map((url) => new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image.naturalWidth > 0);
      image.onerror = () => resolve(false);
      image.src = url;
    })));
    return { shown: !backdrop.hidden, left: r.left, urls, loaded: urls.length > 0 && loads.every(Boolean),
      transparent: getComputedStyle(document.getElementById('strip')).backgroundColor };
  });
};

let app;
try {
  app = await _electron.launch({
    chromiumSandbox: true,
    args: [path.resolve('.'), `--user-data-dir=${profile}`],
    env: { ...env, BLANC_TEST: '1', BLANC_TEST_UNCAUGHT_LOG: path.join(root, 'uncaught.log') },
  });
  // The band plays the launch Sunrise only for its first seconds, so watch for
  // it from the moment the window's own document exists rather than after
  // the page, the test hook and the resize below: on a slow runner those
  // took long enough that the sky had come and gone before anyone looked.
  const chrome = await waitForValue(async () => (await app.windows()).find((p) => p.url().startsWith('blanc-chrome://index')), Boolean, 'the window chrome', 15_000);
  await chrome.evaluate(() => {
    const record = () => {
      const sky = document.querySelector('#bandBackdrop .band-sunrise');
      if (window.__bandSunriseSeen || !sky || sky.hidden) return;
      window.__bandSunriseSeen = { animations: sky.getAnimations().map((a) => a.animationName).sort() };
    };
    new MutationObserver(record).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'style'] });
    record();
  });
  const page = await waitForValue(async () => (await app.windows()).find((p) => p.url() === 'blanc://newtab/'), Boolean, 'new tab');
  await page.waitForLoadState('domcontentloaded');
  await waitForValue(() => app.evaluate(() => typeof globalThis.__blancCall === 'function'), Boolean, 'the test hook');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 800));

  // The launch Sunrise: its sky plays over the band too, then goes. The band
  // shows the sky only if the page's start reaches it within 2.75 s, and on a
  // slow runner a cold launch can miss that (renderer.js paintBandSunrise
  // then keeps it hidden). If it does, play it again on a fresh Start Page,
  // with this window warm and the watcher above already in place.
  const seen = () => chrome.evaluate(() => window.__bandSunriseSeen || null);
  let sunrisePage = page;
  let replayTab = null;
  let sunrise0 = await waitForValue(seen, Boolean, 'the launch Sunrise sky over the band', 8000).catch(() => null);
  if (!sunrise0) {
    console.log('the launch Sunrise missed the band on this runner; playing it on a fresh Start Page');
    await callTestHook(app, 'setLaunchSunrise', [true]);
    const before = new Set(await app.windows());
    replayTab = await callTestHook(app, 'openTab', ['blanc://newtab/']);
    sunrisePage = await waitForValue(async () => (await app.windows()).find((p) => !before.has(p) && p.url() === 'blanc://newtab/'), Boolean, 'the fresh Start Page');
    sunrise0 = await waitForValue(seen, Boolean, 'the Sunrise sky over the band');
  }
  assert.deepEqual(sunrise0.animations, ['band-sunrise-out', 'band-sunrise-sky']);
  await sunrisePage.waitForFunction(() => !document.getElementById('launchSunrise'), null, { timeout: 10_000 });
  await waitForValue(async () => {
    const chrome = (await app.windows()).find((p) => p.url().startsWith('blanc-chrome://index'));
    return chrome.evaluate(() => document.querySelector('#bandBackdrop .band-sunrise').hidden);
  }, Boolean, 'the Sunrise sky gone from the band');
  if (replayTab) await callTestHook(app, 'closeTab', [replayTab]);

  // Sunrise: the band continues the page.
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-island-band'));
  await waitForValue(() => strip(app), (s) => s.shown && s.loaded, 'the band backdrop on Sunrise, its art loaded');
  const sunrise = await waitForValue(() => seam(app), (s) => s.mean < 6, 'no seam on Sunrise');
  console.log('sunrise seam', sunrise.mean.toFixed(2));

  // Over a photo with bands across the top edge (made by Electron itself).
  const photo = await app.evaluate(({ nativeImage }, dir) => {
    const fs = process.mainModule.require('fs');
    const path = process.mainModule.require('path');
    const w = 400, h = 300, pixels = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      pixels[i] = (x * 7) % 256; pixels[i + 1] = (x * 3 + 60) % 256; pixels[i + 2] = 180; pixels[i + 3] = 255;
    }
    const file = path.join(dir, 'stripes.jpg');
    fs.writeFileSync(file, nativeImage.createFromBitmap(pixels, { width: w, height: h }).toJPEG(95));
    return file;
  }, root);
  await callTestHook(app, 'chooseWallpaperFile', [photo]);
  await page.evaluate(() => window.bowserPages.start.chooseWallpaper());
  await page.waitForFunction(() => document.body.dataset.wallpaperPhase === 'custom');
  await waitForValue(() => strip(app), (s) => s.shown && s.loaded && s.urls.some((url) => /\/start-art\/wallpaper-[0-9a-f]{16}\.jpg$/.test(url)),
    'the band backdrop over the photo, the photo loaded');
  const overPhoto = await waitForValue(() => seam(app), (s) => s.mean < 6, 'no seam over the photo');
  console.log('photo seam', overPhoto.mean.toFixed(2));

  // Vertical tabs: the band paints above the page only, beside the rail.
  await callTestHook(app, 'setTabLayout', ['vertical']);
  const vertical = await waitForValue(() => strip(app), (s) => s.shown && s.left > 100, 'the band beside the rail');
  const verticalSeam = await waitForValue(() => seam(app), (s) => s.x > 100 && s.mean < 6, 'no seam with vertical tabs');
  assert.equal(Math.round(vertical.left), verticalSeam.x, 'the band starts where the page does');
  await callTestHook(app, 'setTabLayout', ['island']);

  // A private Start Page keeps its private theme color.
  const privateId = await callTestHook(app, 'openTab', ['blanc://newtab/?private=1', { private: true }]);
  await waitForValue(() => strip(app), (s) => !s.shown, 'no band backdrop on a private Start Page');
  await callTestHook(app, 'closeTab', [privateId]);
  await waitForValue(() => strip(app), (s) => s.shown, 'the band backdrop back after the private page');

  // A website tab drops it; coming back brings it back.
  const site = await callTestHook(app, 'openTab', ['https://example.test/']);
  await waitForValue(() => strip(app), (s) => !s.shown, 'no band backdrop over a website');
  await callTestHook(app, 'closeTab', [site]);
  await waitForValue(() => strip(app), (s) => s.shown, 'the band backdrop back on the Start Page');

  console.log('start-backdrop smoke: passed');
} finally {
  await app?.close().catch(() => {});
  fs.rmSync(root, { recursive: true, force: true });
}
