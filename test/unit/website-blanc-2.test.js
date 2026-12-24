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
