#!/usr/bin/env node
/*
 * Renders public/mail-og.png, the share card for every /mail page
 * (BaseLayout picks it for paths under /mail):
 *
 *   node scripts/render-mail-og-card.mjs
 *
 * The card follows the /mail page (owner, December 4, 2026): warm paper, the
 * Blancmail wordmark, “Coming to iPhone first”, the tagline in Allo Black as
 * the page sets its headings, the address, and mira@inbox.day's sample Inbox
 * in an iPhone frame that runs off the bottom edge. Allo is the only face, as
 * on every Blancmail surface. Fonts and images are embedded, so no network.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { SITE_ORIGIN } from '../src/lib/site-origin.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(SITE_ROOT, 'public', 'mail-og.png');
const EYEBROW = 'Coming to iPhone first';
const TAGLINE = 'A better place for your mail.';
const ADDRESS = `${new URL(SITE_ORIGIN).host}/mail`;

const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(path.join(SITE_ROOT, 'public', file)).toString('base64')}`;
const allo = dataUrl('fonts/allo/allo-variable-latin.woff2', 'font/woff2');
const wordmark = dataUrl('mail/wordmark/blancmail-wordmark-light.svg', 'image/svg+xml');
const inbox = dataUrl('mail/screens/iphone-inbox-light-640.webp', 'image/webp');

const html = `<!doctype html><html><head><style>
@font-face{font-family:'Allo';src:url(${allo}) format('woff2');font-weight:400 900}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;position:relative;overflow:hidden;font-family:'Allo';font-variation-settings:'ROND' 50;font-feature-settings:'clig' 0,'calt' 0;color:#24211f;
  background:radial-gradient(ellipse 70% 80% at 30% 0,#fff 0%,#fff0 100%),#fbf8f2}
.wordmark{position:absolute;left:72px;top:64px;width:250px;height:auto}
.eyebrow{position:absolute;left:74px;top:210px;font-size:22px;font-weight:700;color:#805d28}
h1{position:absolute;left:70px;top:252px;width:640px;font-size:84px;font-weight:900;line-height:1.02;letter-spacing:-.02em;
  font-variation-settings:'ROND' 10;font-feature-settings:'ss01','ss05','clig' 0,'calt' 0;text-wrap:balance}
.address{position:absolute;left:74px;bottom:64px;font-size:24px;font-weight:600;color:#645c51}
.phone{position:absolute;right:96px;top:60px;width:300px;padding:10px;border-radius:54px;background:#1c1a16;
  box-shadow:inset 0 0 0 1.5px #3b342d,0 40px 60px -20px #24211f59,0 12px 24px -12px #24211f40}
.phone img{display:block;width:100%;height:auto;border-radius:44px}
</style></head><body>
<img class="wordmark" src="${wordmark}" alt="">
<p class="eyebrow">${EYEBROW}</p>
<h1>${TAGLINE}</h1>
<p class="address">${ADDRESS}</p>
<div class="phone"><img src="${inbox}" alt=""></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth));
await page.screenshot({ path: OUT });
await browser.close();
console.log(`Wrote ${path.relative(SITE_ROOT, OUT)} (1200x630): ${TAGLINE}`);
