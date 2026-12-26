#!/usr/bin/env node
/*
 * Renders public/mail-og.png, the share card for every /mail page
 * (BaseLayout picks it for paths under /mail):
 *
 *   node scripts/render-mail-og-card.mjs
 *
 * The card pairs the Blancmail wordmark and headline with the current iPhone
 * inbox on warm paper. Allo Black matches the headings on /mail.
 * All fonts and images are embedded for offline rendering.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { SITE_ORIGIN } from '../src/lib/site-origin.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(SITE_ROOT, 'public', 'mail-og.png');
const EYEBROW = 'Blancmail Beta';
const HEADLINE = 'Private email for Mac and iPhone.';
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
.eyebrow{position:absolute;left:74px;top:179px;font-size:22px;font-weight:700;color:#805d28}
h1{position:absolute;left:70px;top:223px;width:650px;font-size:80px;font-weight:900;line-height:1.02;letter-spacing:-.02em;
  font-variation-settings:'ROND' 10;font-feature-settings:'ss01','ss05','clig' 0,'calt' 0;text-wrap:balance}
.address{position:absolute;left:74px;bottom:64px;font-size:24px;font-weight:600;color:#645c51}
.phone{position:absolute;right:114px;top:50%;transform:translateY(-50%);width:264px;padding:9px;border-radius:48px;background:#1c1a16;
  box-shadow:inset 0 0 0 1.5px #3b342d,0 40px 60px -20px #24211f59,0 12px 24px -12px #24211f40}
.phone img{display:block;width:100%;height:auto;border-radius:39px}
</style></head><body>
<img class="wordmark" src="${wordmark}" alt="">
<p class="eyebrow">${EYEBROW}</p>
<h1>${HEADLINE}</h1>
<p class="address">${ADDRESS}</p>
<div class="phone"><img src="${inbox}" alt=""></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth));
const phone = await page.locator('.phone').boundingBox();
if (!phone || phone.y < 0 || phone.y + phone.height > 630) throw new Error('Keep the entire Ink tab bar in the share card');
await page.screenshot({ path: OUT });
await browser.close();
console.log(`Wrote ${path.relative(SITE_ROOT, OUT)} (1200x630): ${HEADLINE}`);
