import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { publicDir } from 'astro:config/server';

// These captures keep their filenames between releases. Give each size its
// own URL so a returning browser can reuse only unchanged image bytes.
export function mailImage(path) {
  const bytes = readFileSync(new URL(path, publicDir));
  const version = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  return `/${path}?v=${version}`;
}
