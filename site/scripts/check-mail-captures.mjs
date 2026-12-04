#!/usr/bin/env node
// Refuses a deploy while /mail still shows an empty frame where a Blanc Mail
// capture goes (MailShot's `pending`). The page was built before the Mac and
// iPhone were recaptured (owner, December 4, 2026); CI builds it as it is,
// but a frame that says "Screenshot to come" must never reach blanc.day.
// Run by `npm run site:deploy` after the build.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const page = fileURLToPath(new URL('../dist/mail.html', import.meta.url));
const html = readFileSync(page, 'utf8');
const pending = [...html.matchAll(/aria-label="Screenshot to come: ([^"]+)"/g)].map((match) => match[1]);
if (pending.length) {
  console.error(`site/dist/mail.html still has ${pending.length} pending Blanc Mail capture(s):`);
  for (const item of pending) console.error(`  - ${item}`);
  console.error('Take the captures (docs/website-mail-redesign-2026-12-04.md) before deploying.');
  process.exit(1);
}
console.log('mail.html: every Blanc Mail capture is in place.');
