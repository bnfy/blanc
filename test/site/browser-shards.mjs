import { readdirSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

// Approximate cumulative test seconds from Site run 51638789782. These
// weights are scheduling hints only. Discovery always includes new suites.
const seconds = new Map([
  ['ambassadors', 2],
  ['android-open-beta', 1],
  ['arc-switch', 8],
  ['bangs-page', 41],
  ['blanc-2', 20],
  ['blanc-2-offer', 1],
  ['changelog-products', 12],
  ['compare', 5],
  ['crawl-hygiene', 1],
  ['download', 2],
  ['feature-expansion', 35],
  ['features-bento', 44],
  ['features-motion', 54],
  ['footer', 33],
  ['glance-guide', 12],
  ['header', 31],
  ['home-hero', 48],
  ['island-guide', 9],
  ['mail-bar', 53],
  ['mail-compare', 14],
  ['mail-overview', 37],
  ['mail-reserve-banner', 13],
  ['mail-subpages', 7],
  ['mouse-gestures-guide', 7],
  ['newsletter-prompt', 8],
  ['pair-page', 1],
  ['patron', 4],
  ['player', 2],
  ['quiet-tabs-guide', 10],
  ['reopen-guide', 8],
  ['roadmap', 9],
  ['scroll-motion', 4],
  ['search-unit', 1],
  ['search', 12],
  ['shortcuts-guide', 10],
  ['site-type', 27],
  ['support-page', 11],
  ['tab-groups-guide', 8],
  ['trust', 4],
  ['vertical-tabs-guide', 9],
  ['whats-new-page', 27],
]);

export function splitSuites(files, count) {
  if (!Number.isInteger(count) || count < 1 || count > files.length) {
    throw new Error('Each browser shard needs at least one test file');
  }
  const shards = Array.from({length: count}, () => ({load: 0, files: []}));
  const weight = file => seconds.get(file.replace(/\.test\.mjs$/, '')) ?? 10;
  // Place the most expensive remaining file on the lightest runner.
  for (const file of [...files].sort().sort((a, b) => weight(b) - weight(a))) {
    const next = shards.reduce((a, b) => a.load <= b.load ? a : b);
    next.files.push(file);
    next.load += weight(file);
  }
  return shards;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [index, count] = process.argv.slice(2).map(Number);
  const files = readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.test.mjs'));
  const shard = splitSuites(files, count)[index];
  if (!shard) throw new Error('Invalid browser shard index');
  console.error(`Shard ${index + 1}/${count}: ${shard.files.length} files, weight ${shard.load}`);
  const dir = fileURLToPath(new URL('.', import.meta.url));
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=3', ...shard.files.map(f => join(dir, f))], {stdio: 'inherit'});
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
