// Illustrative entries and artwork shared by the launch film and the Features tour.
export const installed = [
  ['Notion Web Clipper', 'notion', 'Save a page to your Notion workspace.'],
  ['Focus Timer', 'timer', 'Start a short focus session from any tab.'],
  ['Reading List', 'bookmark', 'Keep articles together for later.'],
];
export const results = [
  ['Color Picker', 'picker', 'Pick a color from a page and copy its hex value.'],
  ['Color Palette', 'palette', 'Collect colors from a page and save them as a palette.'],
  ['Contrast Check', 'contrast', 'Compare two colors to check text contrast.'],
  ['Color Notes', 'notes', 'Keep color swatches and notes together.'],
  ['Color Lens', 'lens', 'Zoom in to inspect a color on a page.'],
];
export function icon(key) {
  if (key === 'notion') return '<img class="extension-icon" src="/blanc-2/notion.so.png" alt="">';
  const art = {
    timer:
      '<rect width="48" height="48" rx="13" fill="#ff6740"/><circle cx="24" cy="26" r="14" fill="none" stroke="white" stroke-width="4"/><path d="M24 18v9l6 3M20 6h8" stroke="white" stroke-linecap="round" stroke-width="4" fill="none"/>',
    bookmark:
      '<rect width="48" height="48" rx="12" fill="#88d1a9"/><path d="M14 11h20v27l-10-7-10 7z" fill="#174c36"/>',
    picker:
      '<circle cx="24" cy="24" r="23" fill="#ffd342"/><path d="M1 24A23 23 0 0 1 24 1v23" fill="#fa6d24"/><path d="M24 24V1a23 23 0 0 1 23 23" fill="#ff4770"/><path d="M24 24h23a23 23 0 0 1-23 23" fill="#ae69fb"/><path d="M24 24v23A23 23 0 0 1 1 24" fill="#74e3ad"/><circle cx="24" cy="24" r="14" fill="white"/><path d="M28 15c5-5 10 0 5 5l-3 3 1.6 1.6-2.7 2.7-1.6-1.6-8 8-5 1 1-5 8-8-1.6-1.6 2.7-2.7L26 19Z" fill="#241d18"/>',
    palette:
      '<rect x="3" y="3" width="19" height="42" rx="6" fill="#ffd245"/><rect x="3" y="3" width="19" height="42" rx="6" fill="#ff8036" transform="rotate(38 12 36)"/><rect x="3" y="3" width="19" height="42" rx="6" fill="#f24067" transform="rotate(78 12 36)"/><circle cx="12" cy="36" r="4" fill="#ffffff"/>',
    contrast:
      '<circle cx="24" cy="24" r="22" fill="white"/><path d="M24 4a20 20 0 0 1 0 40Z" fill="#15141a"/><circle cx="24" cy="24" r="9" fill="#15141a"/><path d="M24 15a9 9 0 0 1 0 18Z" fill="white"/>',
    notes:
      '<rect x="3" y="2" width="42" height="44" rx="11" fill="#f9bd45"/><path d="M11 15h27M11 23h27M11 31h18" stroke="#382012" stroke-width="4" stroke-linecap="round"/>',
    lens: '<circle cx="20" cy="20" r="15" fill="#b1fbc8" stroke="#4ab782" stroke-width="5"/><path d="M32 32l11 11" stroke-linecap="round" stroke="#4ab782" stroke-width="8"/>',
  };
  return '<svg class="extension-icon" aria-hidden="true" viewBox="0 0 48 48">' + art[key] + '</svg>';
}
