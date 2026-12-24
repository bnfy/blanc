// Shared by the press gallery and the static ZIP. Mail and the Blanc 1
// archive stay separate so an editor can't pick up the wrong product.
export const logos = [
  { name: 'Blanc 2 on light', svg: '/blanc-2/Blanc-2.svg', png: '/press/blanc-2/blanc-2-ink.png' },
  { name: 'Blanc 2 on dark', svg: '/blanc-2/Blanc-2-light.svg', png: '/press/blanc-2/blanc-2-cream.png', dark: true },
];
export const icons = [
  { name: 'Ink', png: '/blanc-2/ink-dock.png' },
  { name: 'Blanc 2', png: '/blanc-2/blanc-2-dock.png' },
  { name: 'Blanc 2 Cream', png: '/blanc-2/blanc-2-cream-dock.png' },
];
export const captures = ['day', 'night'].map(mode => ({
  name: mode === 'day' ? 'Start Page by day' : 'Start Page at night',
  png: `/press/blanc-2/blanc-2-start-${mode}.png`,
  preview: `/press/blanc-2/blanc-2-start-${mode}.webp`,
}));
export const kit = '/press/blanc-2/blanc-2-media-kit.zip';
export const shortDescription = 'Blanc 2 is a free Chromium browser for Mac, Windows and Linux. It keeps tabs, search and page controls in one floating bar called the Island.';
export const longDescription = `${shortDescription} The desktop beta supports extensions from the Chrome Web Store. Blanc Blocker blocks known ads and trackers by default. Bananify, the independent studio behind Blanc, offers an optional subscription called Blanc Patron to help fund development.`;
