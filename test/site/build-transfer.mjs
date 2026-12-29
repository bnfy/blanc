// Upload only generated/overridden files. Each runner already has public/ at
// the same commit. The manifest describes the actual build, including dotfiles.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function digest(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function copy(source, target) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}

export function pack(site, bundle) {
  const dist = join(site, 'dist');
  const files = [];
  mkdirSync(bundle);
  for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw new Error('Unexpected build entry: ' + entry.name);
    const source = join(entry.parentPath, entry.name);
    const name = source.slice(dist.length + 1);
    const original = join(site, 'public', name);
    const hash = digest(source);
    const generated = !existsSync(original) || digest(original) !== hash;
    if (generated) copy(source, join(bundle, 'generated', name));
    files.push({ name, hash, generated });
  }
  if (!files.some(f => f.name === 'index.html')) throw new Error('Missing built homepage');
  writeFileSync(join(bundle, 'manifest.json'), JSON.stringify(files));
}

export function restore(site, bundle) {
  const files = JSON.parse(readFileSync(join(bundle, 'manifest.json'), 'utf8'));
  if (!files.some(f => f.name === 'index.html')) throw new Error('Missing built homepage');
  const dist = join(site, 'dist');
  mkdirSync(dist);
  for (const { name, hash, generated } of files) {
    if (name.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) {
      throw new Error('Invalid build path: ' + name);
    }
    const source = generated ? join(bundle, 'generated', name) : join(site, 'public', name);
    const target = join(dist, name);
    copy(source, target);
    if (digest(target) !== hash) throw new Error('Build mismatch: ' + name);
  }
}

if (import.meta.main) {
  const site = fileURLToPath(new URL('../../site/', import.meta.url));
  const [mode, path] = process.argv.slice(2);
  if (mode === 'pack') pack(site, resolve(path));
  else if (mode === 'restore') restore(site, resolve(path));
  else throw new Error('Expected pack or restore');
}
