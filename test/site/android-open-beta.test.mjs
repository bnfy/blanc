// node --test test/site/android-open-beta.test.mjs (after npm run site:build)
//
// Blanc for Android opened as a beta on Google Play on December 9, 2026, and
// 1.0.0 reached the production track on December 10, 2026
// (docs/website-android-1.0-2026-12-10-claims.json). The signup form at
// blanc.day/android-beta is gone; old links open the Android download tab. The
// former list keeps its original removal links.
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (file) => readFile(new URL(file, root), 'utf8');
const STORE = 'https://play.google.com/store/apps/details?id=me.bnfy.blanc';

test('/android-beta has a noindex fallback to the Android tab on Download', async () => {
  await assert.rejects(access(new URL('site/src/components/AndroidBetaForm.astro', root)), 'the signup form is gone');
  const html = await read('site/dist/android-beta.html');
  assert.match(html, /<meta[^>]+name="robots"[^>]+content="noindex,follow"/i);
  assert.match(html, /<link[^>]+rel="canonical"[^>]+href="https:\/\/blanc\.day\/download"/i);
  assert.ok(html.includes('content="0;url=/download#android"'));
  assert.ok(html.includes('href="/download#android"'));
  assert.doesNotMatch(html, /<form|android-beta-form/);
  const index = JSON.parse(await read('site/dist/search-index.json'));
  assert.ok(index.some(doc => doc.url === '/download'));
  assert.ok(!index.some(doc => doc.url === '/android-beta'));
  const sitemap = await read('site/dist/sitemap.xml');
  assert.doesNotMatch(sitemap, /\/android-beta</);
});

test('both waitlists are closed and the old privacy links explain removal', async () => {
  const privacy = await read('site/dist/privacy.html');
  for (const [id, title, page, anchor] of [
    ['android-beta', 'Blanc for Android beta list', 'download', 'android'],
    ['mail-waitlist', 'Blancmail waitlist', 'mail', 'mac'],
  ]) {
    const section = privacy.split('id="' + id + '">')[1]?.split(/<h[23]/)[0] ?? '';
    assert.ok(section.startsWith(title + ' (closed)'));
    assert.ok(section.includes('href="/' + page + '#' + anchor + '"'));
    assert.match(section, /no longer accept signups or confirmations/);
    assert.match(section, /newsletter/);
    assert.match(section, /removal link/);
    assert.match(section, /mailto:support@blanc.day/);
    assert.doesNotMatch(await read('site/dist/' + page + '.html'), /data-mail-waitlist|android-beta-form|workers\.dev\/(?:mail-waitlist|android-beta)/);
  }
  assert.match(privacy, /Google Play received the addresses of Android beta testers/);
  assert.match(privacy, /also remove you from the Google Play tester list/);
  assert.match(privacy, /delete the lists and signup notices/);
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
