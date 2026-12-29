// Check the approved S2, H3 and H4 masters independently of Electron brand assets.
//   node chromium/tools/wordmarks.mjs
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const directory = new URL('../../docs/design-system/wordmark/', import.meta.url);
const masters = ['stacked', 'horizontal', 'lettering'].flatMap(layout =>
  ['light', 'dark'].map(tone => `blanc-wordmark-${layout}-${tone}.svg`));

export function checkWordmarks(dir = directory) {
  const lock = JSON.parse(readFileSync(new URL('wordmarks.lock.json', dir), 'utf8'));
  for (const name of masters) {
    const bytes = readFileSync(new URL(name, dir));
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (lock[name] !== digest) throw new Error(`${name} SHA-256 mismatch: expected ${lock[name]}, got ${digest}`);
  }
  if (Object.keys(lock).length !== masters.length) throw new Error('Unexpected entries in wordmarks.lock.json');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  checkWordmarks();
  console.log('All six Blanc wordmarks match wordmarks.lock.json.');
}
