// node --test test/site/android-open-beta.test.mjs (after npm run site:build)
//
// Blanc for Android opened as a beta on Google Play on December 9, 2026, and
// 1.0.0 reached the production track on December 10, 2026
// (docs/website-android-1.0-2026-12-10-claims.json). The signup form at
// blanc.day/android-beta is gone; the page now links the store listing. The
// beta list itself stays until the beta ends (the newsletter Worker's
// /android-beta route, test/unit/newsletter-worker.test.js), so the privacy
// page still describes it.
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (file) => readFile(new URL(file, root), 'utf8');
const STORE = 'https://play.google.com/store/apps/details?id=me.bnfy.blanc';

test('/android-beta is a noindex page that links only to the Google Play listing', async () => {
  await assert.rejects(access(new URL('site/src/components/AndroidBetaForm.astro', root)), 'the signup form is gone');
  const html = await read('site/dist/android-beta.html');
  assert.match(html, /<meta[^>]+name="robots"[^>]+content="noindex,follow"/i);
  assert.match(html, /<link[^>]+rel="canonical"[^>]+href="https:\/\/blanc\.day\/android-beta"/i);
  assert.match(html, /Blanc for Android is on Google Play\./);
  assert.doesNotMatch(html, /open beta/);
  assert.ok(html.includes(`<a class="cta" href="${STORE}">Get it on Google Play</a>`));
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  assert.doesNotMatch(main, /<form|isn’t released/);
  assert.doesNotMatch(html, /android-beta-form/);
  assert.equal([...main.matchAll(/href="/g)].length, 1, 'the page links only to the store listing');
  const sitemap = await read('site/dist/sitemap.xml');
  assert.doesNotMatch(sitemap, /\/android-beta</);
});

test('the privacy page still describes the beta list until the beta ends', async () => {
  const privacy = await read('site/src/pages/privacy.astro');
  assert.match(privacy, /<h3 id="android-beta">Blanc for Android beta \(optional, double opt-in\)<\/h3>/);
  assert.match(privacy, /Until Blanc for Android opened as a beta on Google Play on December 9, 2026/);
  assert.match(privacy, /does not subscribe you to the newsletter or the Blancmail waitlist/);
  assert.match(privacy, /we delete the whole beta list and those notices/);
  assert.match(privacy, /Google Play receives the addresses of confirmed Android beta testers/);
});

test('the Download page has an Android tab that leads only to the Google Play listing', async () => {
  const { detectSystem } = await import('../../site/src/scripts/download-switcher.js');
  const page = await read('site/src/pages/download.astro');
  assert.match(page, /<input class="dl-radio" type="radio" name="dl-os" id="dl-os-android" value="android" \/>/);
  assert.match(page, /<label for="dl-os-android"><PlatformLogo platform="android" \/>Android<\/label>/);
  const panel = page.match(/<div class="dl-panel" data-os="android" id="android">([\s\S]*?)\n        <\/div>/)?.[1] ?? '';
  assert.match(panel, /<a class="dl-button" href=\{androidStoreUrl\} target="_blank" rel="noopener">Get it on Google Play<\/a>/);
  assert.equal([...panel.matchAll(/href=/g)].length, 1, 'the panel links only to the store listing');
  assert.match(panel, /<p class="dl-meta">Android 10 or later<\/p>/);
  assert.doesNotMatch(page, /id="beta-android"/, 'no Android row in the Betas panel');
  assert.doesNotMatch(page, /href="\/android-beta"/);
  const html = await read('site/dist/download.html');
  assert.ok(html.includes(`href="${STORE}"`), 'the built page links the listing');
  assert.equal(detectSystem('Mozilla/5.0 (Linux; Android 15; Pixel 9)'), 'android');
  assert.equal(detectSystem('Mozilla/5.0 (X11; Linux x86_64)'), 'linux');
  const logo = await read('site/public/revamp/android.svg');
  assert.match(logo, /Font Awesome Free 6\.7\.2 .*Icons: CC BY 4\.0/, 'the icon keeps its attribution, like the other platform logos');
});
