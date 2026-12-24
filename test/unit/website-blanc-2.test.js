const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const ledger = require('../../docs/website-blanc-2-preview-claims.json');

test('Blanc 2 homepage copy matches the reviewed release and launch claims', () => {
  const home = fs.readFileSync(path.join(root, ledger.source), 'utf8');
  assert.match(home, /<Blanc2Footer home \/>/);
  const page = home + fs.readFileSync(path.join(root, 'site/src/components/Blanc2Footer.astro'), 'utf8');
  const wording = new Set(ledger.claims.map(claim => claim.exactWording));
  const visibleText = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ \./g, '.').trim();
  const text = visibleText(page);
  for (const [_, paragraph] of page.matchAll(/<p>(.*?)<\/p>/gs)) {
    assert.ok(wording.has(visibleText(paragraph)), visibleText(paragraph));
  }
  for (const claim of ledger.claims) {
    if (claim.exactWording !== 'Full Chromium. Late January.') {
      assert.ok(text.includes(claim.exactWording), claim.exactWording);
    }
    assert.ok(['verified', 'qualified', 'aspirational'].includes(claim.verdict));
    assert.ok(claim.qualification && claim.evidence.length);
    for (const file of claim.evidence.filter(item => /^(docs|site|cloudflare)\//.test(item))) {
      assert.ok(fs.existsSync(path.join(root, file)), file);
    }
  }
});

test('Features tour copy is backed by the desktop beta and separates the older demos', () => {
  const tour = require('../../docs/website-blanc-2-features-claims.json');
  const source = fs.readFileSync(path.join(root, tour.source), 'utf8');
  const page = fs.readFileSync(path.join(root, 'site/src/pages/features.astro'), 'utf8');
  const copy = Array.from(source.matchAll(/copy: '(.+)',/g), match => match[1]);
  assert.equal(copy.length, 3);
  assert.deepEqual(copy, tour.claims.filter(c => c.subject === 'Blanc 2 desktop beta').map(c => c.exactWording));
  assert.ok(source.includes('For Blanc 2, see The Island, Keyboard shortcuts & commands, Mouse gestures, Glance, Tab groups, Vertical tabs, Quiet Tabs, Reopen closed tabs, Start Page, Spaces, Profiles, and Sync. The other guides cover Blanc 1.'));
  for (const claim of tour.claims) {
    assert.ok((source + page).includes(claim.exactWording));
    assert.ok(claim.evidence.length && claim.qualification);
    assert.ok(['verified', 'qualified'].includes(claim.verdict));
  }
});
