import { initHandheldDownload } from "./handheld-download.js";
import { initHorizonShield } from "./horizon-shield.js";
import { initGlanceDemo } from "./glance-demo.js";
import { initGestureDemo } from "./gesture-demo.js";
import { initFloatingIslandHero } from "./floating-island-hero.js";
import { initDeviceTour } from "./device-tour.js";

// The homepage works without this script: every switching path and every
// system's default-browser steps are in the page, and the questions are
// native disclosures. With it, the two switchers show one path at a time.

export function initSwitcher(group, panels, key, initial) {
  if (!group || !panels.length) return () => {};
  const buttons = [...group.querySelectorAll("button")];
  const select = (value) => {
    buttons.forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset[key] === value)),
    );
    panels.forEach((panel) => {
      panel.hidden = panel.dataset[`${key}Panel`] !== value;
    });
  };
  buttons.forEach((button) =>
    button.addEventListener("click", () => select(button.dataset[key])),
  );
  group.hidden = false;
  group.closest(".switch")?.setAttribute("data-enhanced", "");
  select(initial);
  return select;
}

// Reads the visitor's system on the page itself to preselect it; nothing is sent.
export function localSystem(nav = {}) {
  const ua = String(nav.userAgent || "");
  const platform = String(nav.userAgentData?.platform || nav.platform || ua);
  if (/win/i.test(platform)) return "win";
  if (/linux|x11|cros/i.test(platform) && !/android/i.test(ua)) return "linux";
  return "mac";
}

export function initFaq(toggle, questions) {
  if (!toggle || !questions.length) return;
  const refresh = () => {
    toggle.textContent = questions.every((item) => item.open)
      ? "Collapse all"
      : "Expand all";
  };
  toggle.addEventListener("click", () => {
    const open = !questions.every((item) => item.open);
    questions.forEach((item) => {
      item.open = open;
    });
    refresh();
  });
  questions.forEach((item) => item.addEventListener("toggle", refresh));
  toggle.hidden = false;
  refresh();
}

// Without this enhancement the two tabs are ordinary links to stacked sections.
function initProductTabs(document, view) {
  const list = document.querySelector(".product-tabs");
  const tabs = [...list.querySelectorAll("a")];
  list.setAttribute("role", "tablist");

  // Everything below the opening is about the browser, so it shows only with
  // the Browser tab; the studio credit and the footer stay for both.
  const browserOnly = document.querySelector(".home-cinema");
  const select = (active) => {
    for (const tab of tabs) {
      const selected = tab === active;
      const panel = document.getElementById(tab.hash.slice(1));
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panel.hidden = !selected;
    }
    if (browserOnly) browserOnly.hidden = active !== tabs[0];
  };
  const followFragment = (hash) => {
    const active = tabs.find(tab => tab.hash === hash);
    const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
    // A link into the browser's sections (#privacy, #faq, the Browser menu)
    // brings the Browser tab back, or its target would be hidden.
    const inBrowser = Boolean(target && browserOnly?.contains(target));
    const wasHidden = Boolean(browserOnly?.hidden);
    if (active || inBrowser || !hash || hash === "#download" || !list.querySelector("[aria-selected]")) {
      select(active || tabs[0]);
    }
    // Public links from the Browser menu and older guides still open the
    // relevant disclosure, including the Arc shortcut and #switching alias.
    const guide = target?.closest(".browser-guides > details");
    if (guide) guide.open = true;
    // The browser couldn't scroll to a target that was hidden when it looked.
    if (inBrowser && wasHidden) target.scrollIntoView();
  };

  for (const [index, tab] of tabs.entries()) {
    const id = tab.hash.slice(1);
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", id);
    document.getElementById(id).setAttribute("role", "tabpanel");
    const choose = () => {
      select(tab);
      view.history.replaceState(view.history.state, "", tab.hash);
    };
    tab.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      choose();
    });
    tab.addEventListener("keydown", event => {
      const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1, " ": index }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const target = tabs[(next + tabs.length) % tabs.length];
      target.focus();
      target.click();
    });
  }
  followFragment(view.location.hash);
  view.addEventListener("hashchange", () => followFragment(view.location.hash));
  // Following the same fragment again after closing a guide fires no hashchange.
  document.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!event.defaultPrevented && link?.hash && link.href === view.location.href) {
      followFragment(link.hash);
    }
  });
}

export function initHome({ document = window.document, view = window } = {}) {
  initHandheldDownload({ document, view });
  initProductTabs(document, view);
  initFloatingIslandHero(document.querySelector("[data-float-window]"), { view });
  // The hero shows Blanc on each device in turn (device-tour.js).
  initDeviceTour(document.querySelector("[data-device-tour]"), { view });
  // The Blocker shield turns as it scrolls by (three.js, loaded lazily).
  initHorizonShield(document.querySelector(".horizon-study"), { view });
  initGlanceDemo(document.querySelector("#glance"), { view });
  initGestureDemo(document.querySelector(".gesture-study"), { view });
  const selectSource = initSwitcher(
    document.querySelector("[data-switch-sources]"),
    [...document.querySelectorAll("[data-source-panel]")],
    "source",
    "chromium",
  );
  initSwitcher(
    document.querySelector("[data-switch-systems]"),
    [...document.querySelectorAll("[data-os-panel]")],
    "os",
    localSystem(view.navigator),
  );
  // A link naming a browser (the Spaces note's Arc link) opens its steps.
  document.querySelectorAll("a[data-switch-source]").forEach((link) =>
    link.addEventListener("click", () => selectSource(link.dataset.switchSource)),
  );
  initFaq(
    document.querySelector("[data-faq-toggle]"),
    [...document.querySelectorAll(".faq-list details")],
  );
}

if (typeof window !== "undefined") initHome();
