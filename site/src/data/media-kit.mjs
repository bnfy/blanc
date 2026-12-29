// Shared by the press gallery and the static ZIP. Mail and the Blanc 1
// archive stay separate so an editor can't pick up the wrong product.
// Open panels use a sample session. Text and controls are outlined in the
// standalone SVGs. Pinned site icons are embedded, with no external requests.
export const islands = [
  ['dark', 'Dark Island', false],
  ['light', 'Light Island', false],
  ['open-dark', 'Open Island · Dark', true],
  ['open-light', 'Open Island · Light', true],
].map(([id, name, expanded]) => ({
  name, expanded,
  dark: id.endsWith('light'),
  scale: expanded ? 6 : 4,
  width: expanded ? 3720 : 3656,
  height: expanded ? 3696 : 336,
  svg: `/press/blanc-2/blanc-2-island-${id}.svg`,
  png: `/press/blanc-2/blanc-2-island-${id}.png`,
}));

export const posters = [
  ['bmx', 'BMX', 1080, 1350],
  ['skate', 'Skateboarding', 1080, 1350],
  ['balance', 'Balancing act', 1080, 1350],
  ['pins', 'Keep it close', 2160, 2700],
  ['wide', 'Go anywhere · Wide', 1200, 630],
].map(([id, name, width, height]) => ({
  name, width, height,
  png: `/press/blanc-2/blanc-2-poster-${id}.png`,
  preview: `/press/blanc-2/blanc-2-poster-${id}.webp`,
}));

export const logos = [
  { name: 'Blanc 2 on light', svg: '/blanc-2/Blanc-2.svg', png: '/press/blanc-2/blanc-2-ink.png' },
  { name: 'Blanc 2 on dark', svg: '/blanc-2/Blanc-2-light.svg', png: '/press/blanc-2/blanc-2-cream.png', dark: true },
];
export const icons = [
  { name: 'Sunrise 2 · Light', png: '/blanc-2/sunrise-2-light.png' },
  { name: 'Sunrise 2 · Dark', png: '/blanc-2/sunrise-2-dark.png' },
  { name: 'Blanc 2', png: '/blanc-2/blanc-2-dock.png' },
  { name: 'Blanc 2 White', png: '/blanc-2/blanc-2-white-dock.png' },
];
export const captures = ['day', 'night'].map(mode => ({
  name: mode === 'day' ? 'Start Page by day' : 'Start Page at night',
  png: `/press/blanc-2/blanc-2-start-${mode}.png`,
  preview: `/press/blanc-2/blanc-2-start-${mode}.webp`,
}));
export const kit = '/press/blanc-2/blanc-2-media-kit.zip';
export const shortDescription = 'Blanc 2 is a free Chromium browser for Mac, Windows and Linux. It keeps tabs, search and page controls in one floating bar called the Island.';
export const longDescription = `${shortDescription} The desktop beta supports extensions from the Chrome Web Store. Blanc Blocker blocks known ads and trackers by default. Bananify, the independent studio behind Blanc, offers an optional subscription called Blanc Patron to help fund development.`;
