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
// The homepage, press previews and ZIP share the same full-resolution captures.
function screenshot(id, name, width, height, alt) {
  const path = '/press/blanc-2/blanc-2-' + id;
  return { name, width, height, alt, png: path + '.png', preview: path + '.webp' };
}

export const macCaptures = [
  screenshot('start-day', 'Mac · Start Page', 2740, 1716, 'The Liquid Glass Island above a sunlit skate park, with the orange Blancmail Ping at lower left.'),
  screenshot('start-night', 'Mac · Night', 2740, 1716, 'The dark Liquid Glass Island, a bright clock over the skate park at night and the orange Blancmail Ping at lower left.'),
];

export const mobileCaptures = {
  iphone: screenshot('iphone-start', 'iPhone · Start Page', 1320, 2868,
    'The Island sits above the clock and a skateboarder on the iPhone Start Page.'),
  island: screenshot('iphone-island', 'iPhone · Open Island', 1320, 2868,
    'The open Island shows tabs, a group and the search field above the iPhone keyboard.'),
  tabs: screenshot('android-tabs', 'Android · Tab grid', 1080, 1920,
    'Four open tabs on Android, including two pages paired in Split View.'),
  android: screenshot('android-night', 'Android · Night', 1080, 1920,
    'The dark Android Start Page with the Island below the skateboarder.'),
  ipad: screenshot('ipad-split', 'iPad · Split View', 2752, 2064,
    'Split View on iPad with a Nodding Off story on the left and the Blanc Browser website on the right.'),
};

export const captures = [...Object.values(mobileCaptures), ...macCaptures];
export const kit = '/press/blanc-2/blanc-2-media-kit.zip';
export const shortDescription = 'Blanc 2 is a free Chromium browser for Mac, Windows and Linux. It keeps tabs, search and page controls in one floating bar called the Island.';
export const longDescription = `${shortDescription} The desktop beta supports extensions from the Chrome Web Store. Blanc Blocker blocks known ads and trackers by default. Bananify, the independent studio behind Blanc, offers an optional subscription called Blanc Patron to help fund development.`;
