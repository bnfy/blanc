const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const ROOT = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(ROOT,name),'utf8');
const topics = JSON.parse(read('site/src/data/guide-topics.json'));
const routes = JSON.parse(read('site/src/data/legacy-routes.json'));
const retained = topics.filter(topic => !topic.supportOnly);
test('each guide has a feature page or a direct redirect to its support topic', () => {
 assert.equal(topics.length,16);
 assert.equal(new Set(topics.map(topic=>topic.id)).size,16);
 for(const topic of topics){
  assert.ok(read(`site/src/components/guides/${topic.id}.astro`).length>1000);
  if (topic.supportOnly) {
   assert.equal(routes[`/features/${topic.id}`], `/${topic.page}#${topic.id}`);
   assert.equal(fs.existsSync(path.join(ROOT, `site/src/pages/features/${topic.id}.astro`)), false);
   continue;
  }
  const slug = topic.slug ?? topic.id;
  if (topic.slug) assert.equal(routes[`/features/${topic.id}`], `/features/${slug}`);
  assert.equal(routes[`/features/${slug}`],undefined);
  assert.ok(read(`site/src/pages/features/${slug}.astro`).includes(`path="/features/${slug}"`));
  assert.ok(read(`site/src/pages/${topic.page}.astro`).includes(`<GuideTopics page="${topic.page}"`));
 }
 assert.equal(routes['/faq'],'/support');assert.equal(routes['/how-it-works'],'/trust');
 assert.equal(routes['/private'],'/features/private-tabs');
 assert.equal(routes['/features'],undefined);
 assert.ok(read('site/src/components/GuideTopics.astro').includes('href={`/features/${topic.slug ?? topic.id}`}'));
 assert.equal(routes['/features/workspaces'], '/features/spaces');
});
test('retained feature pages preserve their search metadata, prose and anchors from the pre-revamp site', () => {
 const revision = '358cc02df00f10d184b84dbfdae6f6bfdfa6a790';
 const files = ['site/src/pages/features.astro', ...retained.map(topic => `site/src/pages/features/${topic.id}.astro`)];
 const prose = source => [...source.matchAll(/<(?:h[1-6]|p|figcaption)\b[^>]*>([\s\S]*?)<\/(?:h[1-6]|p|figcaption)>/g)].map(match => match[1].replace(/<[^>]*(?:>|$)/g, '').replace(/\s+/g, ' ').trim());
 const guides = ['island', 'shortcuts', 'mouse-gestures', 'glance', 'reopen-closed-tabs', 'tab-groups', 'vertical-tabs', 'quiet-tabs', 'start-page', 'workspaces', 'profiles', 'sync', 'ad-blocking', 'private-tabs', 'security'].map(name => JSON.parse(read('docs/website-blanc-2-' + name + '-claims.json')));
 for (const originalFile of files) {
  const before = execFileSync('git', ['show', `${revision}:${originalFile}`], {cwd: ROOT, encoding: 'utf8'});
  const approved = JSON.parse(read('docs/website-revamp-claims-v1.27.json')).retainedFeaturePages.reviewedCopyUpdates.filter(update => update.source === originalFile);
  let reviewedBefore = before;
  for (const {before: oldCopy, after: newCopy} of approved.flatMap(update => update.replacements)) {
   assert.ok(reviewedBefore.includes(oldCopy), `${originalFile}: obsolete review exception`);
   reviewedBefore = reviewedBefore.replace(oldCopy, newCopy);
  }
  // The October 13, 2026 move to blanc.day
  // (docs/superpowers/specs/2026-10-13-blanc-day-domain-design.md) is one
  // reviewed replacement of the site's own origin and contact address.
  reviewedBefore = reviewedBefore
   .replaceAll('https://blancbrowser.com', 'https://blanc.day')
   .replaceAll('support@blancbrowser.com', 'support@blanc.day');
  const guide = guides.find(review => originalFile === review.retiredFrom);
  const file = guide?.pageSource ?? originalFile;
  const after = read(file);
  for (const property of ['title', 'description', 'path']) {
   // Search metadata changes only through a recorded, reviewed copy update.
   const value = guide && property !== 'path' ? property + '="' + guide.metadata[property] + '"' : reviewedBefore.match(new RegExp(`\\b${property}=(\\{?"[^"]+"\\}?)`))[0];
   const expected = property === 'path' && guide?.pageSource
     ? value.replace(/"([^"]+)"/, (_, previous) => '"' + routes[previous] + '"') : value;
   assert.ok(after.includes(expected), `${file}: changed ${property}`);
  }
  assert.deepEqual(prose(after), guide ? guide.claims.filter(claim => claim.source === file && claim.id !== 'description' && !claim.id.startsWith('key-')).map(claim => claim.exactWording) : prose(reviewedBefore), `${file}: lost existing content outside reviewed copy corrections`);
  for (const [, id] of before.matchAll(/\bid="([^"]+)"/g)) assert.ok(after.includes(`id="${id}"`), `${file}: lost #${id}`);
  assert.match(after, /<main id="main-content"/);
 }
});
test('every consolidated destination exists and every old route has a direct 301',()=>{
 const redirects=read('site/public/_redirects');
 for(const [from,to] of Object.entries(routes)){
  const target=to.split(/[?#]/)[0];
  assert.ok(fs.existsSync(path.join(ROOT,`site/src/pages/${target==='/'?'index':target.slice(1)}.astro`)));
  assert.ok(redirects.includes(`${from} ${to} 301\n`));assert.ok(redirects.includes(`${from}/ ${to} 301\n`));
  assert.ok(!routes[target],`${from} must not create a redirect chain`);
 }
});
test('primary navigation and footer keep supporting pages and trust one click away',async()=>{
 const {browserMenu,directLinks}=await import(pathToFileURL(path.join(ROOT,'site/src/data/navigation.mjs')).href);
 assert.deepEqual([browserMenu,...directLinks].map(link=>link.label),['Browser','Privacy & Security','Support','Mail']);
 // The Browser menu keeps Download and the main feature pages one click away.
 assert.deepEqual(browserMenu.downloads.map(link=>link.label),['macOS','Windows','Linux','iPhone and iPad']);
 for(const link of browserMenu.features){const id=link.href.replace('/features/','');assert.ok(topics.some(topic=>(topic.slug ?? topic.id)===id),link.href);}
 assert.equal(browserMenu.more[0].href,'/features');
 const footer=read('site/src/components/Footer.astro');
 for(const route of ['/patron','/mail','/features','/support','/trust','/about','/media','/ambassadors','/download','/changelog','/roadmap','/privacy','/terms'])assert.ok(footer.includes(`href="${route}"`),route);
 assert.equal(browserMenu.key,'features');assert.equal(browserMenu.href,'/features');
 assert.equal(directLinks.find(link=>link.key==='privacy').href,'/trust');
 // Patron and About left the header on November 23, 2026 (owner); the footer still links both.
 assert.ok(!directLinks.some(link=>['/patron','/about'].includes(link.href)));
 assert.ok(footer.includes('href="/features/security"'));
 assert.match(footer, /Security guide/);
 assert.match(footer, /Privacy &amp; Security/);
 assert.match(footer,/data-consent-open/);assert.match(footer,/Bananify/);
 assert.match(read('site/src/components/NewsletterForm.astro'),/Updates from Blanc\./);
});
test('the header treats the built /index page as the homepage',async()=>{
 const {pagePath}=await import(pathToFileURL(path.join(ROOT,'site/src/data/navigation.mjs')).href);
 for(const pathname of ['/','/index','/index.html'])assert.equal(pagePath(pathname),'/',pathname);
 for(const pathname of ['/download','/download.html','/features/island.html'])assert.equal(pagePath(pathname),pathname.replace('.html',''),pathname);
 assert.match(read('site/src/components/Header.astro'),/const onHome = pagePath\(Astro\.url\.pathname\) === "\/";/);
});
test('immutable release note links resolve to current destinations without losing fragments',async()=>{
 const {currentWebsiteLink}=await import(pathToFileURL(path.join(ROOT,'site/src/lib/website-routes.mjs')).href);
 assert.equal(currentWebsiteLink('https://blancbrowser.com/features/security#security-audit-title'),'https://blancbrowser.com/features/security#security-audit-title');
 assert.equal(currentWebsiteLink('/features/quiet-tabs'),'/features/quiet-tabs');
 assert.equal(currentWebsiteLink('/faq#bookmark-import'),'/support#bookmark-import');
 assert.equal(currentWebsiteLink('/private'),'/features/private-tabs');
 assert.equal(currentWebsiteLink('https://github.com/bnfy/blanc/releases'),'https://github.com/bnfy/blanc/releases');
});
