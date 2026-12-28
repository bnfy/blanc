import assert from 'node:assert/strict';
import test from 'node:test';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';

const capture = (html, patterns) => {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }
  return '';
};

test('unknown routes return the branded noindex page with a real 404 status', async () => {
  const response = await fetch(`${baseURL}/__blanc_not_found_test__`, { redirect: 'manual' });
  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type') || '', /text\/html/);

  const html = await response.text();
  assert.match(html, /<h1\b[^>]*>\s*This page isn’t here\.\s*<\/h1>/i);
  assert.equal(capture(html, [
    /<link[^>]+rel="canonical"[^>]+href="([^"]*)"/i,
    /<link[^>]+href="([^"]*)"[^>]+rel="canonical"/i,
  ]), 'https://blanc.day/404');
  assert.match(capture(html, [
    /<meta[^>]+name="robots"[^>]+content="([^"]*)"/i,
    /<meta[^>]+content="([^"]*)"[^>]+name="robots"/i,
  ]), /\bnoindex\b/i);
  assert.match(html, /aria-label="404"/);
  assert.match(html, /href="\/features"/);
  assert.match(html, /src="\/blanc-2\/lost\.webp"/);
});

test('Blanc 2 uses Sunrise 2 for browser and home screen icons, while Blanc 1 and Blancmail keep their own mark', async () => {
  const sitemap = await (await fetch(baseURL + '/sitemap.xml')).text();
  const paths = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => new URL(match[1]).pathname);
  assert.ok(paths.includes('/') && paths.includes('/blanc-1') && paths.includes('/mail'));
  const favicons = ['/favicon.ico', '/favicon-16x16.png', '/favicon-32x32.png', '/favicon.svg'];
  const version = '?v=sunrise-2';
  const mark = await fetch(baseURL + '/favicon.svg' + version);
  assert.equal(mark.status, 200);
  assert.match(mark.headers.get('content-type'), /image\/svg\+xml/);
  const svg = await mark.text();
  assert.match(svg, /<title>Sunrise 2<\/title>/);
  assert.equal(await (await fetch(baseURL + '/blanc-2/sunrise-2.svg')).text(), svg);
  for (const size of [16, 32, 180]) {
    const path = size === 180 ? '/apple-touch-icon.png' : `/favicon-${size}x${size}.png`;
    const image = Buffer.from(await (await fetch(baseURL + path + version)).arrayBuffer());
    assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [size, size], path);
    if (size === 180) assert.equal(image[25], 2, 'opaque RGB home screen icon');
  }
  const ico = Buffer.from(await (await fetch(baseURL + '/favicon.ico')).arrayBuffer());
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 7);
  for (const path of [...paths, '/blanc-1/tour', '/404', '/pair', '/import-tabs', '/player', '/mail/keep', '/mail/keep/done', '/mail/reserve/release', '/mail/survey']) {
    const html = await (await fetch(baseURL + path)).text();
    const icons = Array.from(html.matchAll(/<link [^>]*rel="icon"[^>]*href="([^"]+)"/g), match => match[1]);
    const touch = capture(html, [/<link [^>]*rel="apple-touch-icon"[^>]*href="([^"]+)"/]);
    if (path.startsWith('/mail')) {
      assert.deepEqual(icons, ['/mail/wordmark/icon.png?v=ping'], path);
      assert.equal(touch, '/mail/wordmark/icon.png?v=ping', path);
    } else if (path === '/blanc-1' || path === '/blanc-1/tour') {
      assert.ok(icons.includes('/blanc-1/favicon.svg?v=sunrise-gold'), path);
      assert.equal(touch, '/blanc-1/apple-touch-icon.png?v=sunrise-gold', path);
    } else {
      assert.deepEqual(icons, favicons.map(name => name + version), path);
      assert.equal(touch, '/apple-touch-icon.png' + version, path);
    }
  }
});
