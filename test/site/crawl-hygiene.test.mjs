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

test('Blanc 2 uses the orange 2 favicon, while Blanc 1 and Blancmail keep their own mark', async () => {
  const sitemap = await (await fetch(baseURL + '/sitemap.xml')).text();
  const paths = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => new URL(match[1]).pathname);
  assert.ok(paths.includes('/') && paths.includes('/blanc-1') && paths.includes('/mail'));
  const mark = await fetch(baseURL + '/blanc-2/Paint-2.svg');
  assert.equal(mark.status, 200);
  assert.match(mark.headers.get('content-type'), /image\/svg\+xml/);
  for (const path of [...paths, '/404', '/pair', '/import-tabs', '/player', '/mail/keep', '/mail/keep/done', '/mail/reserve/release', '/mail/survey']) {
    const html = await (await fetch(baseURL + path)).text();
    const icons = Array.from(html.matchAll(/<link [^>]*rel="icon"[^>]*href="([^"]+)"/g), match => match[1]);
    if (path.startsWith('/mail')) {
      assert.deepEqual(icons, ['/mail/wordmark/icon.png?v=ping'], path);
    } else if (path === '/blanc-1') {
      assert.ok(icons.includes('/favicon.svg?v=sunrise-gold'), path);
      assert.ok(!icons.includes('/blanc-2/Paint-2.svg'), path);
    } else {
      assert.deepEqual(icons, ['/blanc-2/Paint-2.svg'], path);
    }
  }
});
