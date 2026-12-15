// Blanc 2.0's Island stylesheet as one string, for the site's replicas.
// The fork's styles.css imports its type and appearance layers, and the
// appearance layer imports the generated eight-theme palette; the Island's
// documents then load prototype.css after it. A replica's shadow root can't
// follow those links, so they are inlined in the order the app loads them. Build-time only: nothing here runs in the app.
//
// The app names its face "Allo"; the Mail pages declare their own "Allo", so
// the replicas use the app's own file under "Blanc App Allo" (declared by
// BaseLayout.astro and the replica components).
export const REPLICA_FONT_FAMILY = 'Blanc App Allo';

const IMPORT = /^@import\s+"([^"]+)"[^;]*;\s*$/gm;
// The relative url() would resolve against the site's page, not the app's
// folder, so the replicas declare the face themselves.
const FONT_FACE = /@font-face\s*\{[^}]*\}/g;

export function forkIslandStyles({ styles, typography, appearance, palette, prototype }) {
  for (const [name, text] of Object.entries({ styles, typography, appearance, palette, prototype }))
    if (typeof text !== 'string' || !text.trim()) throw new Error(`Missing fork Island stylesheet: ${name}`);
  const imported = [...styles.matchAll(IMPORT)].map(([, path]) => path);
  if (imported.join() !== 'pages/typography.css,pages/appearance.css')
    throw new Error(`The fork Island's imports changed: ${imported.join(', ')}`);
  if (![...appearance.matchAll(IMPORT)].some(([, path]) => path === 'visual-themes.css'))
    throw new Error('The fork Island no longer imports its theme palette');
  const type = typography.replace(FONT_FACE, '');
  if (!type.includes('--font-text: "Allo",')) throw new Error('The fork Island no longer sets Allo first');
  return [
    palette,
    type.replace('--font-text: "Allo",', `--font-text: "${REPLICA_FONT_FAMILY}",`),
    appearance.replace(IMPORT, ''),
    styles.replace(IMPORT, ''),
    prototype,
  ].join('\n');
}

// The fork's English interface strings (chromium/blanc/island/strings.js, the
// catalog its Island and pages load), in copy/messages/en.json's shape
// ({key: {message}}) so the replica builder reads either.
// The native Extensions button's glyph: the Hairline icon the fork maps
// Chromium's chrome_extension.icon to (hairline-map.json), on the 16 grid.
export function forkExtensionsIcon({ map, icons }) {
  const name = map?.native?.icons?.['components/vector_icons/chrome_extension.icon'];
  const paths = icons?.icons?.[name]?.o16;
  if (!paths) throw new Error('Missing native Extensions icon');
  return `<svg data-hl="16" viewBox="0 0 16 16" aria-hidden="true">${paths}</svg>`;
}

export function forkIslandMessages(source) {
  const root = { navigator: { languages: ['en'], language: 'en-US' }, __blancUiLanguage: 'en' };
  new Function('globalThis', 'self', 'window', source).call(root, root, root, root);
  const strings = root.blancStrings;
  if (strings?.locale !== 'en' || !strings.messages || typeof strings.messages !== 'object') throw new Error('Missing fork Island strings');
  return Object.fromEntries(Object.entries(strings.messages).map(([key, message]) => [key, { message }]));
}
