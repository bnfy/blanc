// Native browser snapshots only: Chromium has already decoded and rasterized
// every admitted icon to 32px PNG. Never fetch or decode a renderer's source in
// this runner. Android's phone.setTabs comes here too: its icons are 32px PNGs
// from Chromium's local favicon database (blanc/android/browser/sync_bridge.cc).
const model = __require('src/main/tabicons-model.js');
const tabsync = __require('src/main/tabsync.js');
const icons = __require('src/main/tabicons.js');
const sync = __require('src/main/sync.js');
let snapshot = {tabList: [], groups: []};
let trusted = new Set();
const empty = () => ({isEmpty: () => true});
// Shipping's icon-square still enforces its export budget. This narrow adapter
// represents only bytes in the current browser-owned raster snapshot; it is
// neither an image decoder nor a general nativeImage implementation.
__require('shim:electron').nativeImage.createFromBuffer = bytes => {
  const data = `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
  if (!trusted.has(data)) return empty();
  const image = {isEmpty: () => false, getSize: () => ({width: 32, height: 32}),
    resize: size => size.width === 32 && size.height === 32 ? image : empty(),
    toPNG: () => Buffer.from(bytes)};
  return image;
};
tabsync.setSnapshotProvider(() => snapshot);
icons.setSnapshotProvider(() => snapshot);
// Shipping's main process asks for a tab's icon as the page reports it. Here the
// whole list arrives at once, so each page is asked about in turn (the capture
// queue is bounded), until a newer list takes over. An unchanged icon uploads nothing.
// Icons are kept by address and a tab without one drops it, so a page open twice is
// asked about once, for a tab that has its icon.
const capture = async () => {
  const current = snapshot, pages = new Map();
  for (const tab of current.tabList) if (!pages.get(tab.url)?.favicon) pages.set(tab.url, tab);
  for (const tab of pages.values()) {
    if (snapshot !== current) return;
    await sync.captureTabIcon(tab);
  }
};
module.exports = (tabs, groups) => {
  if (!Array.isArray(tabs) || !Array.isArray(groups)) throw Error('invalid-desktop-tabs');
  trusted = new Set();
  snapshot = {groups, tabList: tabs.filter(tab => tab && !tab.private && !tab.inheritsDocumentPolicy).map(tab => {
    let favicon = model.validIconData(tab.favicon);
    if (favicon && (Buffer.from(favicon.slice('data:image/png;base64,'.length), 'base64').readUInt32BE(16) !== 32 || trusted.size >= 256)) favicon = null;
    if (favicon) trusted.add(favicon);
    return {...tab, favicon};
  })};
  tabsync.noteTabsChanged();
  sync.setTabStateReady(true);
  capture().catch(() => {});
};
