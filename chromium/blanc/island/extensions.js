'use strict';
// The Island presents extension state. Chromium owns actions, prompts and policy.
window.BlancExtensions = class {
  constructor({ request, close, refreshGeometry, back, i18n }) {
    this.i18n = i18n;
    this.request = request;
    this.close = close;
    this.refreshGeometry = refreshGeometry;
    this.panel = document.getElementById('extensionsPanel');
    this.search = document.getElementById('extensionSearch');
    this.list = document.getElementById('extensionList');
    this.placeholder = document.getElementById('extensionPlaceholder');
    this.empty = document.getElementById('extensionEmpty');
    this.start = document.getElementById('extensionStart');
    this.detail = document.getElementById('extensionDetail');
    this.content = document.getElementById('extensionContent');
    this.message = document.getElementById('extensionMessage');
    this.panelBack = document.getElementById('extensionsBack');
    this.listBack = document.getElementById('extensionListBack');
    this.tabs = ['extensionsDiscover', 'extensionsInstalled'].map(id => document.getElementById(id));
    this.narrow = matchMedia('(width < 760px)');
    this.items = [];
    this.visible = [];
    this.session = this.generation = this.searchGeneration = 0;
    this.iconCache = new Map();
    this.pendingDialog = this.reloadPromptOpen = false;
    this.search.addEventListener('input', () => {
      this.showDetail(false);
      if (this.discover) this.searchStore();
      else this.filter();
    });
    this.panel.addEventListener('keydown', event => this.keydown(event));
    this.panelBack.addEventListener('click', () => back(this.returnMode));
    document.getElementById('extensionsEscape').addEventListener('click', () => this.escape());
    this.listBack.addEventListener('click', () => this.toList());
    this.content.addEventListener('focusin', event => {
      event.target.scrollIntoView({block: 'nearest', inline: 'nearest', container: 'nearest'});
    });
    this.tabs.forEach(tab => tab.addEventListener('click', () => this.switchTab(tab)));
    this.start.addEventListener('click', () => this.switchTab(this.tabs[0]));
    this.list.addEventListener('click', event => {
      const row = event.target.closest('[data-extension-id]');
      if (!row || this.busy || this.reloadPromptOpen) return;
      const id = row.dataset.extensionId;
      if (event.target.closest('.extension-row-open')) return this.activate(id);
      this.select(id);
      this.showDetail(true);
      (this.narrow.matches ? this.listBack : this.search).focus();
    });
    this.list.addEventListener('contextmenu', event => {
      const row = event.target.closest('[data-extension-id]');
      if (!row) return;
      event.preventDefault();
      this.activate(row.dataset.extensionId, true);
    });
    this.narrow.addEventListener('change', () => {
      this.showDetail(false);
      if (!this.panel.hidden) this.refreshGeometry();
    });
  }
  // Chromium can keep its reload prompt open past the site access reply.
  get nativeDialogOpen() {
    return this.pendingDialog || this.reloadPromptOpen;
  }
  async show(returnMode = null) {
    const session = ++this.session;
    this.returnMode = returnMode;
    // The strip owns the interface catalog, as it does for the Settings sheet.
    const i18n = this.i18n();
    this.t = (key, values) => i18n.t('extensions.' + key, values);
    i18n.applyDocument(this.panel, i18n.t);
    this.panel.lang = i18n.t.locale;
    this.panel.hidden = false;
    this.busy = this.pendingDialog = false;
    this.items = [];
    this.serialized = null;
    this.switchTab(this.tabs[1]);
    this.message.textContent = this.t('loading');
    this.refreshGeometry();
    await this.update();
    if (session === this.session) this.refreshGeometry();
  }
  hide() {
    this.panel.hidden = true;
    this.generation++;
    this.cancelStore();
    this.updating = null;
    this.pendingDialog = this.busy = false;
  }
  switchTab(current) {
    this.discover = current === this.tabs[0];
    for (const tab of this.tabs) {
      tab.setAttribute('aria-selected', String(tab === current));
      tab.tabIndex = tab === current ? 0 : -1;
    }
    document.getElementById('extensionBody').setAttribute('aria-labelledby', current.id);
    this.list.setAttribute('aria-labelledby', current.id);
    this.search.value = '';
    this.search.placeholder = this.discover ? this.t('store.search') : this.t('search');
    this.search.setAttribute('aria-label', this.search.placeholder);
    this.selected = null;
    this.message.textContent = '';
    this.showDetail(false);
    if (this.discover) this.searchStore();
    else {
      this.cancelStore();
      this.filter();
    }
    this.search.focus();
  }
  showDetail(show) {
    const detailOnly = show && this.narrow.matches && !!this.selected;
    this.listBack.hidden = !detailOnly;
    this.panelBack.hidden = detailOnly || !this.returnMode;
    this.panel.classList.toggle('show-detail', detailOnly);
    this.search.setAttribute('aria-expanded', String(!detailOnly));
  }
  toList() {
    this.showDetail(false);
    this.search.focus();
  }
  escape() {
    if (this.nativeDialogOpen) return;
    if (this.panel.classList.contains('show-detail')) return this.toList();
    return this.close();
  }
  async update(force = false) {
    if (this.panel.hidden || (!force && (this.busy || this.updating))) return;
    const pending = this.updating = this.request('extensionsList');
    try {
      const result = await pending;
      if (pending !== this.updating) return;
      const navigated = this.tabId !== result.tabId || this.navigation !== result.navigation;
      this.tabId = result.tabId;
      this.navigation = result.navigation;
      // A detail-only change must not replace the rows under the pointer.
      const fingerprints = new Map();
      const items = result.items.map(({detailFingerprint, ...row}) => {
        fingerprints.set(row.id, detailFingerprint);
        return row;
      });
      const detailChanged = fingerprints.get(this.selected) !== this.fingerprints?.get(this.selected);
      this.fingerprints = fingerprints;
      items.sort((a, b) => this.section(a) - this.section(b) ||
        a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      const key = JSON.stringify(items);
      if (key !== this.serialized) {
        if (this.serialized === null) this.message.textContent = '';
        this.items = items;
        this.serialized = key;
        await this.filter();
      } else if (!this.discover && (force || navigated || detailChanged)) {
        await this.loadDetail();
      }
    } catch (error) {
      if (pending === this.updating) this.message.textContent = this.nativeMessage(error.message);
    } finally {
      if (pending === this.updating) this.updating = null;
    }
  }
  // Bridge refusals are plain messages. Only display catalog text, including
  // for unexpected failures such as a timeout.
  nativeMessage(message) {
    if (!message) return '';
    const keys = {
      'Your organization manages this setting.': 'error.managed',
      'Developer mode is off.': 'status.developer',
      'Repair this extension in Chrome first.': 'error.repair',
      'This extension is incompatible with Chromium.': 'error.unsupported',
      'Chromium blocked this extension.': 'error.blocked',
      'This extension can’t run in private windows.': 'error.private',
      'Turn the extension on first.': 'error.off',
      'This extension doesn’t ask for site access.': 'error.noHosts',
      'Chromium doesn’t allow site access changes for this extension.': 'error.fixedAccess',
      'The site setting applies to all extensions.': 'error.siteSetting',
      'This setting is unavailable.': 'error.setting',
      'Open Extensions from the Island.': 'error.island',
      'Select an installed extension.': 'error.installed',
      'Select the extension again on the active tab.': 'error.tab',
      'Select the extension again.': 'error.select',
      'This extension is no longer installed.': 'error.gone',
      'This extension is unavailable on the current page.': 'error.page',
      'An extension menu is already open.': 'error.menu',
      'Choose site access again on the active page.': 'error.access',
      'See this extension in Chrome.': 'error.chrome',
    };
    return this.t(keys[message] || 'error.other');
  }
  section(item) { return item.status === 'attention' ? 0 : item.theme ? 2 : 1; }
  status(item) {
    if (item.storeId) return item.description || this.t('store.view');
    if (item.status === 'attention') return ({
      crashed: this.t('status.crashed'),
      permissions: this.t('status.permissions'), corrupted: this.t('status.corrupted'), unsupported: this.t('status.unsupported'),
      blocklisted: this.t('status.blocklisted'), policy: this.t('status.policy'), developer: this.t('status.developer'),
    })[item.reason] || this.t('attention');
    if (item.theme) return item.active ? this.t('active') : this.t('off');
    return !item.on ? this.t('off') : item.runnable ? this.t('on') : this.t('unavailable');
  }
  node(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  button(label, className, action, handler, disabled = false, reason = '') {
    const button = this.node('button', className, label);
    button.type = 'button';
    button.disabled = disabled;
    button.dataset.control = action;
    if (reason) button.title = reason;
    button.addEventListener('click', handler);
    return button;
  }
  static storeIconUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.hostname === 'lh3.googleusercontent.com' &&
        !url.username && !url.password && !url.port && !url.search && !url.hash ? url.href : '';
    } catch { return ''; }
  }
  icon(item, data = item.icon) {
    const fallback = this.node('span', 'extension-icon extension-icon-fallback', item.name.slice(0, 1).toLocaleUpperCase());
    const image = this.node('img', 'extension-icon');
    image.alt = '';
    if (!item.storeId) {
      if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data)) return fallback;
      image.src = data;
      return image;
    }
    if (data) {
      if (!this.iconCache.has(data)) {
        if (this.iconCache.size >= 32) this.iconCache.delete(this.iconCache.keys().next().value);
        this.iconCache.set(data, this.request('storeIcon', [data]).catch(() => ''));
      }
      this.iconCache.get(data).then(url => {
        if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) return;
        image.addEventListener('load', () => fallback.replaceWith(image), { once: true });
        image.src = url;
      });
    }
    return fallback;
  }
  cancelStore() {
    clearTimeout(this.searchTimer);
    this.searchGeneration++;
    this.storeItems = [];
  }
  searchStore() {
    this.cancelStore();
    const generation = this.searchGeneration;
    const query = this.search.value.trim();
    this.storeMessageKey = !query ? 'store.welcome' : query.length < 2
      ? 'store.minimum' : 'store.searching';
    this.filter();
    if (query.length < 2) return;
    this.searchTimer = setTimeout(async () => {
      try {
        const result = await this.request('storeSearch', [query]);
        if (generation !== this.searchGeneration) return;
        this.storeItems = result.items.filter(item => /^[a-p]{32}$/.test(item.id)).map(item => ({
          id: 'store-' + item.id, storeId: item.id, name: item.name, description: item.description,
          icon: window.BlancExtensions.storeIconUrl(item.icon),
        }));
        this.storeMessageKey = 'store.empty';
      } catch {
        if (generation !== this.searchGeneration) return;
        this.storeMessageKey = 'store.error';
      }
      this.filter();
    }, 350);
  }
  filter() {
    const query = this.search.value.trim();
    if (this.discover) {
      const installed = new Set(this.items.map(item => item.id));
      const results = this.storeItems.filter(item => !installed.has(item.storeId));
      this.renderList(results, this.t(this.storeMessageKey));
      if (!results.length && this.storeMessageKey !== 'store.searching') {
        const search = query.length >= 2;
        const url = 'https://chromewebstore.google.com/' + (search
          ? 'search/' + encodeURIComponent(query) : 'category/extensions');
        this.empty.append(this.button(search ? this.t('store.more')
          : this.t('store.browse'), 'extension-link', 'browse', () => this.openPage(url)));
      }
      return;
    }
    const needle = query.toLocaleLowerCase();
    const items = this.items.filter(item => item.name.toLocaleLowerCase().includes(needle));
    return this.renderList(items, this.items.length ? this.t('noMatch') : this.t('empty'));
  }
  renderList(items, empty) {
    this.visible = items;
    this.list.replaceChildren();
    // Never show the first-install invitation while the native list is loading.
    const waiting = !this.discover && this.serialized === null;
    const welcome = this.discover ? !this.search.value.trim() : !this.items.length;
    this.placeholder.hidden = this.empty.hidden = waiting || items.length > 0;
    this.placeholder.classList.toggle('extension-welcome', welcome);
    this.start.hidden = this.discover || !welcome || this.placeholder.hidden;
    this.empty.replaceChildren();
    if (!this.empty.hidden) this.empty.append(this.node(welcome ? 'h2' : 'p', '', empty));
    let section = -1;
    for (const item of items) {
      if (!this.discover && section !== this.section(item)) {
        section = this.section(item);
        const label = this.node('h2', 'extension-section', [this.t('attention'), this.t('title'), this.t('themes')][section]);
        label.setAttribute('role', 'presentation');
        this.list.append(label);
      }
      const row = this.node('div', 'extension-row');
      row.id = 'extension-' + item.id;
      row.dataset.extensionId = item.id;
      row.setAttribute('role', 'option');
      const text = this.node('span', 'extension-text');
      text.append(this.node('span', 'extension-name', item.name), this.statusNode(item));
      row.append(this.icon(item), text);
      if (item.status === 'attention') {
        const alert = this.node('span', 'extension-alert', '!');
        alert.setAttribute('aria-hidden', 'true');
        row.append(alert);
      }
      if (item.runnable) {
        // Enter and the detail button expose the same action to keyboard users.
        const open = this.node('button', 'extension-row-open', this.t('open'));
        open.tabIndex = -1;
        row.append(open);
      }
      this.list.append(row);
    }
    const selected = items.find(item => item.id === this.selected);
    if (!selected) this.showDetail(false);
    return this.select(selected?.id ?? items[0]?.id ?? null, false);
  }
  statusNode(item) {
    return this.node('span', item.status === 'attention' ? 'extension-status attention' : 'extension-status', this.status(item));
  }
  select(id, scroll = true) {
    if (id !== this.selected || !id) {
      this.detailKey = null;
      this.content.replaceChildren();
      this.detail.scrollTop = 0;
    }
    this.selected = id;
    for (const row of this.list.querySelectorAll('[data-extension-id]'))
      row.setAttribute('aria-selected', String(row.dataset.extensionId === id));
    if (id) {
      this.search.setAttribute('aria-activedescendant', 'extension-' + id);
      if (scroll) document.getElementById('extension-' + id)?.scrollIntoView({ block: 'nearest' });
    } else this.search.removeAttribute('aria-activedescendant');
    return this.loadDetail();
  }
  async loadDetail() {
    const generation = ++this.generation;
    const item = this.visible.find(row => row.id === this.selected);
    this.detail.hidden = !item;
    if (!item) return;
    if (item.storeId) {
      const key = JSON.stringify(item);
      if (key === this.detailKey) return;
      this.detailKey = key;
      const name = this.node('h2', '', item.name);
      name.id = 'extensionName';
      const title = this.node('div', 'extension-title');
      title.append(name, this.button(this.t('store.open'), 'extension-primary', 'store',
        () => this.activate(item.id)));
      this.content.replaceChildren(this.hero(item, item, title));
      if (item.description) this.content.append(this.node('p', 'extension-card', item.description));
      this.content.append(this.node('p', 'extension-footnote', this.t('store.permission')));
      return;
    }
    try {
      const detail = await this.request('extensionDetail', [item.id, this.tabId]);
      if (generation !== this.generation) return;
      const key = JSON.stringify([item, detail, this.tabId]);
      if (key === this.detailKey) return;
      const focused = this.content.contains(document.activeElement) && document.activeElement.dataset.control;
      this.detailKey = key;
      this.renderDetail(item, detail);
      if (focused) this.focusControl(focused);
    } catch (error) {
      if (generation !== this.generation) return;
      this.detailKey = null;
      this.content.replaceChildren();
      this.message.textContent = this.nativeMessage(error.message);
    }
  }
  hero(item, detail, title) {
    const hero = this.node('div', 'extension-hero');
    const cover = this.node('div', 'extension-cover');
    cover.setAttribute('aria-hidden', 'true');
    cover.append(this.icon(item, detail.icon128 || item.icon));
    hero.append(cover, title);
    return hero;
  }
  renderDetail(item, detail) {
    const caps = detail.capabilities;
    const title = this.node('div', 'extension-title');
    const heading = this.node('div', '');
    const name = this.node('h2', '', item.name);
    name.id = 'extensionName';
    heading.append(name, this.statusNode(item));
    title.append(heading, item.theme
      ? this.button(this.t('apply'), 'extension-primary', 'apply', () => this.activate(item.id),
          item.active || !caps.canToggle, this.nativeMessage(caps.canToggleReason))
      : this.button(this.t('open'), 'extension-primary', 'open', () => this.activate(item.id),
          !item.runnable, item.runnable ? '' : this.t('unavailable')));
    this.content.replaceChildren(this.hero(item, detail, title));
    if (item.status === 'attention') this.content.append(this.banner(item, caps));
    if (!item.theme) {
      this.content.append(this.settings(item, detail));
      if (detail.description || detail.warnings.length) {
        const description = this.node('div', 'extension-card');
        if (detail.description) description.append(this.node('p', '', detail.description));
        if (detail.warnings.length) {
          const warnings = this.node('ul', '');
          for (const warning of detail.warnings) warnings.append(this.node('li', '', warning));
          description.append(warnings);
        }
        this.content.append(description);
      }
      const foot = this.node('div', 'extension-footnote');
      foot.append(this.node('p', '', this.t('profile')));
      const source = {store: this.t('source.store'), unpacked: this.t('source.unpacked'), policy: this.t('source.policy'), other: this.t('source.other')};
      foot.append(this.t('version', {version: detail.version}) + ' · ');
      if (item.source === 'store' && detail.storeUrl)
        foot.append(this.button(source.store, 'extension-link', 'store', () => this.openPage(detail.storeUrl)));
      else foot.append(source[item.source]);
      foot.append(' · ', this.seeInChrome(item));
      this.content.append(foot);
    }
    const actions = this.node('div', 'extension-actions');
    if (!caps.canRemove) actions.append(this.node('span', 'extension-footnote', this.nativeMessage(caps.canRemoveReason)));
    actions.append(this.button(this.t('remove'), 'extension-remove', 'remove',
      () => this.mutate(item.theme ? 'removeTheme' : 'removeExtension', [item.id]),
      !caps.canRemove, this.nativeMessage(caps.canRemoveReason)));
    this.content.append(actions);
  }
  seeInChrome(item, primary = false) {
    return this.button(this.t('chrome'), primary ? 'extension-primary' : 'extension-link',
      primary ? 'repair' : 'chrome', () => this.openPage('chrome://extensions/?id=' + item.id));
  }
  banner(item, caps) {
    const message = {
      crashed: this.t('banner.crashed'),
      permissions: this.t('banner.permissions'),
      corrupted: this.t('banner.corrupted'),
      developer: this.t('banner.developer'),
      unsupported: this.t('banner.unsupported'),
      blocklisted: this.t('banner.blocklisted'),
      policy: this.t('banner.policy'),
    };
    const banner = this.node('div', 'extension-banner');
    banner.append(this.node('span', '', message[item.reason]));
    if (item.reason === 'permissions' || item.reason === 'crashed') {
      const action = item.reason === 'crashed' ? 'reload' : 'review';
      banner.append(this.button(this.t(action), 'extension-primary', action,
        () => this.mutate('fixExtension', [item.id]), !caps.canToggle, this.nativeMessage(caps.canToggleReason)));
    }
    if (item.reason === 'corrupted' || item.reason === 'developer') banner.append(this.seeInChrome(item, true));
    return banner;
  }
  settings(item, detail) {
    const card = this.node('div', 'extension-card');
    const caps = detail.capabilities;
    const setting = (label, control, capability, warning = '', holder = control) => {
      const row = this.node('div', 'extension-setting');
      const text = this.node('div', '', label);
      control.setAttribute('aria-label', label);
      control.disabled = !caps[capability];
      const note = control.disabled ? this.nativeMessage(caps[capability + 'Reason']) || this.t('error.setting') : warning;
      if (note) {
        const description = this.node('div', 'extension-footnote', note);
        description.id = 'extension-' + capability + '-note';
        control.setAttribute('aria-describedby', description.id);
        text.append(description);
      }
      row.append(text, holder);
      card.append(row);
    };
    const toggle = (method, checked) => {
      const button = this.button('', '', method, () => this.mutate(method, [item.id, !checked]));
      button.setAttribute('role', 'switch');
      button.setAttribute('aria-checked', String(checked));
      return button;
    };
    setting(this.t('enabled'), toggle('setExtensionEnabled', item.on), 'canToggle');
    const site = detail.siteAccess;
    if (site) {
      const tabId = this.tabId;
      const select = this.node('select', 'extension-access');
      select.dataset.control = 'setExtensionSiteAccess';
      const labels = {click: this.t('access.click'), site: this.t('access.site', {site: site.site}), all: this.t('access.all')};
      for (const value of site.options) {
        const option = this.node('option', '', labels[value]);
        option.value = value;
        select.append(option);
      }
      select.value = site.current;
      select.addEventListener('change', () => {
        const value = select.value;
        select.value = site.current;
        this.mutate('setExtensionSiteAccess', [item.id, value, tabId, site.origin]);
      });
      // The arrow is drawn by the holder, so it takes the theme's ink and the
      // same inset as the text on the other side.
      const holder = this.node('span', 'extension-access-holder');
      holder.append(select);
      setting(this.t('access'), select, 'canChangeSiteAccess', '', holder);
    }
    setting(this.t('private'), toggle('setExtensionPrivate', detail.privateAllowed), 'canAllowPrivate',
      item.warnPrivateReload ? this.t('privateReload') : '');
    return card;
  }
  focusControl(control) {
    const target = control && this.content.querySelector('[data-control="' + control + '"]');
    if (target && !target.disabled) target.focus();
    else this.search.focus();
  }
  async mutate(method, args) {
    if (this.busy || this.reloadPromptOpen) return;
    const session = this.session;
    const current = () => this.session === session && !this.panel.hidden;
    const control = document.activeElement?.dataset.control;
    this.busy = true;
    this.updating = null;
    this.generation++;
    this.pendingDialog = ['extensionContextMenu', 'fixExtension', 'setExtensionEnabled',
      'removeExtension', 'removeTheme', 'setExtensionSiteAccess'].includes(method);
    this.message.textContent = '';
    try {
      const result = await this.request(method, args);
      if (current() && result?.done) this.message.textContent = this.t('saved');
    } catch (error) {
      if (current()) this.message.textContent = this.nativeMessage(error.message);
    } finally {
      if (current()) {
        await this.update(true);
        if (current()) {
          this.busy = this.pendingDialog = false;
          if (!this.items.some(item => item.id === args[0])) this.toList();
          else this.focusControl(control);
        }
      }
    }
  }
  async activate(id, menu = false) {
    if (this.busy || this.reloadPromptOpen) return;
    const item = this.visible.find(row => row.id === id);
    if (!item) return;
    if (menu) {
      if (item.on && !item.theme && !item.storeId)
        await this.mutate('extensionContextMenu', [id, this.tabId]);
      return;
    }
    if (item.storeId) {
      await this.openPage('https://chromewebstore.google.com/detail/' + item.storeId);
      return;
    }
    if (item.theme) {
      if (!item.active && item.capabilities.canToggle) await this.mutate('applyTheme', [id]);
      return;
    }
    const tabId = this.tabId;
    if (!item.runnable) return;
    const session = this.session;
    this.busy = true;
    await this.close(false);
    // Let the native anchor become visible before Chromium opens its popup.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (session !== this.session || this.reloadPromptOpen) return;
    try { await this.request('extensionAction', [id, tabId]); }
    catch (error) {
      if (session !== this.session) return;
      await window.BlancPrototypeHost.extensions();
      if (this.session === session + 1 && !this.panel.hidden) this.message.textContent = this.nativeMessage(error.message);
    }
  }
  async openPage(url) {
    await this.close();
    await this.request('createTab', [url]);
  }
  keydown(event) {
    const {key, target} = event;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.escape();
      return;
    }
    if (this.tabs.includes(target) && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      event.preventDefault();
      const tab = this.tabs.find(other => other !== target);
      this.switchTab(tab);
      tab.focus();
      return;
    }
    if (!this.discover && (key === 'ContextMenu' || (event.shiftKey && key === 'F10'))) {
      event.preventDefault();
      this.activate(this.selected, true);
      return;
    }
    if (target !== this.search || event.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && key.toLowerCase() === 'a') {
      event.preventDefault();
      this.search.select();
    } else if ((key === 'ArrowDown' || key === 'ArrowUp') && this.visible.length) {
      event.preventDefault();
      const index = this.visible.findIndex(item => item.id === this.selected);
      const length = this.visible.length;
      this.select(this.visible[(index + (key === 'ArrowDown' ? 1 : -1) + length) % length].id);
    } else if (key === 'Enter' && this.selected) {
      event.preventDefault();
      this.activate(this.selected);
    } else if (key === 'Tab' && !event.shiftKey && this.selected) {
      this.showDetail(true);
      const first = this.detail.querySelector('button:enabled, select:enabled');
      if (first) { event.preventDefault(); first.focus(); }
    }
  }
};
