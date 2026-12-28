// The protected-video notice (owner, 2026-11-16 and 2026-11-30; replacement
// spec D3/X2): a page asked for protected playback, which the fork cannot do.
// Blanc 2.0 (mode "player") offers Blanc Player: Not now, Always for the site
// (not on a shared site or without Player), and Open in Blanc Player, or Install or Get
// Blanc Player when it isn't installed. In a private tab it offers only Not
// now: Player has no private mode (owner, 2026-11-30). A beta without
// Player (mode "beta") keeps the released-Blanc notice, whose words name the
// beta and the released app apart. The host (host.js) shows this document
// under the Island and acts on its buttons; nothing here reads the page or
// takes focus. It says song, not video, when only sound was blocked
// (protected_media.inc decides).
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
  const card = document.getElementById('protectedNotice');
  let laterAction = 'later', openAction = 'open';
  const words = 'protectedMedia.' + (state.mode === 'player' ? 'player.' : '') + (state.song ? 'song.' : '');
  if (state.mode === 'player') {
    // Private tabs never offer the companion app. The older beta fallback
    // opens Blanc 1, so neither should display Player artwork.
    if (!state.privateTab) card.classList.add('player-notice');
    const stage = state.install?.stage;
    const titleKey = state.privateTab ? words + 'title'
      : stage === 'working' ? 'protectedMedia.player.installing'
      : stage === 'failed' ? 'protectedMedia.player.failed' : words + 'title';
    label(title, titleKey);
    document.title = title.textContent;
    if (state.privateTab) {
      label(body, words + 'privateBody');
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
        if (!Number.isFinite(percent) || percent < 0) {
          bar.removeAttribute('value');
          value.textContent = '';
          return;
        }
        bar.value = percent;
        value.textContent = bar.value + '%';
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
      label(body, words + 'body');
      if (state.installOffered) {
        label(open, 'protectedMedia.player.install');
        openAction = 'install';
      } else {
        label(open, state.playerInstalled ? 'protectedMedia.player.open' : 'protectedMedia.player.get');
        if (state.playerInstalled) open.classList.add('protected-play');
      }
      if (state.alwaysOffered && state.site) {
        // The site is never shortened: the buttons wrap instead.
        label(always, 'protectedMedia.player.always', { site: state.site });
        delete always.dataset.i18n;
        always.hidden = false;
        always.addEventListener('click', () => host?.protectedNotice('always'));
      }
    }
  } else {
    label(title, words + 'title');
    document.title = title.textContent;
    label(body, words + 'body');
    if (state.blancInstalled !== true) label(open, 'protectedMedia.getBlanc');
  }
  if (always.hidden) always.remove();
  later.addEventListener('click', () => host?.protectedNotice(laterAction));
  if (open.isConnected) open.addEventListener('click', () => host?.protectedNotice(openAction));
  // The frame follows the card's height both ways (the buttons may wrap): the
  // card plus its shadow gutters. In a short window the card may scroll,
  // so its viewport-relative bottom isn't a reliable size.
  const report = () => {
    const style = getComputedStyle(document.body);
    host?.protectedNoticeSize?.(card.getBoundingClientRect().height +
      parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
  };
  new ResizeObserver(report).observe(card);
  report();
})();
