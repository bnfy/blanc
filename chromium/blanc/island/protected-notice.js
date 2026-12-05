// The protected-video notice (owner, 2026-11-16 and 2026-11-30; replacement
// spec D3/X2): a page asked for protected playback, which the fork cannot do.
// Blanc 2.0 (mode "player") offers Blanc Player: Not now, Always for the site
// (not on a shared site or without Player), and Open in Blanc Player, or Get
// Blanc Player when it isn't installed. In a private tab it offers only Not
// now: Player has no private mode (owner, 2026-11-30). A beta without
// Player (mode "beta") keeps the released-Blanc notice, whose words name the
// beta and the released app apart. The host (host.js) shows this document
// under the Island and acts on its buttons; nothing here reads the page or
// takes focus.
'use strict';
(() => {
  const host = window.parent?.BlancPrototypeHost;
  const state = host?.protectedNoticeState() ?? {};
  const t = window.blancI18n.t;
  const label = (element, key, params) => {
    element.dataset.i18n = key;
    element.textContent = params ? t(key, params) : t(key);
  };
  const open = document.getElementById('protectedOpen');
  const always = document.getElementById('protectedAlways');
  if (state.mode === 'player' && state.privateTab) {
    label(document.getElementById('protectedTitle'), 'protectedMedia.player.title');
    label(document.getElementById('protectedBody'), 'protectedMedia.player.privateBody');
    document.title = t('protectedMedia.player.title');
    open.remove();
  } else if (state.mode === 'player') {
    label(document.getElementById('protectedTitle'), 'protectedMedia.player.title');
    label(document.getElementById('protectedBody'), 'protectedMedia.player.body');
    document.title = t('protectedMedia.player.title');
    label(open, state.playerInstalled ? 'protectedMedia.player.open' : 'protectedMedia.player.get');
    if (state.alwaysOffered && state.site) {
      // The site is never shortened: the buttons wrap instead.
      label(always, 'protectedMedia.player.always', { site: state.site });
      delete always.dataset.i18n;
      always.hidden = false;
      always.addEventListener('click', () => host?.protectedNotice('always'));
    }
  } else if (state.blancInstalled !== true) {
    // With Electron Blanc absent the action is getting it.
    label(open, 'protectedMedia.getBlanc');
  }
  if (always.hidden) always.remove();
  document.getElementById('protectedLater').addEventListener('click', () => host?.protectedNotice('later'));
  if (open.isConnected) open.addEventListener('click', () => host?.protectedNotice('open'));
  // The frame follows the card's height both ways (the buttons may wrap): the
  // card's bottom plus the room left below it for its shadow. The document
  // itself never scrolls, so its scrollHeight can't tell.
  const card = document.getElementById('protectedNotice');
  const report = () => host?.protectedNoticeSize?.(
    card.getBoundingClientRect().bottom + parseFloat(getComputedStyle(document.body).paddingBottom || '0'));
  new ResizeObserver(report).observe(card);
  report();
})();
