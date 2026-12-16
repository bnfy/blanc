// The protected-video notice (owner, 2026-11-16 and 2026-11-30; replacement
// spec D3/X2): a page asked for protected playback, which the fork cannot do.
// Blanc 2.0 (mode "player") offers Blanc Player: Not now, Always for the site
// (not on a shared site or without Player), and Open in Blanc Player, or Install or Get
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
  const title = document.getElementById('protectedTitle');
  const body = document.getElementById('protectedBody');
  const later = document.getElementById('protectedLater');
  let laterAction = 'later', openAction = 'open';
  if (state.mode === 'player') {
    const stage = state.install?.stage;
    const titleKey = state.privateTab ? 'protectedMedia.player.title'
      : stage === 'working' ? 'protectedMedia.player.installing'
      : stage === 'failed' ? 'protectedMedia.player.failed' : 'protectedMedia.player.title';
    label(title, titleKey);
    document.title = title.textContent;
    if (state.privateTab) {
      label(body, 'protectedMedia.player.privateBody');
      open.remove();
    } else if (stage === 'working') {
      open.remove();
      label(later, 'common.cancel');
      laterAction = 'cancel';
      delete body.dataset.i18n;
      body.classList.add('protected-progress');
      const bar = document.createElement('progress');
      bar.max = 100;
      bar.setAttribute('aria-labelledby', title.id);
      const value = document.createElement('span');
      value.setAttribute('aria-hidden', 'true');
      body.replaceChildren(bar, value);
      const update = () => {
        const percent = host.protectedNoticeState().install?.percent;
        if (!Number.isFinite(percent) || percent < 0) return;
        bar.value = percent;
        value.textContent = percent + '%';
      };
      window.addEventListener('protected-progress', update);
      update();
    } else if (stage === 'failed') {
      body.hidden = true;
      label(always, 'protectedMedia.player.retry');
      always.hidden = false;
      always.classList.add('protected-notice-primary');
      always.addEventListener('click', () => host?.protectedNotice('install'));
      open.classList.remove('protected-notice-primary');
      label(open, 'protectedMedia.player.website');
    } else {
      label(body, 'protectedMedia.player.body');
      if (state.installOffered) {
        label(open, 'protectedMedia.player.install');
        openAction = 'install';
      } else {
        label(open, state.playerInstalled ? 'protectedMedia.player.open' : 'protectedMedia.player.get');
      }
      if (state.alwaysOffered && state.site) {
        // The site is never shortened: the buttons wrap instead.
        label(always, 'protectedMedia.player.always', { site: state.site });
        delete always.dataset.i18n;
        always.hidden = false;
        always.addEventListener('click', () => host?.protectedNotice('always'));
      }
    }
  } else if (state.blancInstalled !== true) {
    label(open, 'protectedMedia.getBlanc');
  }
  if (always.hidden) always.remove();
  later.addEventListener('click', () => host?.protectedNotice(laterAction));
  if (open.isConnected) open.addEventListener('click', () => host?.protectedNotice(openAction));
  // The frame follows the card's height both ways (the buttons may wrap): the
  // card's bottom plus the room left below it for its shadow. The document
  // itself never scrolls, so its scrollHeight can't tell.
  const card = document.getElementById('protectedNotice');
  const report = () => host?.protectedNoticeSize?.(
    card.getBoundingClientRect().bottom + parseFloat(getComputedStyle(document.body).paddingBottom || '0'));
  new ResizeObserver(report).observe(card);
  report();
})();
