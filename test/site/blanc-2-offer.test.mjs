// node --test test/site/blanc-2-offer.test.mjs
//
// Blanc 1 reads /updates/blanc-2/<platform>.json to learn whether to offer
// Blanc 2. Pausing the move means changing that file, so it must not be cached
// for longer than five minutes.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Blanc 2 offers are served as JSON and can change within five minutes', async () => {
  const headers = await readFile(new URL('../../site/public/_headers', import.meta.url), 'utf8');
  const block = headers.split(/\n(?=\S)/).find((part) => part.startsWith('/updates/blanc-2/*\n'));
  assert.ok(block, '_headers has a rule for the offers');
  assert.match(block, /^ {2}Content-Type: application\/json$/m);
  assert.match(block, /^ {2}Cache-Control: public, max-age=300, must-revalidate$/m);
});
