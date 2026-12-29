inline constexpr char16_t kBlancExtensionsBranding[] = uR"BLANC('use strict';
(() => {
  if (location.protocol !== 'chrome:' || location.hostname !== 'extensions' || window.__blancExtensionsBranding) return;
  window.__blancExtensionsBranding = true;
  // Font bytes are bundled locally, without a network request or CSP relaxation.
  // Allo, from Blanc's bundled pages (blanc_prototype_ui.cc fills it in).
  const fonts = [['Allo', '__BLANC_ALLO__', '100 900']];
  for (const [name, data, weight] of fonts) {
    if (!data || data.startsWith('__')) continue;
    const face = new FontFace(name, Uint8Array.from(atob(data), c => c.charCodeAt(0)), { weight });
    document.fonts.add(face); face.load().catch(() => {});
  }
  // The same Sunrise 2 as Profiles and native notices, at both display scales.
  const logo = 'chrome://theme/current-channel-logo';
  const css = `
    :root,:host {
      /* The profile's theme, light or dark, from the color mixer (0135). */
      --blanc-paper:var(--color-sys-base);--blanc-card:var(--color-sys-surface);
      --blanc-ink:var(--color-sys-on-surface);--blanc-muted:var(--color-sys-on-surface-secondary);
      --blanc-line:var(--color-sys-divider);--blanc-accent:var(--color-sys-primary);
      --blanc-on-accent:var(--color-sys-on-primary);--blanc-selected:var(--color-sys-primary-container);
      --cr-primary-text-color:var(--blanc-ink);--cr-secondary-text-color:var(--blanc-muted);
      --cr-card-background-color:var(--blanc-card);--cr-separator-color:var(--blanc-line);
      --cr-link-color:var(--blanc-accent);--cr-focus-outline-color:var(--blanc-accent);
      --color-primary:var(--blanc-accent);
      --color-button-foreground:var(--blanc-accent);--color-button-border:var(--blanc-line);
      --color-button-background-prominent:var(--blanc-accent);--color-button-foreground-prominent:var(--blanc-on-accent);
      --cr-toggle-color:var(--blanc-accent);--cr-toggle-checked-bar-color:var(--blanc-accent);
      --cr-toggle-checked-button-color:var(--blanc-accent);--cr-toolbar-background:var(--blanc-paper);
      --color-webui-page-background:var(--blanc-paper);--md-background-color:var(--blanc-paper);
    }
    :host,body,input,button,select,textarea,div,span,p,a,label,h1,h2,h3,cr-button {font-family:'Allo',system-ui,sans-serif!important;font-variation-settings:'ROND' 50;font-feature-settings:'clig' 0,'calt' 0}
    body{background:var(--blanc-paper)!important;color:var(--blanc-ink)!important}
    h1,h2,h3{font-variation-settings:'ROND' 10;letter-spacing:0}
    a{color:var(--blanc-accent)!important}
    cr-toolbar,extensions-toolbar,#devDrawer{background:var(--blanc-paper)!important;color:var(--blanc-ink)!important}
    cr-button{border-radius:10px!important}
    #card{border:1px solid var(--blanc-line)!important;border-radius:16px!important;box-shadow:0 3px 12px #0000000a!important}
    a.selected,a[aria-current=page],.selected{background-color:var(--blanc-selected)!important;color:var(--blanc-accent)!important}
    .cr-nav-menu-item{color:var(--blanc-ink)!important;--iron-icon-fill-color:var(--blanc-muted)!important}
    .cr-nav-menu-item[selected]{background:var(--blanc-selected)!important;color:var(--blanc-accent)!important;--iron-icon-fill-color:var(--blanc-accent)!important}
    :host(cr-toggle[checked]) #bar{background:var(--blanc-accent)!important;border-color:var(--blanc-accent)!important}
    :host(cr-toggle[checked]) #knob{background:var(--blanc-card)!important}
    :host(cr-toolbar-search-field) #background{background:var(--blanc-card)!important}
    :host(cr-toolbar-search-field) #stateBackground{background:var(--blanc-selected)!important}
    /* A 1px ring, never Chromium's thick focus outline. */
    :host(cr-toolbar-search-field:focus-within) #background{outline:1px solid var(--blanc-accent)!important;outline-offset:0!important;box-shadow:none!important}
    :host(cr-toolbar-search-field) #background{border:none!important}
    #product-logo{width:32px!important;height:32px!important;object-fit:contain}
  `;
  const seen = new WeakSet();
  function scan(root) {
    if (!seen.has(root)) {
      seen.add(root);
      const style = document.createElement('style'); style.textContent = css;
      (root === document ? document.head : root).append(style);
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) visit(node);
        }
      }).observe(root, {childList:true,subtree:true});
    }
    for (const el of root.querySelectorAll('*')) visit(el);
  }
  function visit(el) {
    if (el.id === 'product-logo') {
      el.closest('picture')?.querySelectorAll('source').forEach(source => source.remove());
      el.srcset = logo + '@2x 2x';
      el.src = logo;
    }
    if (el.shadowRoot) scan(el.shadowRoot);
    for (const child of el.querySelectorAll('*')) if (child.shadowRoot) scan(child.shadowRoot);
  }
  scan(document);
  // Lit definitions may attach roots after the initial document has loaded.
  for (const name of ['extensions-manager','extensions-toolbar','extensions-sidebar','extensions-item-list','extensions-item','extensions-detail-view','cr-toolbar']) {
    customElements.whenDefined(name).then(() => requestAnimationFrame(() => scan(document)));
  }
})();
)BLANC";
