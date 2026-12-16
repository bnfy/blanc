'use strict';

// Blanc Player's Settings (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md):
// Sites (clear a site's data), Blocking (on or off, the sites allowed to
// show ads), Permissions, 1Password, Language and About. Main accepts only
// Player's own keys from this page (player-surface.js playerSettingsPatch).
(() => {
  const pages = window.bowserPages;
  if (!pages?.playerSettings) return;
  const t = (key, params) => window.blancI18n.t(key, params);
  const $ = (id) => document.getElementById(id);

  function emptyRow(key) {
    const item = document.createElement('li');
    item.className = 'player-settings-empty';
    item.textContent = t(key);
    return item;
  }

  function row(label, detail, buttonLabel, onClick) {
    const item = document.createElement('li');
    item.className = 'player-settings-row';
    const text = document.createElement('span');
    text.className = 'player-settings-row-text';
    text.textContent = label;
    item.append(text);
    if (detail) {
      const small = document.createElement('span');
      small.className = 'player-settings-row-detail';
      small.textContent = detail;
      item.append(small);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'player-settings-button';
    button.textContent = buttonLabel;
    button.addEventListener('click', () => onClick(button));
    item.append(button);
    return item;
  }

  async function renderSites() {
    const sites = (await pages.playerSettings.sites()) ?? [];
    const list = $('sites');
    list.replaceChildren(...(sites.length ? sites.map((site) => row(site.title, site.host, t('player.settings.clearData'), async (button) => {
      button.disabled = true;
      await pages.playerSettings.clearSiteData(site.site);
      button.textContent = t('player.settings.cleared');
    })) : [emptyRow('player.settings.noSites')]));
    list.querySelectorAll('.player-settings-row').forEach((item, index) => { item.dataset.site = sites[index].site; });
  }

  async function renderBlocking(current) {
    $('adblockEnabled').checked = current.adblockEnabled !== false;
    const hosts = Array.isArray(current.adblockExceptions) ? current.adblockExceptions : [];
    $('allowedSites').replaceChildren(...(hosts.length ? hosts.map((host) => row(host, null, t('settings.remove'), async () => {
      const next = await pages.settings.set({ adblockExceptions: hosts.filter((entry) => entry !== host) });
      await renderBlocking(next);
    })) : [emptyRow('player.settings.noneAllowed')]));
  }

  async function renderPermissions() {
    const decisions = (await pages.permissions.list()) ?? {};
    const keys = Object.keys(decisions).sort();
    $('permissions').replaceChildren(...(keys.length ? keys.map((key) => {
      const [origin, permission] = key.split('|');
      return row(origin, permission, t('settings.remove'), async () => {
        await pages.permissions.remove(key);
        await renderPermissions();
      });
    }) : [emptyRow('player.settings.noneAllowed')]));
  }

  function renderLanguage(languages, setting) {
    const select = $('language');
    const system = document.createElement('option');
    system.value = 'system';
    const systemName = (languages.options ?? []).find(({ code }) => code === languages.system)?.endonym ?? languages.system ?? '';
    system.textContent = t('settings.language.system', { language: systemName });
    select.replaceChildren(system, ...(languages.options ?? []).map(({ code, endonym }) => {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = endonym;
      return option;
    }));
    select.value = setting ?? 'system';
    select.addEventListener('change', () => { void pages.settings.language(select.value, false); });
  }

  async function render() {
    const data = await pages.settings.get();
    const current = data.settings ?? {};
    await renderSites();
    await renderBlocking(current);
    await renderPermissions();
    $('sectionOnePassword').hidden = data.onePasswordAvailable !== true;
    $('onePasswordEnabled').checked = current.onePasswordEnabled === true;
    $('onePasswordAccount').value = current.onePasswordAccount ?? '';
    renderLanguage(data.languages ?? {}, current.uiLanguage);
    $('version').textContent = t('player.settings.version', { version: data.appInfo?.blancVersion ?? '' });
  }

  $('adblockEnabled').addEventListener('change', async (event) => {
    await renderBlocking(await pages.settings.set({ adblockEnabled: event.target.checked }));
  });
  $('onePasswordEnabled').addEventListener('change', (event) => {
    void pages.settings.set({ onePasswordEnabled: event.target.checked });
  });
  $('onePasswordAccount').addEventListener('change', (event) => {
    void pages.settings.set({ onePasswordAccount: event.target.value.trim() });
  });
  $('checkForUpdates').addEventListener('click', () => { void pages.settings.checkForUpdates(); });
  window.addEventListener('focus', () => { void renderSites(); void renderPermissions(); });
  void render();
})();
