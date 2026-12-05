'use strict';

// Blanc Player's recent-sites window (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md): the
// sites Player has played, newest first; a row opens its site, ✕ removes it
// from the list (its sign-ins stay). Reads only through bowserPages.playerHome.
(() => {
  const api = window.bowserPages?.playerHome;
  if (!api) return;
  const t = (key, params) => window.blancI18n.t(key, params);
  const list = document.getElementById('sites');
  const empty = document.getElementById('empty');
  const openBlanc = document.getElementById('openBlanc');

  function row(site) {
    const item = document.createElement('li');
    item.className = 'player-home-row';
    item.dataset.site = site.site;
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'player-home-open';
    const initial = document.createElement('span');
    initial.className = 'player-home-initial';
    initial.setAttribute('aria-hidden', 'true');
    initial.textContent = site.site.charAt(0).toUpperCase();
    const name = document.createElement('span');
    name.className = 'player-home-name';
    name.textContent = site.title;
    const host = document.createElement('span');
    host.className = 'player-home-host';
    host.textContent = site.host;
    open.append(initial, name, host);
    open.addEventListener('click', () => { void api.open(site.site); });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'player-home-remove';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', t('player.home.remove', { site: site.site }));
    remove.addEventListener('click', async () => {
      await api.remove(site.site);
      await render();
    });
    item.append(open, remove);
    return item;
  }

  async function render() {
    const { sites = [], blancAvailable = false } = (await api.list()) ?? {};
    list.replaceChildren(...sites.map(row));
    list.hidden = sites.length === 0;
    empty.hidden = sites.length > 0;
    openBlanc.hidden = !blancAvailable;
  }

  openBlanc.addEventListener('click', () => { void api.openBlanc(); });
  window.addEventListener('focus', () => { void render(); });
  void render();
})();
