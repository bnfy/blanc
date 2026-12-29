# Feature Spec (platform-neutral)

Each feature defines the **contract** every platform implements. Write to the
contract, not to another platform's code. `D#` references point to
[`divergence-register.md`](./divergence-register.md); `→ substrate` points to a
shared artifact in [`shared-substrate.md`](./shared-substrate.md).

Each entry ends with **Acceptance** — a platform-neutral scenario that must pass
identically everywhere.

---

## F1 — Island chrome (the pill + command bar)

The single custom command surface that replaces a traditional tab strip +
toolbar (Bowser Design System "Island Chrome").

- **Resting pill** shows, left→right: back/forward (desktop; mobile uses edge-swipe
  gestures per D7), direct dots for every pinned tab, grouped or not, followed
  by the active section without its pins (named group or loose tabs; with a pin
  active, its own group when that has other tabs, else the section last
  visited), capped at 8 total,
  with a quiet window-wide `+N` for every omitted tab that opens the panel; on
  a pointer platform, hovering/focusing a dot reveals that tab's favicon so it
  can be identified before switching; a device-local setting, off by default,
  draws each direct tab as its site icon instead, and fewer fit before `+N`;
  a pinned tab's dot is a rounded square), favicon,
  domain, shield count (F12), a private chip when private (F4), and a trailing
  action cluster (reload / favorite / close tab / downloads). On desktop,
  Settings → General → **Island size** (Default, Large, Extra large;
  device-local, never synced) scales the resting pill and everything in it,
  and the strip that holds it grows with it, so pages start lower. The
  expanded panel keeps its size. The resting pill
  carries **no group name** — group identity is named in full in the panel
  (F3). Each dot always represents one tab; making a tab quiet (F31) never
  removes, moves, or restyles its dot. In
  desktop vertical mode (F28/D19), the rail becomes the persistent tab
  presentation and the resting pill omits only its redundant tab dots.
- **Expanded states** (one at a time): `panel` (command bar expanded in place),
  `palette` (same panel summoned by the ⌘L-equivalent, floated over a scrim),
  `find` (F8). Only the active state shows; Escape/back dismisses.
- On desktop, an off-by-default setting may open `panel` after the pointer
  remains over the resting Island's address (favicon and domain) for 300 ms;
  its buttons, dots and chips never hover-open. Leaving early cancels it; closing
  under a resting pointer requires leaving and re-entering before it can open
  again. Touch-only devices have no hover-open behavior (D28).
- On desktop, an off-by-default **Auto-hide the Island** setting (also a View
  menu toggle) lets the page fill the window. Pointing at the window's top edge
  brings the strip back and pages make room for it; it hides again once the
  pointer leaves the strip. Every expanded state, popover and Glance keeps it
  shown while open (D29).
- The panel's list area shows: the **tab switcher** at rest, **slash commands**
  (F7) when input starts with `/`, the **Quick Switcher** (F6) otherwise.
- Below the list, one footer line holds **New tab** (the one solid pill, with
  its shortcut), **Private**, the **Other devices** toggle (F27; hidden when no
  other device shares its tabs) and the icon tools (Spaces, Favorites,
  History, Downloads, tab layout, Settings). Other devices opens a drawer
  between the list and the footer; it starts closed on every open and steps
  aside while the input has text. Under the footer, a private tab adds a
  one-line note that nothing is saved to history. Labels are sentence case.
- **Platform note:** desktop draws this as a 68px strip + an always-on-top overlay
  view. Mobile renders it natively (SwiftUI / Compose) driven by shared design
  tokens (→ substrate). The *layout, contents, and states* are the contract; the
  windowing is D11, the input affordances are D7.
- **Acceptance:** With 3 tabs in a group named `work` and 2 trackers blocked on the
  active page, the pill shows the platform back/forward affordance (buttons on
  desktop, edge-swipe gesture on mobile per D7), 3 dots, the domain, a shield
  count of 2, and the action cluster — and not the name `work`. Summoning the
  palette floats the command bar with the tab switcher listed. On desktop,
  enabling hover-open and dwelling on the Island's address opens the panel once;
  crossing it, resting on its buttons, hovering nearby, or disabling the setting
  mid-dwell does not. With auto-hide on, the page starts at the window's top
  edge; pointing there or summoning the palette shows the strip again.

## F2 — Tabs

- Create, close, switch, **reopen-closed**, **duplicate**, **pin/unpin**,
  **mute/unmute**. A plain new tab (F7 `/new`, panel row, new-tab shortcut) always
  opens **ungrouped** and to the newtab page (F16), regardless of the active tab's
  group.
- `window.open` / context-menu children inherit the opener's privacy (F4) but
  **not its group**: like a plain new tab they open **ungrouped**, after the
  other ungrouped tabs (F3).
- The tab menu also offers **New Tab Below** (directly under the tab, inside
  its group if it has one), **Close Tabs Above** and **Close Tabs Below**
  (unpinned tabs across the window, one undo step), and **Mute Site** /
  **Unmute Site** (every tab on that exact host, until Blanc quits; private tabs
  keep their own). Unmuting one tab on a muted site overrides the site for that
  tab until it leaves the host.
- Switching tabs never loses an inactive tab's identity. On every platform an
  inactive tab may have its renderer discarded to reclaim memory — on desktop
  deliberately, after an idle delay the person controls (F31); on mobile because
  the OS evicts it (D8) — and it returns with its identity, title, address, and
  back-history intact.
- On desktop, reopen-closed history is scoped to the native window workspace
  that closed the tab (D11). Reopening in one window can never consume another
  window's recovery entry.
- In the ⌘L panel, **Recently closed** is a band styled like a named group,
  placed among the groups (by default directly under Pinned). It starts folded
  every time the panel opens, lists every entry newest first with per-entry
  Forget and Clear all, takes no ⌘1–9 number and holds no tabs. The person can
  drag it, or move it with ⌥⇧↑/↓, to any place among the groups (never above
  Pinned or among the ungrouped tabs); that place is kept with the window's
  group order, in its session and in a Space.
- **Acceptance:** Open a tab, close it, reopen-closed → same URL returns. Duplicate
  a tab → a second tab with the same URL. Pin a tab → it is marked pinned and
  ordered ahead of unpinned tabs in its current group. An ungrouped pin uses the
  standalone pinned section; pinning never changes group membership.

## F3 — Tab groups

- Groups have **names**, kept in the case typed and matched in any
  case: `/group research` joins "Research", and two groups can't differ only
  by case. A group exists only while it holds ≥1 tab (auto-pruned when empty).
- Create/join via `/group <name>` (find-or-create; typing new capitals for an
  existing group re-cases it) or an inline picker on the tab row; leave via
  `/ungroup`; close all via `/close-group`. A group's menu (below) renames it;
  a name another group already has is refused, not merged.
- A group may have an optional **color**, one of the eight Spaces presets, off
  by default. A colored group's block takes a light tint of it, a dot sits
  before its name, and the Island's dots take it. Right-clicking a group header
  or its ⋮ opens the group menu: the name, the colors, New Tab in Group, Move
  Group to New Window, Ungroup and Close Group.
- The pill's direct dots show every pinned tab, grouped or not, in tab order,
  followed by the active section: the active named group or the active tab's
  run of ungrouped tabs, without its pins, so no tab is drawn twice. A pinned
  dot keeps its group's color. When a pin is active, the section is its own
  group if that has other tabs, else the one the person was last on (the first
  section if none is known yet), so a pinned tab never hides every other tab
  behind `+N`; with only pins, the shelf is the whole set.
  They share an eight-dot budget, always retain the active tab, and use `+N` to
  count every other tab in the window. In the panel, a group's pinned tabs stay
  inside it and lead its rows; only ungrouped pins use the standalone pinned
  section.
  Other groups live in the palette panel (per-group headers, foldable;
  collapsed group shows an "N tabs tucked away" row).
- The Quick Switcher (F6) matches group names, ranked above tabs; picking a group
  focuses it (unfolding if collapsed). The nth-cluster shortcut (D7) focuses the
  nth *section's* first tab when groups exist.
- **Ungrouped tabs anywhere:** the window's tab order is the order drawn.
  Ungrouped tabs may sit above, between or below groups; each run of ungrouped
  tabs with no group between them is its own section, numbered with the groups
  top to bottom. A new group appears where its tab was (directly below the
  group that tab left, if any); Remove from Group lands a tab directly below
  its group; Ungroup leaves the tabs where they were. New tabs still land at the
  bottom. A window saved before this order is laid out as before: groups, then
  ungrouped tabs.
- New **private** tabs are never grouped.
- A tab opened from a link in a grouped tab (`window.open` / `target=_blank`,
  Open Link in New Tab, Open Link in Glance) opens **ungrouped**, in the same
  place as a plain new tab: after the other ungrouped tabs. It joins a group
  only when the person moves it there.
- **Drag to reorder** (rail and expanded island, same gesture): drag a tab
  within its section, into another group's section or onto any group header
  (appends; a collapsed group stays collapsed), or into any gap above, between
  or below groups, where it becomes ungrouped. Dragging never changes pinned
  state. Drag a group header to reorder groups, including past ungrouped tabs;
  cluster order (⌘1–9, ⌥⌘↑/↓, pill dots) follows. ⌥⇧↑/↓ does the same from the
  keyboard, stopping in each gap between groups, skipping collapsed groups (but
  not the gaps beside them) and stopping at either end. Dragging out
  over page content does nothing and gives the page no data.
- **Acceptance:** With one standalone pin, 2 tabs in `work`, and 3 tabs in
  `play`, activating `work` shows 3 direct dots and `+3`; activating `play`
  shows 4 direct dots and `+2`. Pin the first tab of a 3-tab `work` beside a
  2-tab `play` → that pin leads the dots once whichever of `work`, `play` or the
  pin itself is active (3 dots, `+3`). Collapse `work` → its tabs show as "N tabs
  tucked away" in the panel. Delete the last tab in `play` → `play` disappears.

- **iOS (M17, unreleased):** groups are sections of the tab grid (colour dot,
  name, count, fold, ⋯ menu) and of the palette's tab list, with the same
  naming, colour and empty-group rules; a tab's long-press menu moves it into
  or out of a group. With Spaces sync on, a shared Space's groups sync as
  records. Dragging tabs into groups is after M17.

## F4 — Private tabs

- Opened via `/private` or the new-private-tab shortcut, to the private newtab
  page. Marked `private` on the tab model.
- **Never** recorded to history (F10), **excluded** from session persistence (F18)
  and reopen-closed (F2). Children (`window.open`, context menu) inherit privacy.
- Private tabs share a dedicated **non-persistent web session** with one another,
  isolated from normal tabs. Cookies, storage, cache, service workers, HTTP auth,
  and permission decisions remain memory-only and disappear when Blanc quits.
- While the active tab is private, chrome uses the **private theme** (F15): deeper
  ink, hollow dots, and a "private" chip that closes the tab (quick exit).
- Shield counts and downloads behave normally. Existing Favorites can be
  opened in private tabs, but Blanc does not add Favorites from private
  browsing because that would create a persistent record.
- On desktop, device-bound passkeys follow the session split: private tabs can't
  see the normal profile's passkeys, and passkeys *created* in a private tab are
  **ephemeral** — unusable after Blanc quits (D16).
- **Acceptance:** Open a private tab, visit a site → it does not appear in history
  or share normal-session site data; closing and reopen-closed does not bring it
  back; the pill shows the private chip and the private theme.

## F5 — Address input & search

- One input normalizes typed text (`normalizeAddressInput` heuristic): has-a-scheme
  → navigate; looks-like-localhost/domain → navigate; else → search query against
  the selected engine.
- **Search engines:** `duckduckgo` (default), `google`, `bing`, `brave`, `kagi`,
  and `custom`: the user's own search address with one `%s` where the query goes
  (`searchEngineTemplate`). A custom address uses `https://`, or `http://` only
  to a local-network host, and `%s` must follow the host and port. Custom
  engines get no live suggestions. → substrate (engine table).
- Search-like input blends the local Quick Switcher with best-effort autocomplete
  from the selected engine. Engine completions never claim bare Enter: the existing
  confident-local-match rule still applies, otherwise the exact typed query remains
  the search target. A completion only wins after explicit pointer/arrow selection.
  URL-like text, slash commands, sensitive-looking or pasted values, and input
  typed in private tabs are never sent for autocomplete. The device-local
  `searchSuggestions` setting (default `true`) lets the user turn provider
  requests off entirely; provider failure falls back to local results + Enter.
- **OS hand-off** (`handOffToOs`) is checked *before* normalization for bare
  `mailto:` / `tel:` / `facetime:` / `sms:` URIs and page-initiated navigations to
  them — handed to the OS instead of treated as a query (D4).
- Desktop also hands reviewed app schemes and standard Microsoft/Google native
  OAuth callback schemes to their installed applications after explicit
  confirmation. Unknown schemes never reach the OS. A captured callback remains
  valid if its OAuth popup closes while the native confirmation is open (D4).
- The heuristic's known edge-case misclassifications (e.g. dotted query strings)
  are an **accepted limitation**, identical on every platform — do not "fix" one
  platform's parser to be smarter than the others.
- **Acceptance:** Typing `example.com` navigates; typing `how tall is everest` or
  `site:example.com` searches via the configured engine; typing `mailto:a@b.com`
  hands off to the OS mail handler; a reviewed desktop app callback requires
  confirmation.

## F6 — Command palette & Quick Switcher

- Summoned by the ⌘L-equivalent (D7). Typing anything that isn't a `/command`
  filters a **Quick Switcher**: loose substring / in-order match across open tabs,
  favorites, history, and **group names**. Group matches rank above tabs.
- Selecting a result navigates/focuses it; selecting a group focuses that group
  (F3).
- **Acceptance:** With a tab on `news.example` and a favorite `docs.example`,
  summoning the palette and typing `exa` lists both; typing a group name lists the
  group first and focusing it switches to that group.

## F7 — Slash commands

Typed into the command bar. Names + hints are the shared-copy contract below;
`/1password` is the one platform-specific entry and appears only on desktop (D26):

| Command | Hint |
|---------|------|
| `/favorites` | Open favorites |
| `/history` | Open browsing history |
| `/downloads` | Open downloads |
| `/settings` | Open settings |
| `/clear` | Clear browsing history |
| `/new` | Open a new tab |
| `/private` | Open a private tab (history stays untouched) |
| `/close` | Close this tab |
| `/pin` | Pin or unpin this tab |
| `/mute` | Mute or unmute this tab |
| `/group <name>` | Move this tab into a group, creating it on first use |
| `/ungroup` | Take this tab out of its group |
| `/close-group` | Close every tab in this group |
| `/find` | Find in page |
| `/block-ads` | Toggle ad & tracker blocking |
| `/allow-ads` | Allow ads on this site |
| `/1password` | Fill a login from 1Password (desktop only) |
| `/theme [system\|light\|dark]` | Cycle appearance, or switch directly to system, light, or dark |

- Prefix filtering: typing `/gr` narrows to `/group`; typing `/` alone lists all.
- **Acceptance:** Typing `/the` then Return cycles the theme; `/theme dark`
  selects dark directly; `/group work` moves the active tab into `work`.

## F8 — Find in page

- A find capsule floats over the page; the rest of the page stays interactive
  (desktop keeps the overlay bounds tight around the capsule). Match navigation
  (next/prev), count display, dismiss on Escape/back.
- **Acceptance:** Find a word present 3× → count shows 3 and next/prev cycles
  highlights without blocking clicks elsewhere.

## F9 — Favorites

- User-facing name **Favorites** (heart icon); every internal identifier stays
  `bookmarks` (do not rename internals). → substrate note: the internal id split is
  a hard rule, not a mismatch to fix.
- Toggle favorite on the active page; "Add all open tabs to Favorites"; favorites
  appear on the newtab ledger (F16) and the favorites page.
- **Acceptance:** Favoriting the active page marks the heart filled and the page
  appears on newtab and the favorites list.
- Nested folders and a chosen order are F63 (desktop); other clients show a
  nested folder as one flat folder named by its path (D40).

## F10 — History

- Records a visit + updates title per navigation; capped at **5000** entries;
  clearable (`/clear`). **Guarded off for private tabs** (F4).
- **Acceptance:** Visiting a site adds one history entry with the final title;
  `/clear` empties the list; private visits never appear.

## F11 — Downloads

- Download list with progress, capped at **200** entries. The **list UI + progress
  + states** are the contract.
- Storage location and "open file"/"reveal" behaviour **diverge** (D3): desktop
  filesystem + reveal-in-folder; iOS Files/sandbox; Android Downloads dir.
- **Acceptance:** Starting a download shows a progress row that completes to a done
  state; the file is retrievable through the platform's normal mechanism.

## F12 — Ad/tracker blocking (the differentiator)

- **On by default.** Blocks ad/tracker **requests** and applies cosmetic hiding of
  leftover ad elements. Per-tab **shield count** of blocked requests (coalesced,
  ~10 updates/s). **Per-site allow** (`/allow-ads`, exceptions list) and a **global
  toggle** (`/block-ads`, Settings). An exception outranks the global switch, so
  `/block-ads` **on an allowed site lifts that site's exception** (the inverse of
  `/allow-ads`) rather than flipping the global switch it cannot make visible
  there; anywhere else it toggles globally. Either way the page reloads, since
  neither change reaches requests already made or markup already rendered.
- **Filter data is shared** across platforms (EasyList + EasyPrivacy), compiled
  once → per-platform formats (→ substrate).
- **Engine diverges** (D1): desktop = `webRequest` interception (Ghostery); Android
  = `WebView.shouldInterceptRequest` (programmatic, comparable power); iOS =
  `WKContentRuleList` (declarative, ~150k-rule cap, curated subset). **Per-site
  exception mechanism** also diverges (D2): live predicate on desktop/Android vs.
  recompile/attach on iOS.
- **Contract that must hold everywhere:** blocking is on by default; the shield
  shows a per-tab blocked count; a site can be allow-listed **and returned to
  blocked from the same surface that allowed it**; the toggle works; the *set of
  trackers blocked* is as close as each engine's format allows, from the same
  source lists.
- **Shield chip is a clickable control** (desktop SHIPPED; mobile PLANNED): always
  present on pages with a blockable host (quiet glyph at zero, live count while
  blocking, faded-with-outline when off), opening a site-protection popover with a single
  site-scoped toggle (allow ads here / re-block here), the blocked count in plain
  language, a reload notice, and a link to blocking settings. Global blocking is
  deliberately not togglable from the pill. The count line follows D13 on iOS:
  binary protected/paused, no number.
- **The popover also states the connection at scheme level** — `Uses HTTPS`,
  `Not encrypted` (plain HTTP to a non-loopback host), or `Local` — and says
  nothing at all while a load is uncommitted, so it never carries a stale claim
  across a navigation. It does not inspect certificates, so it cannot
  distinguish a public CA from a locally-trusted proxy, and mixed content is
  not reflected; the copy therefore claims the scheme, never "encrypted". On
  desktop the pill's plain-HTTP "Not secure" badge is a second door into the
  same popover; discovery of that affordance elsewhere is a platform choice
  (the contract is only that site controls state the connection).
- **Acceptance:** Loading a page with known trackers increments the shield count;
  `/allow-ads` on that site drops the count to 0 for it and persists; `/block-ads`
  toggles blocking globally on a site with no exception, and on an allowed site
  lifts that exception instead.

## F13 — Permissions

- Explicit per-permission policy with in-chrome prompts (camera, mic, geolocation,
  notifications, etc.); same decision copy and default posture across platforms
  (mapped onto each OS's permission system).
- Media prompts carry a mic/camera glyph, and live capture is indicated: while
  any surface holds the microphone or camera, the chrome shows a capture
  indicator with per-surface stop controls (desktop draws its own chip; mobile
  defers to the OS indicator — D24).
- Local Network Access: a website's requests to apps on this device
  (`localhost`, loopback addresses) or to devices on the local network (private
  and link-local addresses, and `.local`, `.home.arpa` and `.internal` names) need that site's permission, asked
  once per site in the same prompt and revocable in Settings; private tabs keep
  the answer in memory. Main-frame navigations aren't gated, and frames from
  another site are refused without a prompt. `navigator.permissions.query`
  reports the stored state, `prompt` while undecided (desktop design:
  `docs/superpowers/specs/2026-11-17-local-network-access-design.md`).
- **Acceptance:** A site requesting geolocation raises the Blanc permission prompt
  with the shared copy; deny persists for that origin. A site capturing the mic
  lights the capture indicator; stopping it from the indicator ends capture. A
  public site fetching `localhost` raises the prompt; Allow lets it through and
  the query reads `granted`, Block refuses it and persists.

## F14 — Settings

Keys, defaults, and validation are the contract (→ substrate: settings schema).
From the desktop `DEFAULTS`:

| Key | Default | Values / rule |
|-----|---------|---------------|
| `searchEngine` | `duckduckgo` | one of duckduckgo/google/bing/brave/kagi/custom; `custom` without a valid `searchEngineTemplate`, or an unknown id, reads as `duckduckgo` |
| `searchEngineTemplate` | `""` | the custom address, exactly one `%s` after the host and port, `https://` or local-network `http://`, ≤ 2048 characters; synced with `searchEngine` |
| `searchSuggestions` | `true` | boolean; device-local, never synced, private tabs override off |
| `adblockEnabled` | `true` | boolean |
| `homePage` | `""` | empty = `blanc://newtab`; else a URL |
| `theme` | `system` | system/light/dark |
| `tabLayout` | `island` | desktop-only `island`/`vertical`; device-local, never synced (F28/D19) |
| `verticalTabsWidth` | `248` | desktop-only preferred rail width, clamped to 200–360px; device-local, never synced (F28/D19) |
| `verticalTabsTextSize` | `default` | desktop-only `default`/`large`/`extra-large`; device-local, never synced (F28/D19) |
| `appIcon` | `sunrise` | one of `sunrise`/`sunrise-dark`/`paper`/`ink`; device-local |
| `adblockExceptions` | `[]` | lowercased hostnames, no scheme/path/`www.` |
| `darkWebsites` | `false` | desktop-only boolean; device-local, never synced (F42) |
| `darkWebsitesExceptions` | `[]` | desktop-only hostnames kept as drawn; same normalization as `adblockExceptions`; device-local, never synced (F42) |
| `onePasswordEnabled` | `false` | desktop-only boolean; device-local, never synced (F38/D26) |
| `onePasswordAccount` | `""` | desktop-only account name/id, trimmed and capped at 200 characters; device-local, never synced (F38/D26) |
| `migrationChecklistDismissed` | `false` | desktop-only boolean set when the moving-in checklist is hidden; device-local, never synced |
| `patronCalloutDismissedAt` | `0` | desktop-only time (ms) the start page's Patron pill was last closed; it stays hidden for 90 days; device-local, never synced |
| `blancmailPromoMinimized` | `false` | desktop-only boolean: the start page's Blancmail card is folded down to its small pill (minimizing it or following its Reserve link); it can't be closed; device-local, never synced |
| `lastRunVersion` | `''` | desktop-only: the app version that last launched on this device, used to notice an update; device-local, never synced |
| `whatsNewVersion` | `''` | desktop-only: the update whose start-page What's new pill is showing (`''` for none); cleared when the pill is opened or closed; device-local, never synced |
| `whatsNewSince` | `0` | desktop-only time (ms) that update first launched; the pill shows for 7 days from it; device-local, never synced |
| `syncMigrationCompleted` | `false` | desktop-only boolean set once Sync credentials persist, including for already-enabled profiles; device-local, never synced |
| `tabImportCompleted` | `false` | desktop-only boolean set after a Bring Your Tabs apply succeeds; device-local, never synced |
| `defaultBrowserMigrationCompleted` | `false` | desktop-only boolean set once Blanc is seen as the default browser; device-local, never synced |
| `firstRunCompletedAt` | `0` | desktop-only time (ms) this device first saved its privacy choices; 0 for profiles that finished first run before the field existed; device-local, never synced |
| `defaultBrowserReminderShown` | `false` | desktop-only boolean set when the one later default-browser reminder is shown; device-local, never synced |
| `usagePing` | `true` | boolean (F21) |
| `supporter` | `null` | written only by the activation flow, never generic writes (F17) |

- `appIcon` is **sanitized on read** the same way it is validated on write: any
  stale or retired id reads back as Sunrise. This predicate
  (`isAppIconAllowed`) is shared logic.
- **Acceptance:** Setting an invalid search engine is rejected; setting a retired
  icon id reads back as `sunrise`; adding `WWW.Example.com/x` to exceptions
  stores `example.com`.

## F15 — Theming

- Tokens in a root scope + a dark override + an explicit **private** scope. Driven
  by `theme` (F14) / `/theme`, propagating to chrome, internal pages, and web
  content **together, live, no restart**.
- Token *names and values* are shared (→ substrate: design tokens) — do not let the
  palettes fork between platforms.
- A second themed palette, `sunrise-*`, dresses Blanc's own pages and prompts
  (utility pages first); surfaces remap the semantic tokens to it rather than
  hard-coding colors. The frame around the Island stays on the neutral palette.
- **Acceptance:** Switching to dark recolors chrome, an open `blanc://` page, and
  chrome all at once; entering a private tab applies the private scope.

## F16 — Internal `blanc://` pages

- Pages: **newtab** (the "ledger" start page), **favorites** (`blanc://bookmarks/`),
  **history**, **downloads**, **settings**, **shortcuts**, **error**.
- **Presentation split:** the *utility* pages (history, downloads, settings,
  shortcuts) present as a **transient chrome surface** — on desktop a
  sheet over a scrim — **never as tabs**; `newtab` and `error` remain tab content.
  Favorites left the set on November 18, 2026 (owner's pick): on desktop it is
  a full page in a tab of its own, like Chrome's bookmark manager; iPhone
  already showed it as a page.
  Outbound activations (a history entry) open
  real tabs and dismiss the surface; on the Favorites page a favorite opens in
  that tab, or in a new one from its menu. This is platform-neutral and maps to native
  sheet presentation on mobile — no divergence entry needed. Utility pages share
  one nav (Settings, Favorites, History, Downloads, in that order) and wear the
  `sunrise-*` palette (F15).
- The newtab ledger: date line, "Where to?", favorites, tab groups ("pick up where
  you left off" — clicking one focuses that group), footer with the weekly blocked
  count + palette hint. **No mascot** (retired in the rebrand — do not reintroduce).
- **Strong reuse opportunity:** ship these as **one shared web bundle** rendered in
  a web view on every platform, so they stay pixel-identical for free (→ substrate).
- **Acceptance:** newtab shows today's date, favorites, resumable groups, and the
  weekly blocked count; each page's nav links resolve within `blanc://`; utility
  pages open in the transient surface leaving the tab set untouched, and
  activating a favorite from the surface opens exactly one real tab; utility
  pages wear the Sunrise palette.

## F17 — Patron & app icons

- macOS Settings offers five Dock colorways: `sunrise` (default, follows the
  system appearance), `sunrise-dark`, `sunrise-gold` (soft gold in Light,
  polished gold in Dark), `sunrise-spectrum` (a glass ring sun, rays and water
  lines in coral over blue) and `sunrise-amber` (the same in gold and bronze); the last two sit
  on a light tile (Arc's graded gray for Spectrum, cream for Amber) that darkens in Dark. Older ids, including the monogram `gold`, are
  retired; any stale or hand-set retired id falls back to `sunrise`.
- iPhone Settings → Appearance → App icon offers those five plus
  `sunrise-amber-glass` (Sunrise Amber Glass),
  `sunrise-bronze` (Sunrise Bronze) and `sunrise-dawn` (Sunrise Dawn). All eight are
  Icon Composer packages, and iOS itself remembers the choice (D33).
- Patron is optional support and unlocks nothing: Blanc Spaces (F41) is free
  for everyone, and icon variants were never a Patron benefit. Renderers only
  ever see a derived `patronActive` boolean; the entitlement record stays in
  main.
- **Diverges:** purchase rails (D5 — Apple IAP / Play Billing, not Polar, on mobile)
  and icon-switching mechanism (D6 — clean on iOS, limited on Android); the
  iPhone's catalog and standard icon (D33).
- **Acceptance:** A current colorway can be selected; a retired id is rejected
  even when Patron is active.

## F18 — Session persistence & restore

- On relaunch, restore open tabs **and** groups (parallel `groupIds`). **Private
  tabs are excluded** from the file; groups referenced only by private tabs are not
  persisted.
- The desktop shape is `session.json` (`urls` + parallel `groupIds` + `groups`);
  mobile uses its platform store but preserves the same **logical** shape and
  restore behaviour (D8 for eviction/restore of live web views).
- The desktop file carries an optional **`meta`** array parallel to `urls`
  (`{title, favicon}` per tab) so a restored tab is scannable before it is ever
  loaded. Each nested window workspace owns its own `meta` column; metadata is
  never copied into the flat rollback mirror, and it is cleared whenever
  browsing history is cleared.
- **Acceptance:** With 2 groups and a private tab open, relaunch restores both
  groups and their tabs and does **not** restore the private tab.

## F19 — Context menu (link/page actions)

- Link/page actions: open in new tab, open in **background** tab, copy link,
  save/relevant page actions. Children inherit privacy (F4) and open ungrouped
  (F2/F3). OS hand-off
  (D4) honored for `mailto:` etc. Gesture entry point diverges (D7 — long-press on
  mobile vs right-click on desktop).
- **URL-bar menu (desktop only — D20):** the command bar's address input offers
  Undo/Redo, Cut/Copy/Paste, Delete, Select All, plus **Copy Clean Link**
  (copies the field's visible text minus a curated tracking-parameter list —
  `utm_*` and known click-ids, case-insensitive, surviving params byte-intact)
  and **Paste and Go** (clipboard text through the full typed-address pipeline —
  OS hand-off, search-vs-URL heuristic, utility-sheet routing — then the island
  closes).
- **Copy Link shortcut (desktop only — D7):** ⇧⌘C (Ctrl+Shift+C on
  Windows and Linux) and Edit → **Copy Link** copy the current page's exact
  address without opening the command bar, for web and `file:` pages (nothing
  for a blank or internal page, as in the tab menu); the pill says **Link
  copied** for a moment. Chrome gives this chord to DevTools' element picker,
  so no page expects it. Edit → **Copy Clean Link** (⌥⇧⌘C on macOS) copies
  it without tracking parameters (the exact address when there is nothing to
  strip); the pill says **Clean link copied**. Windows and Linux get the menu
  item without a chord, because Ctrl+Alt is AltGr on international layouts.
- **Acceptance:** Long-press/right-click a link → "open in background tab" opens it
  without switching away, ungrouped even when the opener is in a group.
- **Acceptance (desktop):** Copy Clean Link on a URL with `utm_*`/click-id
  params yields the URL without them, other params intact; Paste and Go with a
  URL on the clipboard navigates the active tab and closes the island.
- **Acceptance (desktop):** Copy Link on a web page puts its address on the
  clipboard; on a blank tab the clipboard is unchanged
  (`test/desktop/browser-shortcuts-smoke.mjs`).

## F20 — HTTP authentication policy

- HTTP basic/digest challenges never present a separate Blanc credential
  prompt. Website sign-in forms remain the website's own UI.
- **Acceptance:** Navigating to a basic-auth-protected URL does not raise a
  Blanc prompt; the authentication challenge is cancelled and the protected
  navigation fails. Subresource and proxy challenges are cancelled silently.

## F21 — Telemetry (bounded usage measurement)

- Usage measurement is **on by default, opt-out** (`usagePing`), **packaged
  builds only**, and fire-and-forget (a failed/blocked event never affects the
  app or surfaces to the user). A launch sends `{installId, sessionId, version,
  platform, arch, osVersion}`. During that app session, the client may also send
  each fixed product event once: `{event:'mahjong_play'}` after Mahjong's first
  real free-tile move and `{event:'newtab_layout', layout}` when each start-page
  layout actually renders. `layout` is strictly one of
  `ledger|billboard|shelf|tally`; no arbitrary label or content crosses
  the boundary. Product events are never sent for a private tab. Desktop
  1.31.0 and later may also send `{event:'day1_default'}` and
  `{event:'day1_browsed'}` once per installation within 24 hours of the
  install time recorded in `install.json`, used only to split next-day return
  (see `docs/superpowers/specs/2026-10-09-first-day-retention-signals-design.md`).
  `installId` is
  a random per-install token stored in its own
  `install.json` (not in settings, never synced) — it maps to a device install,
  never a person. `sessionId` is a random 32-bit integer per launch for GA4
  session tracking. The shared `blanc-ping` worker dedupes launches and each
  fixed metric into DAU/WAU/MAU via TTL'd keyed seen flags, retains aggregate
  event totals, and optionally mirrors the same bounded fields to GA4.
- **Pseudonymity guarantees (2026-07-11 audit):** the worker never stores or
  forwards the raw `installId` — it's HMAC'd under the `INSTALL_HASH_SECRET`
  worker secret on arrival (secret unset ⇒ uniques skipped, fail closed), and
  GA4's `client_id` receives only the hash. Per-install `seen:*` flags expire
  at 90d (daily) / 400d (weekly, monthly); only aggregate counters live
  longer. Settings offers a **"Reset install ID"** button (mints a fresh id in
  `install.json`; the install counts as brand new from the next ping). The
  privacy policy (`site/privacy.html`) describes exactly this pipeline — keep
  the two in lockstep. Pre-migration `seen:*` markers (raw UUIDs, some with
  the old 800d TTL) are purged via the worker's bearer-gated
  `POST /admin/purge-legacy-ids` — run to `done:true` after deploy and BEFORE
  publishing the policy page (see the worker README); pre-migration GA events
  carried the raw token, disclosed in the policy's transition note.
- **Acceptance:** With the setting off, no usage event is sent; with the default
  (on), exactly one launch event is sent in a packaged build. A session reports
  Mahjong at most once after a real move and each rendered start-page layout at
  most once; unknown layouts, development builds, and private tabs report
  nothing. Blocking the network changes nothing user-visible; deleting
  `install.json` — or the Settings "Reset install ID" button — resets the
  install identity.

## F22 — Distribution & updates

- Users receive updates without an in-app updater fighting the OS. Desktop uses
  `electron-updater`; mobile is **store-managed** (App Store / Play) — the in-app
  auto-updater is `N/A` on mobile (D9).
- **Acceptance:** A newer version is installable through the platform's normal
  channel; no mobile build ships a self-updater.

## F23 — Zoom / page scaling

- Pages can be scaled. Desktop uses discrete zoom steps (⌘+/-/0). Mobile uses
  native pinch-zoom / reflow (D10). The *ability to scale* is the contract; the
  control is platform-native.
- **Acceptance:** A page can be enlarged and reset through the platform-native
  control.

## F24 — Password AutoFill & passkeys (mobile-gained)

- On mobile, the system **credential provider** (iCloud Keychain / 1Password / etc.)
  and **platform passkeys/WebAuthn** work inside the web view — the desktop
  limitation (vendor code-signature allowlists) does not apply (D12). `N/A` on
  desktop for credential providers; desktop *does* offer **device-bound Secure
  Enclave passkeys** via Touch ID in signed builds (Blanc's own keychain access
  group, not iCloud-synced), with private-tab passkeys ephemeral per D16. F38's
  explicit 1Password SDK bridge is separate from system credential-provider
  AutoFill.
- **Acceptance:** On a login form in a Blanc tab, the OS AutoFill affordance offers
  saved credentials; a passkey sign-in invokes the platform authenticator.

## F25 — Encrypted DNS (DoH)

- A Settings → Privacy control chooses how DNS is resolved: **Automatic**
  (opportunistic upgrade, may fall back to plaintext — no guarantee), **Off**
  (system resolver — the right choice under a VPN that runs its own DNS), a
  **named provider** (Cloudflare/Quad9/Mullvad — strict, hard-fail, no plaintext
  fallback), or a **Custom** RFC8484 template. DoH encrypts lookups between the
  browser and the chosen resolver; it does not hide destination IPs, and it makes
  the resolver a trusted party. Applies to normal and private sessions alike.
- **Acceptance:** With a named provider selected, `one.one.one.one/help` (or the
  provider's equivalent) reports DoH active; a deliberately-unreachable custom
  template fails closed rather than silently resolving over plaintext.

## F26 — WebRTC privacy and call stability

- A Settings → Privacy control sets the WebRTC IP-handling policy: **Standard**
  exposes no addresses beyond the default route's public interface;
  **Compatibility** restores the engine's ordinary public-and-local candidate
  discovery for calls that stutter or fail under the narrower policy, with an
  explicit local-address privacy warning; **Disable direct UDP** additionally
  stops WebRTC from opening direct UDP paths that bypass an application-level
  proxy (not relay-only enforcement). Applied to every tab.
- A separate device-local **Call audio** control chooses the receiver playout
  policy. **Automatic** leaves Chromium's latency/continuity tradeoff untouched;
  **Stable** targets about 400 ms through the standards-track
  `RTCRtpReceiver.jitterBufferTarget` property for smoother speech when a live
  call arrives in bursts; **Resilient** targets about 1 second for severe burst
  arrival at the cost of slower conversational turn-taking. Both explicit
  targets apply only to audio receivers and do not alter video timing or the
  selected IP-handling policy.
- **Acceptance:** On a WebRTC test page, Standard reveals no local/multi-homed
  private addresses; Compatibility exposes the engine-default candidate set;
  with an application proxy configured, Disable-direct-UDP removes direct UDP
  candidates. In a new call begun with Stable selected, each audio receiver
  reports a 400 ms `jitterBufferTarget` while Resilient reports 1000 ms and
  video receivers remain unchanged;
  returning to Automatic writes `null` to receivers managed by Blanc and a new
  call resumes engine-default buffering. A new call started after changing
  either setting uses the new policy.

## F27 — Tab Sync (open tabs from your other devices)

- With Profile Sync enabled and the per-device **"share this device's open
  tabs"** toggle on (**off by default** — a device's tabs never upload without
  an explicit act on that device), each device publishes an E2EE snapshot of
  its open tabs (url, title, group, pinned; http(s) only, bounded) plus a
  separately-budgeted E2EE sidecar of source-rasterized, bounded PNG favicons
  under the sync account. Favicon source URLs never cross devices and remote
  surfaces never load them. Other devices browse it **read-only** — ⌘L panel (the Other
  devices drawer, folded per-device sections), Quick Switcher (ranked below local tabs and
  favorites), start page — and open individual tabs locally. Never a merged
  live session: nothing force-opens or closes remotely. Private tabs never
  enter the snapshot. Toggle-off publishes a retraction; entries prune after
  30 days; a 24 h heartbeat keeps live devices present. Design:
  `docs/superpowers/specs/2026-07-21-tab-sync-design.md`.
- **Adding a device (desktop, 2026-10-16):** a device that already syncs shows
  an eight-character code, valid ten minutes, under Settings → Sync → **Add
  another device**; the new device enters it under **Add this device to my
  sync** and joins without a name or passphrase. The code derives a one-shot
  locator and a wrapping key; the Worker holds only ciphertext. A device that
  already syncs can also **Connect to a different sync with a code** in one
  step, and any synced device can copy a recovery code to the clipboard. The
  name-and-passphrase path remains as the fallback. Design:
  `docs/superpowers/specs/2026-10-16-sync-device-pairing-design.md`. Mobile:
  the same route and code; a QR presentation may be added there.
- **Device names:** every device has one display name, the name the person
  gave it or else the name it publishes (the computer name). Right-clicking a
  device header in the Other devices drawer offers **Rename Device…** (the
  panel's field takes the shown name, selected; Enter saves, Esc cancels, an
  empty name restores the published one); Settings → Sync renames the device
  you are on, which the Island never lists. Names sync as one settings key
  with a clock per device, so two devices renaming two different devices keep
  both, and travel on the focus refresh. A device never publishes its chosen
  name in place of its own. Design:
  `docs/superpowers/specs/2026-10-16-island-lower-section-design.md` §7.
- **Acceptance:** With sharing on on device A, device B lists A's tabs after a
  focus refresh and opens one as a new ungrouped local tab; toggling sharing
  off on A removes A's section from B after the next sync. Adding a device
  with a code stops at an invalid code and offers the passphrase fallback.
  Renaming A on B shows the new name in B's drawer, Quick Switcher and start
  page; renaming it to empty shows A's published name again.

- **iOS (M17, unreleased):** the phone's snapshot publishes its groups, and,
  with Spaces sync on, its `shared` sidecar bound to the snapshot it publishes
  (a membership change gives the snapshot a fresh clock). Another device's
  tabs bound to a shared Space the phone holds are left out of Other devices,
  the start page and the Quick Switcher; a stale binding hides nothing.

## F28 — Vertical tabs

- On desktop, `tabLayout` selects `island` or `vertical`. It defaults to
  `island`, persists on that device, and is never included in Profile Sync.
  Changing it is a live presentation change over the existing main-owned tab
  model: it neither reloads guest content nor creates a second tab/workspace
  store. Mobile uses its native tab overview instead (D19).
- The desktop vertical layout is a **resizable 200–360px full-height left
  rail** in the trusted chrome document, defaulting to 248px. Its invisible
  right-edge separator supports pointer drag, Left/Right and Home/End keyboard
  adjustment, and double-click or Enter/Space reset to 248px. The preferred
  width persists on the device and never syncs. When the window narrows, only
  the rendered width is temporarily capped so the website retains at least
  392px; widening restores the saved preference. The Island remains the only
  address, search, and command surface. Guest tabs and the utility sheet
  occupy the remaining page pane below a 68px safe-area gutter whose color is
  sampled from the active website; the Island floats in that gutter without
  covering website pixels.
  The resting Island plus its panel and palette share the remaining website
  pane's centerline; find remains page-scoped, centered in that pane and capped
  at 560px. A subtle, noninteractive inset fade along the rail's right edge
  gives the pane depth without reducing website width. At the
  supported 640×480 minimum, the pane is 392px wide and the visible find
  capsule fits within 368px of it without touching the rail. The expanded
  Island footer has an accessible two-way vertical-tabs toggle, while the
  rail's top bar holds the current Space's mark (the only place it shows; the
  resting Island never does), opening the Spaces menu below it; with no Spaces
  yet it shows the Spaces glyph) and, at its far end, an accessible sidebar icon that turns vertical
  tabs off. On Windows and Linux the main-menu button leads the row. The rail's
  footer has **New tab** and, beside it, **New group**, which starts a group
  from the current tab (or every selected tab) like the tab menu's Move to
  Group → New Group…. The top bar and group labels use spacing instead of
  divider rules. `⌘⌥V` on macOS / `Ctrl+Alt+V` elsewhere toggles the layout
  from anywhere.
- Settings → General → Island offers **Vertical tab text size**: Default
  (12.5px), Large (15px), and Extra large (18px). Tab titles and group labels
  grow together, with taller rows to fit. The device-local choice applies to
  all open windows immediately and survives restart; it never syncs.
- The rail renders local tabs from the canonical tab order: ungrouped pins,
  then named groups (group pins first) and runs of ungrouped tabs in tab order,
  followed by the new-tab action. As in the island, each group is a tinted
  block and runs of ungrouped tabs are plain rows with no heading. Rows expose favicon and title plus active, loading, private, pinned,
  audible, and muted states. Directly hovering a genuinely truncated title
  starts a delayed, reduced-motion-aware reading pass to its hidden end;
  fully visible titles stay still and pointer exit restores the ellipsis.
  Group headers fold/unfold, including an explicit collapsed-active state.
  Remote-device tabs stay in the Quick Switcher and start page; they never
  become rail rows.
- Pointer actions switch, close, middle-click close, create a new tab, and
  fold/unfold groups. Drag reorder follows F3's rule: tabs may move between
  groups and the ungrouped places between them, never across the pinned boundary; a
  pin-crossing drop is rejected without changing order, membership or pinned
  state. Pin/unpin, mute/unmute, duplicate, and group membership editing
  remain available through the Island and native menus in the first rail
  release.
- A rail activation atomically dismisses any panel, palette, find capsule, or
  utility sheet, activates the requested tab at most once, and focuses its
  content — including when the row already represents the active tab. Primary
  row controls and their close actions are accessible siblings. Primary focus
  roves with Arrow keys and Home/End; Enter/Space activates; Escape returns
  focus to the active page.
- **Acceptance:** The desktop scenarios in
  [`acceptance/vertical-tabs.feature`](./acceptance/vertical-tabs.feature)
  verify the default, persistence, no-sync rule, constrained rail resizing and
  reset, non-destructive narrow-window cap, overflow-only title hover reading,
  no-reload layout switching,
  guest/sheet/panel/palette/find geometry (including 640×480), canonical row
  states and actions, group/private/loading/audio behavior, accepted and
  rejected reorder paths, activation cleanup/focus, and keyboard flow.

## F30 — Browser Favorites migration

- A fresh profile offers to bring Favorites across during first run, and the
  Favorites sheet keeps the same import available afterward. **Discovery is
  itself user-initiated:** Blanc never reads another browser's profile
  directory until the person asks it to look, so opening the Favorites sheet or
  reaching the first-run walkthrough's import step (F36) touches nothing on its
  own. On desktop the Favorites sheet's ask is opening its **Bring my stuff to
  Blanc** dialog, which lists the profiles it finds in its From menu (owner,
  November 16, 2026; before then a separate Look for other browsers button
  was the ask). The existing universal
  bookmarks-HTML import remains the fallback for browsers or platforms whose
  live profile format cannot be read directly.
- Desktop directly supports Google Chrome, Microsoft Edge, Brave, Chromium, and
  Vivaldi profiles. Discovery and file reads stay in the main process. Internal
  pages receive only an opaque source id plus browser/profile labels — never a
  filesystem path or raw profile data. A profile's Favorites are read from its
  local `Bookmarks` file and from `AccountBookmarks`, where recent Chrome keeps
  bookmarks saved to a signed-in Google Account; a profile with either file is
  offered, and one with both imports them together, skipping account entries
  whose URL the local file already has. The account file only ever adds: beside
  a readable `Bookmarks` file, one that is blocked, gone, too large, or
  malformed is left out, and the profile imports as it would without it.
- Import is explicit, add-only, and idempotent. Only `http:`/`https:` Favorites
  are accepted; immediate folder names and valid creation dates are preserved.
  Existing URLs win, duplicates in the source are skipped, and passwords,
  history, cookies, sessions, and browser settings are untouched.
- Input is bounded before and during parsing: a 20 MiB file cap, a 100,000-node
  traversal cap, and a depth cap, each applied to every file on its own. The selected opaque id is rediscovered and
  matched in main immediately before reading, so a renderer cannot substitute
  an arbitrary path.
- Source discovery diverges by platform (D22), but every implementation must
  keep imports user-initiated, data-scoped, deduplicated, and path-isolated.
- **Acceptance:** Import a detected profile containing nested folders,
  unsupported internal URLs, and existing Favorites. Blanc copies only the
  supported web Favorites, keeps their immediate folders, and a second import
  creates no duplicates.

## F31 — Quiet Tabs

- A tab nobody has looked at for a while may have its **renderer discarded** to
  give its memory back; the tab itself stays in the session, in the pill, in the
  rail, and in the switcher. Coming back to it rebuilds the page.
- The delay is a setting — **Quiet inactive tabs**: off / 30m / 1h / 6h,
  default 1h — plus a manual `/sleep` command that quiets every eligible
  background tab now. The command skips only the waiting; every safety exclusion
  below still applies, and it works while the setting is off. Turning the setting
  off stops *future* quieting: it never wakes an already-quiet tab and never
  discards its recovery data.
- **Never quieted:** the active tab; a tab playing, having played, or muted
  media; a pinned tab; a tab with unsaved input anywhere in its frame tree, or
  whose page objects to unloading; a tab whose last page came from a form
  submission or an error; a tab with a pending permission prompt; a tab in an
  opener/child family, including a popup window that is not a tab; a
  deep-scrolled page.
- **What coming back promises:** identity, title, address, and back-history
  return, and the page is **reloaded** — not resumed. Scroll and typed values
  return on ordinary static documents and are explicitly not promised on
  virtualized feeds (D23). A private tab comes back **where** it was, not **how**
  it was: private tabs retain no page state.
- **The state is dim-only on screen, and it is called "quiet"** everywhere a
  screen reader can meet it — the panel row and the vertical rail row each dim
  as one unit, restoring full strength on hover/focus (the row is about to
  wake), with `, quiet` in each accessible name. There is no per-row text
  marker, glyph, or pictogram: the word markers that used to ride beside
  `private` were removed 2026-08-18 (the repeated labels read as junk once a
  restore quiets most rows at once). The known cost — a fully-restored list
  dims uniformly and reads as ordinary styling until some tabs wake — is
  accepted: waking is transparent, so nothing is lost by not noticing. It is
  deliberately unmarked on the pill dots, in the Quick Switcher, in the native
  window menu, and on the start page.
- Restored sessions come back quiet: after a relaunch only the active tab loads
  (F18).
- The *behaviour* is D8; *who decides when* is D23.
- **Acceptance:** the scenarios in
  [`acceptance/quiet-tabs.feature`](./acceptance/quiet-tabs.feature) verify
  sleep/wake identity, the active tab never quieting, the exclusion outline,
  `/sleep` with the panel open, the quiet affordance and its accessible name, the
  settings outline including off, lazy restore, private sleep→wake isolation, no
  page state in `session.json` / the sync snapshot / `tabs:updated`, and a real
  drop in renderer-process count.

## F32 — Independent desktop windows

- Desktop may own multiple native browser windows. Each window has one stable
  workspace id and independently owns its tabs, groups, active selection,
  Island overlay, utility sheet, permission surface, focus state, and layout
  geometry. A command or IPC message originating in one window cannot mutate
  another window's workspace.
- **New Window** (`Cmd/Ctrl+N`) creates an ungrouped newtab in a fresh native
  window. Closing a secondary window destroys that workspace and its live web
  contents; it does not close or select tabs in another window. The primary
  macOS workspace retains the existing dock-reopen behavior. Windows and Linux
  have no Dock reopen, so closing the primary window while another window is
  open destroys it like a secondary. On Windows and Linux, closing the last
  open window quits Blanc, so that window keeps its saved tabs for the next
  launch exactly as Quit keeps them (F18).
- `session.json` persists all non-private window workspaces in its v2 `windows`
  array plus `activeWindowId`. The exact five-key flat mirror remains the
  rollback view of the focused window, so a 1.0.x writer can still take
  precedence without resurrecting stale secondary windows. Relaunch restores
  each workspace separately and fronts the previously focused one.
- Native multi-window support is a desktop window-model feature (D11); phone
  platforms are N/A, while a future tablet/foldable implementation may define
  its own windowing contract.
- **Acceptance:** the scenarios in
  [`acceptance/multi-window.feature`](./acceptance/multi-window.feature) verify
  independent ownership and removal on close, plus a real process relaunch that
  restores two workspaces without mixing their tabs.

## F33 — Local desktop profiles

- Desktop has one permanent **Personal** identity plus up to 15 named local
  profiles. Existing installs become Personal without moving or copying any
  shipped root file. Names are presentation; opaque ids own storage and session
  partitions.
- Named profiles isolate cookies/site storage, Favorites, history, download
  metadata, remembered permissions, normal tabs, and private tabs. Their normal
  Chromium partitions persist independently; each private partition is
  non-persistent and isolated from both Personal and other profiles.
- Settings, Supporter status, telemetry consent/install identity, app icon, and
  network/presentation preferences remain device-level. The existing Profile
  Sync account and remote-tab surface belong only to Personal; named-profile
  records and tabs never enter that consent boundary.
- Profiles are created/opened from Settings or the native Profiles menu. A
  named profile can be renamed inline. Permanent deletion requires typing its
  current name exactly, closes its windows, preserves downloaded files, removes
  its product records and Chromium storage, and removes its saved workspaces.
- Deletion is crash-resumable: a device-level marker is synchronously persisted
  before any window closes. While marked, the profile cannot open or restore;
  incomplete cleanup retries during the run and at the next launch.
- Local profiles rely on the desktop multi-window/session model and are N/A on
  the phone ports (D25).
- The Spaces menu and Quick Switcher can open a Space in a window of its own
  profile. The New Space editor can create an empty Space in another profile
  (F41).
- **Acceptance:** the scenarios in
  [`acceptance/local-profiles.feature`](./acceptance/local-profiles.feature)
  exercise Settings creation, per-profile Favorites, normal/private partition
  isolation, inline rename, exact confirmation, and deletion of windows,
  registry identity, and saved workspaces, plus a real relaunch that restores a
  space into the same isolated profile session.

## F34 — Glance reference pane

- Desktop can show one other tab from the same native workspace as a temporary
  **floating card** over the active page: a quick look at another page without
  leaving the one you're on. Side by side always means Split View (F53); Glance
  is the card. The card is large and centered below the Island at first (up to
  1,100 px or 80% of the page area wide), drawn like a Split View pane:
  rounded corners, a 1 px border (darker while it has focus) and a soft shadow.
  The page behind stays visible and usable: clicking or scrolling it never
  closes the card. Over a visible Split View (F53) the card floats over every
  pane. (Design: `docs/superpowers/specs/2026-10-20-floating-glance-design.md`.)
- A person chooses the exact tab from a dedicated local-tab picker that excludes
  search, history, Favorites, commands, and remote tabs. The native View menu
  exposes **Open Glance… / Close Glance** with `Cmd/Ctrl+Shift+G`, so the
  feature is reachable on macOS, Windows, and Linux; `/glance` opens the same
  picker (the Change picker while Glance is open) and `/glance <text>` opens it
  filtered to the text; a link's context menu offers **Open Link in Glance**
  after **Open Link in New Tab**, with the same hand-off and forbidden-URL
  guards, opening the link in the opener's profile and private flag, ungrouped
  (F3). The picker is a dialog named by its heading; its rows share the ⌘L
  panel's vocabulary (quiet tabs dimmed with the word only in the accessible
  name, private tabs with the chip, a tooltip of title and host, names joined
  with commas), arrow keys move the highlight without re-announcing the count,
  and a chosen quiet tab's row says "Opening…" while it wakes.
- The card can be moved by dragging its header and resized from any edge or
  corner (never below 360 × 280, always inside the page area). The next Glance
  opens at the size and place the last card was left, remembered once per
  device as a share of the page area and never synced; double-clicking the
  header resets it. A focusable **Move or resize Glance** control moves the card
  with the arrow keys (16 px, 64 px with Shift), resizes it with Option/Alt and
  an arrow, resets it with Enter, and announces each change.
- The header carries the GLANCE label, the site (favicon and host, with the
  private chip for a private tab), **Back** and **Reload** / **Stop**,
  **Change**, **Open as tab**, **Keep as split** and **×**. As the card narrows
  the three actions become icons, then the GLANCE label hides, then the host;
  Back, Reload, × and the private chip never hide. Accessible names begin with
  the visible words, and right-clicking the header opens the Glance tab's menu.
- **Open as tab** (or choosing the Glance tab from the Island dots, ⌘1–9 or the
  ⌘L list) ends the Glance and makes its page the current tab; the page it
  floated over stays open as an ordinary tab. **Keep as split** turns the two
  pages into a fresh 50/50 Split View, main page first. Switching to any other
  tab closes the Glance; switching back doesn't bring it back. Closing the main
  page makes the Glance page the current tab.
- **Escape** closes the Glance only from the card's chrome (its header and
  controls); inside the Glance page Escape stays the site's. **×** and
  `Cmd/Ctrl+Shift+G` close it from anywhere. A closing card disappears at once.
- Browser commands follow the focused pane. With keyboard focus in the Glance
  page, Reload and Hard Reload, Close Tab, Find, zoom, Print, Back and Forward
  (`Cmd+[` / `]` on macOS, `Alt+Left` / `Right` on Windows and Linux), the
  1Password fill and its hint, and mouse gestures act on it; Close Tab there
  closes the Glance tab and the Glance ends. ⌘L and the Island, New Tab, ⌘1–9,
  the shield popover, the blocked count and the tab-scoped slash commands stay
  on the main page. Find and a 1Password message about the Glance page sit
  over the card; a 1Password message belongs to the pane it is about.
- A tab the Glance page opens in the foreground (`target=_blank`,
  `window.open`, Cmd/Ctrl+Shift-click) becomes the Glance; the previous one
  stays open as an ordinary tab and the main page is untouched. Background
  opens stay in the background.
- The card's chrome fades in (a 140 ms fade; none under Reduce Motion) and
  closes at once. The Island hides and reveals as usual under Auto-hide while a
  Glance is open, in either style. Glance never crosses window/profile
  ownership, never survives native-window teardown or session restore, and a
  visible Glance tab is never made quiet (F31).
- On iOS (D30), hold a web link and choose **Open Link in Glance**, or
  choose **Open in Glance** for another tab in the same window and privacy
  mode. The Island stays with the original page. In compact layouts, swipe
  the header up to make the reference current or down to dismiss it. The
  buttons offer the same actions. Scrolling the page leaves the card in place.
  Dismissing keeps both tabs open. Wide layouts add moving, resizing and
  **Keep as split**. Glance is unavailable over a split.
- On iOS, the **Meet Blanc 2** event opens **Meet Glance** after the
  welcome flow. The only accepted event link is `blanc-events://glance`.
  The local page `blanc://glance/` opens in the same browsing mode.
  Both the live card and the expanded tab are titled **Glance**.
  Until January 19, 2027 at midnight in the device’s time zone, this
  page shows the Kickturn teaser and launch date. At launch it reveals
  the interactive introduction in place, including on return to a
  background tab. On compact cards, start either swipe on the **Glance**
  title at the top. Swipe up to open as a tab or down to go back.
  Switching Day and Night changes just the sample scene. Opening as a tab
  keeps that choice. Closing the card leaves the tab available for the next
  visit. If a split is active, the pair stays intact and a Start Page hosts
  the card.
- **Acceptance:**
  [`acceptance/glance.feature`](./acceptance/glance.feature) opens a specific
  tab through the dedicated picker as a centered card over the whole main page
  (F34-2), keeps it on screen as the window changes (F34-3), moves, resizes and
  resets it and remembers where it was (F34-4, F34-5), closes it on a tab
  switch and opens it as the tab (F34-6 to F34-8, F34-15), saves a move and hides the card at once whichever way the Glance ends (F34-16), shows nothing of a window's first Glance until its card has drawn (F34-17), announces Open as tab and Keep as split once (F34-18), keeps the card still while a pushed Island slides in (F34-19), keeps Escape in the
  page and closes from the header (F34-9), leaves the page behind usable
  (F34-10), compacts the header and moves it from the keyboard (F34-11,
  F34-12), anchors find to the card (F34-13) and fades in and closes at once
  (F34-14). The F34-1 scenarios keep proving that reload, close, find, zoom,
  Back, the 1Password fill and gestures follow the focused pane, that
  foreground links from the Glance page open into Glance, that the header's
  Back, Reload and menu address it, that picker rows read like the panel's,
  and that `/glance` and **Open Link in Glance** reach the picker and the card.

## F35 — Start page and its widgets

- The Start Page is **Billboard**: a live clock, the week's blocked count on
  the line under it ("121 ads blocked this week", the count alone), the
  person's tab groups, and locally ranked frequent-site tiles. The earlier
  Ledger, Shelf and Tally layouts are retired (desktop, after v1.50.0; from the fork's
  V24 and V26 of 2026-11-13); what they showed comes back as optional
  **widgets**, cards switched on in Customize: **Favorites** (up to eight in
  columns, or every favorite in a sized card) and **On your other devices**
  (tabs grouped under each device, three a device then "N more tabs").
  **Sent to this device** is an inbox card that shows whenever something
  waits. On a window 1200 px or wider the cards sit in a column on each side
  of the page, clear of the header and footer; narrower, the two columns sit
  side by side under the clock, and they also go there when fewer than three
  shortcut tiles would fit beside them. Each card has a grip: drag it, or use
  its arrow keys (Up/Down within a column, Left/Right across, announced).
  Favorites and other devices resize by their bottom edge onto 240, 360, 480,
  600 or 720 px. Customize sets the **shortcut count** with a − / + stepper
  from 1 to 12 (default 6); Billboard draws the sites it has, in centered rows
  of at most six, and Customize says "N sites so far. More appear as you
  browse." when it has fewer. Over the person's own image or a Color fill the
  cards are glass, small text over the image takes whichever ink stands out
  more against the image behind it, and the footer sits in a fade; tray and
  footer inks keep 4.5:1 over pure black and pure white. The widget choice
  (`newtabWidgets`) is device-local, never synced; a profile that never stored
  one gets it once from its synced `newtabLayout`: Ledger → Favorites and
  other devices, Tally → Favorites, Shelf → Favorites and twelve shortcuts,
  Billboard → none. `newtabLayout` itself stays stored and synced for older
  builds. Billboard
  derives up to the shortcut count of hostname-level sites from the active local profile's
  on-device history, ranked by visit count with recency as the tie-breaker. A
  short site name labels each tile: the bounded local title's first segment
  when it is 20 characters or fewer, otherwise the domain's first label. The
  full title stays the tile's tooltip and accessible name. The tiles wrap into
  centered rows of at most six, fewer where widget columns sit beside them. A bounded
  profile-local cache reuses sanitized 32 px favicon pixels captured during
  normal visits;
  rendering the row never starts a favicon request. A
  hover/focus dismiss button stores only a bounded hostname list in that
  profile's `blanc://newtab` localStorage; it does not delete history, sync,
  emit telemetry, or contact a favicon service. Clearing history also clears
  its cached Billboard artwork. Private Billboard tabs receive
  no history-derived sites. The page re-inks under the light, dark, and
  private themes.
- **Start Page pins.** Up to eight pages can be pinned to the front of the
  shortcuts and the Favorites card, from four places: a Billboard tile's pin (on the corner opposite its
  ×, which pins the page the tile opens, the site's page visited last, under
  its title), a
  favorite's pin in the Favorites card (at the end of a row), the Favorites page's **pin**/**unpin** row action, and the
  tab right-click menu's **Pin to Start Page**/**Unpin from Start Page** (web
  pages in non-private tabs only, like **Save to Favorites**, and unavailable
  for a new pin once all eight are taken). Billboard and the Favorites card draw the pins first,
  newest first, so a fresh pin always shows, as far as each has room (the
  shortcut count; eight in the Favorites card); Billboard follows them with the ranked sites
  whose site isn't already pinned and the Favorites card with the
  Favorites that aren't pinned, in Favorites order. A pin's button stays on
  show, filled; a pinned Billboard tile can be unpinned but not hidden. The
  Favorites page marks a pinned favorite beside its date. A pin is an http(s)
  URL and a name of at most 200 characters, with an icon only from the
  profile's own Favorites or history cache. Main keeps the list in each local
  profile's `start-page-pins.json`: never reported, kept when history is
  cleared, and removed with a named profile. Profile Sync carries the Personal
  profile's list inside the end-to-end-encrypted settings payload
  (`startPagePins`) as one value with one clock, so the newest change wins
  whole; a Blanc that predates it drops the value on upload and the next newer
  device restores it. Only the
  Start Page and the Favorites page reach it (`pages:pins:*`), and open
  copies of both redraw when it changes. Private start pages draw the pins
  but never change them.
- The Start Page uses **Inter** for text that previously used the
  shared JetBrains Mono role, including the shared footer and onboarding. This
  override is local to the new-tab and standalone Mahjong documents; other
  internal pages and browser chrome retain their existing typography. The one
  deliberate exception is Mahjong's tile faces: character numerals and wind
  badge letters are game artwork and keep the bundled JetBrains Mono (at its
  ExtraBold weight), while the game's meters, sheets, and dock labels use
  Inter. Desktop
  acceptance exercises the page, with each widget setup, at the default and minimum supported
  sizes and on both sides of its responsive breakpoints, with realistic long
  Billboard titles, and rejects horizontal overflow, unreachable text, or
  unintended clipping.
- A widget change made in Customize reaches every open Start Page at once.
- The footer has a separate **Play Blanc Mahjong** link, beside the Customize
  button. It opens `blanc://mahjong/` in a new managed tab and leaves the
  Start Page intact. Private tabs open
  `blanc://mahjong/?private=1` in the private session. Direct game URLs remain
  valid. A stored `newtabLayout: mahjong` migrates once to Billboard with a
  fresh Sync clock; later Mahjong values from old clients are rejected. Saved
  boards remain in local game storage and are offered by Mahjong's Continue
  prompt rather than opening automatically. Historical layout-use data remains.
- Mahjong uses quiet, locally synthesized cues for tile selection, matching,
  blocked moves, hints, undo, new deals, and wins. Its in-game sound control is
  on by default and persists only in the Mahjong page's `localStorage`; private
  tabs keep that preference ephemeral with the rest of their page storage.
- When F21 is enabled, the first real free-tile move in an app session reports
  the fixed `mahjong_play` metric. Desktop after v1.50.0 stops reporting `newtab_layout`
  (there is no layout left to choose); the Worker still accepts it from older
  builds. No game state is reported, and private tabs report nothing.
- The Start Page may never scroll horizontally, at any window width; narrow
  windows compact insets, wrap rows, and stack the widget columns rather than overflow.
  At supported browser zoom levels, Mahjong's standalone controls and board
  remain reachable through vertical scrolling.
  Empty feeds remove their section — row, label, and card — except
  Favorites: the Favorites card shows "Favorite a page with ♥ to pin it
  here" when there are none. Billboard, which shows recent sites, shows no
  hint. Private start pages show no Patron pill and no blocked counts.
- **Play the Sunrise when Blanc opens** (desktop, Settings → Appearance; off
  by default, device-local, never synced). When on, the first visible,
  non-private Start Page within 30 seconds of launch draws the website's
  opening Sunrise once over its finished layout: the sky warms, the horizon
  draws in, the disc rises and the rays open, then the scene fades onto the
  page (about 2.7 seconds). It is cut from the app's own Sunrise mark and
  never uses the website's files or wordmark font. Its sky fades in from and
  back out to the page itself, wallpaper included. It takes no pointer
  input, ends at the first click or the first key the page receives
  (browser shortcuts such as ⌘L go to the browser and let it finish), never
  delays startup or a link opened at launch, and is skipped entirely when
  the system asks for reduced motion.
- Billboard centres whatever it shows (clock, blocked line, groups, recent
  sites) vertically between the window top and the footer; on a short window
  it stops just below the brand row rather than sliding under it.
- Non-Patron, non-private start pages show one "Become a Blanc Patron" pill
  at the end of the footer's left group, whatever the widgets. The × at its end
  hides it on that device for 90 days, after which it returns.
- After first run, Personal non-private start pages show one moving-in
  checklist, whatever the widgets: a "Finish setup" pill in
  the footer's left group, after the version, whose popover opens upward with
  the full list and its 0/2 progress. Customize stays alone in the centre. Living in the footer, it never covers content, at
  any window size. It tracks the device-local, once-completed states of Sync
  and Bring Your Tabs. The × at the pill's end hides it permanently on that
  device. It retires after the pill briefly reads "All moved in", without
  opening the popover on its own. The standalone game omits it.
- **Acceptance:**
  [`acceptance/newtab-layouts.feature`](./acceptance/newtab-layouts.feature)
  turns each old layout into its widgets, shares a widget switch across open
  Start Pages, steps the shortcut count, moves a card by keyboard clear of the
  shortcuts and footer, verifies
  Billboard's local frequency ranking, dismissal and pinning, pins from a
  favorite tile, the tab menu and the Favorites page leading the
  Favorites card, and confirms that the
  footer opens a standalone, playable 144-tile Mahjong deal.

## F36 — First-run onboarding

- A genuinely fresh profile is offered a six-step walkthrough over the start
  page: default browser, import, the island, ad blocking, privacy, and theme.
  It appears exactly once — the completion marker is the same first-run record
  the privacy choices commit to, so skipping and finishing both seal it — and
  profiles that completed first run (including every pre-existing install) are
  never asked.
- The privacy step carries the mandatory consent choices (search suggestions,
  usage measurement); **no network feature they govern starts before the choices are
  saved**, skipping records exactly the values on screen, and the walkthrough
  closes only on a confirmed write. The import step embeds F30's migration
  with its explicit-discovery rule intact: no other browser's profile is read
  until the person asks to look, and the universal bookmarks-file import is
  offered from the start. The import step also offers **Bring your open tabs…**
  as a separate F40 handoff before or after F30 Favorites import. F40 does not
  depend on completing a Favorites import first.
- Ad-blocking and theme choices apply live during the flow through the same
  validated settings paths as Settings itself; the default-browser step uses
  the OS registration only where the platform genuinely supports it and
  renders inert where it cannot (unpackaged runs, Linux).
- The walkthrough is modal but honest: the page behind it is inert while it is
  open, motion respects `prefers-reduced-motion`, and the blocking-preparation
  surface keeps precedence when startup is unsettled. It can be replayed from
  Settings at any time; a replay shows the saved values, and edits re-save.
- **Acceptance:**
  [`acceptance/onboarding.feature`](./acceptance/onboarding.feature) shows the
  walkthrough to a fresh profile once, proves skip records the privacy
  choices, never re-asks a completed profile, and verifies the import step
  reads nothing before the explicit ask. F40's onboarding handoff is covered by
  [`acceptance/tab-migration.feature`](./acceptance/tab-migration.feature).

## F37 — The blank tab shows where to type

- A tab with nothing loaded presents its island as a place to enter text, not
  as a label naming the tab. The resting island carries a prompt in
  placeholder ink — visually distinct from the ink a loaded page's address is
  drawn in — so "this is where you type" and "this is where you are" are told
  apart without hovering, clicking, or prior instruction.
- Typing a printable character while a blank tab has focus begins entry: the
  island opens with that character already in it, so nothing typed is lost and
  the person never has to find the island first. Ordinary shortcuts,
  navigation keys, and text-entry modifier layers keep their meaning — an
  AltGr or Option character is text, not a command — and an open modal keeps
  its own keys.
- The island also advertises that it accepts commands, and the affordance that
  says so is itself the demonstration: invoking it opens the island on the
  command list rather than merely naming the character that would.
- Only the empty state changes. A tab showing a page keeps an island that
  states where it is, unchanged.
- **Acceptance:**
  [`acceptance/blank-tab-affordance.feature`](./acceptance/blank-tab-affordance.feature)
  shows the prompt and the commands affordance on a blank tab, proves that
  typing on a blank tab whose *page content* holds focus opens the island
  carrying that character, and that the commands affordance opens the command
  list.

## F38 — Fill a login from 1Password (desktop)

- On macOS, Windows, and Linux, Blanc can ask the user's installed 1Password app for Login items that
  match the active HTTP(S) page, then fill the selected item's built-in username
  and current-password fields. This is an explicit bridge to the user's existing
  1Password account, not a Blanc password store: Blanc cannot provide the
  feature without that account and app (D26).
- The integration is off by default, device-local, and never Profile Synced.
  It starts only from **View → Fill Login from 1Password**, the platform shortcut
  where one is safe, or `/1password`; there is no background lookup, automatic
  fill, save/update, password generation, TOTP, passkey, payment-card, bulk
  export, or service-account flow.
- Before asking 1Password for anything, Blanc must find a safe login target in
  the focused top-level document. It honors each saved website's
  `AnywhereOnWebsite`, `ExactDomain`, or `Never` behavior, keeps matching
  one-way from a saved parent site to its subdomains, and never guesses across
  sibling or parent domains. Signup/new-password, ambiguous, hidden, search,
  and newsletter fields fail closed; a heuristic current-password target needs
  an extra confirmation.
- If several Login items match, a native picker shows at most ten choices. The
  page never receives vault/item identifiers or candidate data. Only the chosen
  username/password may reach a dedicated isolated world, and only after the
  window, tab, navigation, URL, document, and exact DOM elements are
  revalidated. No credential is written to disk, sync, logs, telemetry, crash
  reports, or chrome-renderer IPC. The same explicit flow may be used in a
  private tab without changing private-history/session rules.
- **Acceptance:**
  [`acceptance/platform-services.feature`](./acceptance/platform-services.feature)
  verifies off-by-default behavior, saved-website policy, bounded selection,
  target-change cancellation, signup refusal, and absence of persistence or
  background access. A release additionally needs a signed packaged test with
  a real installed 1Password desktop app on each platform it ships on, and each
  platform's native smoke test must prove the broker loads the pinned SDK.

## F39 — Certificate safety

- Invalid certificates are rejected with a safety interstitial and certificate
  problem details.
- **Public sites:** no way past the warning is offered.
- **Local and private-network `https:` addresses** (loopback, RFC 1918,
  link-local, 100.64.0.0/10, IPv6 unique-local and link-local, single-label
  names, `.local`, `.lan`, `.internal`, `.home.arpa`): an **Advanced**
  disclosure offers **Continue to <host:port> (unsafe)** for an allowlisted set
  of certificate errors (untrusted issuer, name mismatch, local self-signed,
  date, weak signature, validity too long, non-unique name). Revoked and
  generic-invalid certificates, and hosts already verified as trusted during
  the current run, keep the hard stop.
- The choice lasts until the app quits, is never stored or synced, and applies
  only to that origin and that exact certificate while its validity status is
  unchanged. Private browsing keeps its own, separate choices.
- A page loaded after continuing reports **Not secure** until that document is
  replaced, even if the choice is later withdrawn; **Stop allowing** withdraws
  it.
- A frame with an invalid certificate is refused without replacing the page
  around it.
- A page loaded after continuing can open WebSockets to that same origin and
  certificate; a WebSocket never offers or records a choice of its own.
- A pop-up window a page opens (such as a separate console window) uses the
  choice made in its tab for that origin and certificate, for its page and its
  WebSockets. A pop-up never offers or records a choice of its own, so any
  other certificate failure in it is refused.
- This does not reproduce Chromium's HSTS refusal: platforms that cannot read
  the engine's HSTS state must not claim it.
- **Acceptance:** [`acceptance/site-certificate-safety.feature`](./acceptance/site-certificate-safety.feature).

## F40 — Bring Your Tabs (direct open-tab migration)

PR #205 originally used F39 for migration. F40 resolves its collision with the
existing certificate-safety scenario; historical PR evidence retains its old IDs.

- A person explicitly chooses a supported Chromium-family browser profile.
  Blanc reads that profile's newest restorable open-tab session only after the
  selection; it does not use bookmarks or require source-browser preparation.
- The Tabs step preserves source-window/tab order, exact duplicates, pins, and
  named source groups. The renderer receives bounded titles, hostnames, opaque
  candidate IDs, source-window/group labels, and selection state—never full
  URLs or source filesystem paths. Inputs are bounded to 500 candidates.
- A normal source-browser quit is requested only when a read-only preflight
  proves a saved/restorable session exists. Blanc never force-quits or modifies
  the source profile, never promises automatic reopening, and never imports an
  older snapshot after post-quit verification fails.
- Eligible source groups seed editable Blanc Named Groups. Everything else
  remains ungrouped until the person creates, renames, or moves it; no bookmark
  folders, placeholder groups, cloud organizer, or hidden semantic-model promise
  participates in v1.
- Apply creates tabs/groups transactionally in preview order and never writes
  Favorites. Imported tabs are quiet and viewless; only the first selected tab
  wakes. Only after that successful apply does Blanc mark the device-local
  moving-in checklist task complete. Saving the result as a space (F41)
  remains a separate gesture. (F45 Arc Spaces import is the one exception: it
  creates spaces directly.)
- **Acceptance:**
  [`acceptance/tab-migration.feature`](./acceptance/tab-migration.feature)
  covers explicit session reads, quit safety, duplicate/order/group fidelity,
  opaque renderer projection, transactional apply, ownership/cancellation,
  onboarding, and the separate workspace handoff.

- **iOS (M17, unreleased): Bring a Space.** The phone has no other browser
  to read; F40 there means bringing another device's Space. With Spaces sync
  off, the Spaces menu and Quick Switcher list the library's Spaces under the
  device that made each; a review sheet (one read, never merged or saved)
  shows its groups and tabs, and **Bring to iPhone** copies it as an unlinked
  local Space with quiet tabs. With Spaces sync on, every library Space is
  already on the phone.

## F41 — Blanc Spaces (desktop)

- A **space** is a named, saved set of one window's tabs and groups in the
  current profile; a profile holds at most 25. Creating, saving, importing,
  switching, renaming, reordering and deleting spaces is free for everyone.
- Each space has a **colour** (any `#rrggbb`; eight presets) and one of
  sixteen **symbols**. Missing or invalid values get the first unused preset
  and symbol in list order, written once on load. The drawn ink is derived so
  the symbol and name reach 4.5:1 against every surface they sit on and their
  own wash, in light, dark and private; the stored hex is never changed.
- The resting Island shows no space mark, so the closed Island stays short
  (owner decision, November 11, 2026); the ⌘L footer's icon-only Spaces
  button (the current space's tile, or the planet in no space) opens the
  **Spaces menu** below the Island (never covering it), and
  the Quick Switcher matches space names. With vertical tabs, the rail's top
  bar shows the current space as a **mark** (symbol and name on its colour; a
  window in no space shows the quiet grey Spaces glyph), which opens the same
  menu, lined up under it and hanging just below the mark and the Island.
- The menu edits in place (name validated as you type, preset and custom
  colours, symbols; changes apply live), deletes immediately with **Undo**
  (which also puts the window back in the space), reorders by drag or
  Option/Alt+↑/↓, and asks before a switch would close unsaved tabs, leading
  with saving them. Motion follows Reduce Motion (cross-fade only).
- Opening a space swaps it into the current window in place. While a window
  is in a space, its tab set autosaves into it; private tabs are never saved.
  A space is in at most one window at a time: opening one held by another
  window focuses that window.
- Switching away from a window whose ordinary tabs are in no space asks first:
  save them as a space, open the target in a new window, or close them and
  switch. Up to two recently left sets (16 live tabs) stay resident so
  switching back keeps their pages as they were.
- Deleted spaces stay in Recently deleted for 7 days, where they can be
  restored or forgotten.
- A tab's menu has **Move to Space ▸** once the profile has a space, listing
  every space with the window's own checked. Choosing another moves that one
  tab, live, to the end of the space, ungrouped; the window stays where it
  is. A space open nowhere is set aside to receive it. Private tabs never get
  the item; it is disabled for a window's only tab, a page using the camera
  or microphone, playing sound or sharing its screen, one with a popup open,
  or one being quieted, and a space whose window is closing or mid switch is
  a disabled row (#1060). The space's record is written, with the tab, and
  checked before the tab leaves its window; a failed write moves nothing.
  **New Space…** at the end of the submenu opens the name, colour and symbol
  editor with a fixed **With this tab** start. Creation saves the tab in the
  new space before moving it live, without switching this window. It remains
  available when the current space is the only one; creation is disabled at
  25 spaces. Cancel creates nothing, and a failed save keeps the editor open.
- A tab group's menu has **Move Group to Space ▸** once the profile has a
  space: the same spaces and New Space… in a native menu. Every member moves,
  live and in order, to the end of the space as the same group, with its name
  and colour; if the space already has a group of that name (in any case),
  the tabs join it instead, keeping that group's name and colour. It is
  disabled when any member couldn't move on its own; moving a window's every
  tab leaves a blank start page. The same write-first rule applies (D8 of
  `docs/superpowers/specs/2026-10-24-move-to-space-follow-ups-design.md`).
- Entry points: the ⌘L panel footer's Spaces button, `/space` (alias
  `/workspace`), Bring Your Tabs (F40) and the Arc Spaces import (F45).
- Spaces are profile-scoped. On each desktop device, **Keep Spaces and groups
  in sync on this device** is off by default. When enabled it synchronizes the
  chosen Spaces through end-to-end-encrypted Profile Sync (F57); private tabs,
  internal pages, local files and document-policy-restricted pages never enter
  the encrypted records.
  - On Electron desktop, the Spaces menu groups Spaces by profile, with the
    current window's profile first. Choosing another profile's Space brings
    its window forward or opens a new window of that profile, preserving all
    open tabs. The New Space editor can create an empty Space in another
    profile, and the Quick Switcher can find and open its Spaces. Editing,
    ordering, moving tabs, and Shared Spaces sync marks stay within their
    own profile. The cross-profile controls are N/A on phones (D25).
- If a shared tab navigates to an internal page, local file, or another
  unshareable page, its shared record stays at the last shareable HTTP(S) page.
  Other devices keep showing that page. Only actually closing the tab publishes
  its final deletion; returning to HTTP(S) updates the same record.
- **Acceptance:**
  [`acceptance/F41-named-workspaces.feature`](./acceptance/F41-named-workspaces.feature)
  (`@workspace`, bound in `test/desktop/steps/named-workspaces.steps.js`,
  `test/desktop/steps/workspace-lifecycle.steps.js`,
  `test/desktop/steps/spaces-redesign.steps.js`,
  `test/desktop/steps/move-to-space.steps.js`,
  `test/desktop/steps/group-space.steps.js`, and
  `test/desktop/steps/spaces-across-profiles.steps.js`);
  `test/unit/workspace*.test.js`, `test/unit/space*.test.js`.

- **Open Link in Space:** the page link menu offers other spaces and New Space… for normal web links. A space shown in another window loads a background tab there; a set-aside space receives a quiet tab; a closed space receives only a saved record. Deferred writes are checked before adding a tab. New Space fixes its start to “With this link” and saves without loading. Private tabs and non-web links do not offer it. Failures open the existing Spaces error surface; success is announced to screen readers. F41-51–57 cover destinations, restart, write failures and quiet-tab rollback.

- **Several-tab selection (desktop):** ⌘/Ctrl-click toggles rows, Shift-click selects a visible range, and Shift-arrow extends from a focused row in the panel or side list. Splits are selected whole. The current row joins a new selection; plain activation, Escape and a space switch clear it. Selection is owned by main and never saved or synced. The separate menu moves, groups, pins, mutes, reloads, quiets, copies or closes selected tabs. Space moves write the full capture first and retain unmoved tabs after partial failure; other placement edits apply in one pass. Close Tabs records one batch, including split layouts. A drag still moves only its starting row.

- **iOS (M17, unreleased):** the phone's tabs outside any Space are **This
  iPhone**; local Spaces, the Spaces card, Move to Space, delete with Undo
  and Recently deleted (7 days) follow desktop. As on desktop, the resting
  Island shows no Space mark: the palette's footer has a Spaces button (the
  shown Space's tile, or the quiet Spaces glyph) once a Space exists. A shared
  Space deleted on the phone is deleted everywhere at once; Undo keeps a copy
  on the phone.

## F42 — Dark websites

- When the person turns on **Dark websites** and Blanc is dark (the Dark
  theme, or System on a dark OS), Blanc darkens http(s) pages from their first
  paint using the pinned, unmodified Dark Reader engine. Sites that already
  honour `prefers-color-scheme: dark` stay dark rather than being inverted.
  Off by default; the setting and its site list are device-local and never
  Profile Synced.
- `/dark-site`, or the **Dark website** switch in the site's shield popover,
  flips the current site between darkened and as drawn, and turns the feature
  on if it was off. The switch shows the site's state while Blanc is dark, and
  says so while Blanc is light. In a private tab the choice lasts only until
  Blanc quits and is never written to settings; the site list is edited in
  Settings → General.
- The engine runs in its own isolated world: the page cannot see or call it,
  and the page's CSP cannot block its styles. That world's only capability is
  asking main for the text of a stylesheet; main fetches it only if the
  tab's blocker would allow it, and only public http(s) `text/css`, without
  cookies, redirects or private-network addresses, within size, time and rate
  limits.
- Internal `blanc://` pages, Blanc's chrome, extension pages and iframes are
  never darkened. Iframes are a known gap: Blanc runs session preloads only in
  main frames, as the capture indicator does.
- **Acceptance:**
  [`acceptance/settings-and-theming.feature`](./acceptance/settings-and-theming.feature)
  (`@F42`); `test/desktop/dark-websites-smoke.mjs` drives the shipping app.

## F44 — Interface language

**Contract.** Every Blanc-authored interface string comes from the shared
catalog (`copy/messages/`). Brand names, slash command names and macOS modifier
symbols are never translated. A missing translation falls back to English text,
never to a key. The user can use a supported language different from the OS
language. The interface language never changes the language signals websites
receive (`Accept-Language`, Chromium's in-page widgets).

**Desktop.** Settings → General → Language (System, then supported languages by
endonym); a change applies after a relaunch. Device-local, never Profile Synced.
A pinned language that is no longer available renders English and stays stored.

**Mobile.** The OS per-app language screen chooses the language (D27). Same
catalog, same fixed terms, same fallback, same selectable set.

**Acceptance.** `spec/acceptance/interface-language.feature` (F44-1 … F44-5).

## F45 — Arc Spaces import (desktop)

People leaving Arc can bring their Spaces into Blanc in one explicit step from
Bring Your Tabs.

- **Source.** Arc keeps every Space, its pinned and Today sections, folders,
  split views and top-row Favorites in `StorableSidebar.json`. Blanc reads it
  only after the person asks: Arc's own file on macOS and Windows, or a file
  they choose (the only path on Linux, where Arc never shipped). The read is
  bounded (32 MiB, 100,000 items, depth 32, 100 Spaces), read-only, refused
  if the file changes mid-read, and never asks Arc to quit.
- **Mapping.** Loose pinned tabs become pinned tabs; each top-level folder
  becomes a group named as the folder is (nested folders and split views fold into it);
  Today tabs follow ungrouped. Only http(s) tabs come across; notes, Easels
  and other kinds are counted and skipped. At most 500 tabs and 50 groups per
  Space; extra tabs are counted, never silently dropped.
- **Spaces.** Each selected Space becomes one Blanc space, for everyone, all
  in one durable write: every space or none. Names avoid this profile's
  existing spaces (`Name (Arc)`, `Name (Arc 2)`…); untitled Spaces become
  `Space N`. A selection that does not fit the free space slots (25 per
  profile) is refused before anything is written. Unlike F40, no window is
  switched: the new spaces wait in the list.
- **Favorites.** Arc's top-row Favorites can be added, add-only and
  deduplicated, to a Favorites folder named Arc.
- **Projection.** The page receives only Space names, counts, a
  separate-profile flag and opaque ids, never URLs, paths, Arc ids or Arc
  profile names, and closing the sheet drops what was read. Sign-ins,
  passwords, history and archived tabs stay in Arc.
- Every Space lands in the current Blanc profile; a Space that used its own
  Arc profile is marked because its sign-ins will differ.
- **Acceptance:**
  [`acceptance/arc-spaces-import.feature`](./acceptance/arc-spaces-import.feature)
  (`@F45`, bound in `test/desktop/steps/arc-import.steps.js`);
  `test/unit/arc-*.test.js` and `test/unit/tab-import-arc.test.js`.

## F46 — Custom tab names (desktop)

A person can give any tab a name of their own, or keep the page's title.

- **Rename.** The tab context menu's **Rename Tab…** opens the command bar
  with `/rename` and the tab's current label, the label selected, aimed at
  that tab. `/rename <name>` renames the active tab; `/rename` alone, or
  **Reset Tab Title** (shown only on a renamed tab), restores the page title.
- **The name.** Whitespace folds to single spaces, control characters are
  dropped, at most 100 characters; empty means the page title. Submitting an
  un-renamed tab's own page title, or an untouched rename prompt, does not
  rename it. `/ren Budget` works like `/rename Budget`; a bare `/ren` (or the
  command row clicked) asks for the name instead of running.
- **Lifetime.** The name stays through any navigation, quiet/wake, moves,
  relaunch, Blanc Spaces and Reopen Closed Tab; Duplicate Tab does not copy
  it. Private tabs can be renamed, in memory only.
- **Where it shows.** Every Blanc label for the tab (rows, rail, dots, Glance,
  Tabs and Dock menus, Recently Closed, other devices via Tab Sync). History
  and Favorites keep page titles; a renamed row's tooltip shows the page
  title, and the Quick Switcher matches both.
- **Acceptance:**
  [`acceptance/tabs-and-groups.feature`](./acceptance/tabs-and-groups.feature)
  (`@F46`, bound in `test/desktop/steps/custom-tab-names.steps.js`);
  `test/unit/tab-name.test.js` and `test/unit/tab-rename-main.test.js`.

## F47 — Bangs (desktop)

`!yt lofi` in the address bar searches YouTube directly, for every search
engine, without passing through it. Design:
`docs/superpowers/specs/2026-10-16-bangs-design.md`.

- **Typing.** A token `!code` (a letter or digit, then up to 31 letters,
  digits, hyphens or underscores) at the start or the end of the text is a
  bang; the first token wins. A known code puts a hint row at the top of the
  ⌘L list, *Search YouTube for "lofi"* (or *Open YouTube* for a bare code,
  which opens the site's home), over the Quick Switcher matches for the
  words; Enter opens the site's results. A known bang wins over every
  address rule in both the overlay and main. An unknown code searches the
  text as typed with the usual engine.
- **The picker.** `!` alone lists recently used bangs, then a fixed popular
  set, under foldable headers; more letters filter the whole catalog by code
  (shorter first) and site name, at most eight rows, the person's own bangs
  first. Choosing a row fills `!code ` into the input.
- **The list.** Kagi's open bang list (`bangs/sources/bangs.json`, MIT),
  pinned by commit and hash and compiled into
  `src/renderer/pages/bangs-catalog.js` by `bangs/build.mjs`; updating it is
  a reviewed release input like the blocklists. Codes with a `.` and
  templates that are not `https://` are dropped at build.
- **Your bangs.** Settings → General: a switch (on by default, synced) and a
  list of the person's own bangs (code, name, address with `%s`; synced as
  one value, last writer wins). A custom code shadows a built-in code or
  alias.
- **Privacy.** A bang request goes only to the bang's site; nothing is sent
  to Kagi. No search-suggestion request is made for bang-shaped text, known
  or not, on or off, in the overlay or at main's boundary. Recently used
  codes are device-local, never recorded from private tabs, and cleared
  with history.
- **Icons** (design `docs/superpowers/specs/2026-10-17-bang-icons-in-app-design.md`).
  Each hint and picker row leads with the site's icon: first one the device
  already holds from the person's own visits (history, Favorites, an open
  tab), then a copy kept from Blanc's icon server
  (`blanc.day/bang-icons/<host>`), else that server is asked, only for rows
  on screen for 300 ms and only for hosts in the bundled catalog. Never from
  a private tab, for a custom bang's host, with bangs off, or before the
  first-run privacy choices are saved. A 404 means no icon (the site's
  letter shows) until the next launch; a failure may retry twice, 30 s
  apart; a kept copy is asked for again after 30 days and dropped on a 404.
  Copies are 32px PNGs kept per device (at most 300, least recently used
  dropped), never synced, and cleared with recent bangs, which also
  withdraws the icons the open command bars hold.
- **Portability.** `src/renderer/pages/bangs.js` (the parser, resolver and
  matcher) and the generated catalog have no Electron, Node or DOM
  dependency, so another browser core takes them unchanged.
- **Acceptance:**
  [`acceptance/island-and-commands.feature`](./acceptance/island-and-commands.feature)
  (`@F47`, bound in `test/desktop/steps/bangs.steps.js`);
  `test/unit/bangs.test.js`, `bangs-build.test.js`, `bangs-settings.test.js`,
  `bang-resolution.test.js`, `bangs-overlay.test.js`, `bang-icons-policy.test.js`,
  `bang-icons.test.js` and `bang-icons-main.test.js`.

## F48 — Pinned homes (desktop)

A pinned tab remembers the page where it was pinned as its home, matching the
bounded Zen/Arc behavior described in the design spec without turning pins into
shared bookmarks or resetting them on every selection.

- **During a session.** Browsing away keeps the tab's ordinary history and its
  current page. Switching tabs, windows, or Spaces does not reset it.
- **On a clean launch.** The tab opens its pinned home. Crash recovery restores
  the last page instead, so recovering work remains the priority.
- **Deliberate changes.** Unpinning clears the home; pinning again records the
  current page. A pinned tab's context menu offers **Back to Pinned Page**
  and **Replace Pinned Page with Current** when each action is applicable.
- **Lifetime and privacy.** The home stays with Duplicate, Reopen Closed Tab,
  window moves, Spaces and history clearing. Private tabs may use it only in
  memory. Tab Sync never receives it.
- **Acceptance:**
  [`acceptance/tabs-and-groups.feature`](./acceptance/tabs-and-groups.feature)
  (`@F48`, bound in `test/desktop/steps/pinned-home.steps.js`), plus
  `test/desktop/pinned-home-recovery-smoke.mjs` and
  `test/unit/pinned-home*.test.js`.

## F49 — Start Page wallpaper image (desktop)

The Start Page can show the person's own picture instead of the bundled
Sunrise artwork. F35's Customize popover offers a Wallpaper choice,
**Sunrise** or **Your image**, and shows only the chosen wallpaper's options:
"Change with time of day" under Sunrise; Change, Remove, Wash and Fade under
your image, so the clock switch never seems to apply to a photo. Settings →
General → Start Page image offers the same.

- **Sources.** Three choices: Sunrise, time of day (the synced
  `newtabDynamicWallpaper`), and **Your image** (device-local
  `newtabCustomWallpaper`). Choosing your image leaves the synced time-of-day
  choice alone, so other devices keep what they show; a device without an
  image draws the bundled artwork that choice selects.
- **The image.** JPEG or PNG up to 25 MB. It is decoded, fitted inside 3840 px
  and re-encoded, so the stored copy keeps no location, camera or time
  metadata. Only the EXIF orientation is written back, so phone photos stay
  upright. It lives in this device's data folder (owner-only), never in
  settings and never in Profile Sync. Remove deletes it.
- **Private tabs.** A private Start Page never shows or offers it.
- **Legibility.** The image is cropped to fill and centred under an even
  theme wash. A **Fade** slider (device-local `newtabWallpaperWash`, 0–100,
  default 100) lets the person trade that wash for more of the picture. A
  **Wash** choice (device-local `newtabWallpaperStyle`) sets its kind: Auto
  follows the app theme; Light and Dark force that wash and switch the page's
  text and surfaces to match, whatever the theme; Spotlight follows the theme
  but washes only behind the content and header, leaving the image's edges
  bare. The footer always keeps its fog and ink.
- **Serving.** The page receives an address with a random per-launch name
  (`blanc://newtab/user-wallpaper-<token>.jpg`), answered from that file
  alone, so no website can embed it by guessing. In a Chromium port, this
  becomes a WebUI data-source path, and the policy module moves unchanged.
- **Portability.** `src/main/wallpaper-model.js` (source choice, size and
  record rules, the orientation reader and writer) has no Electron
  dependency; `src/main/wallpaper.js` is the Electron adapter.
- **Acceptance:** `test/desktop/custom-wallpaper-smoke.mjs`,
  `test/unit/wallpaper-model.test.js` and `test/unit/newtab-wallpaper.test.js`.

## F50 — Start Page color wallpaper (desktop)

F49's Wallpaper choice gains a third option, **Color**, between Sunrise and
Your image. It paints the Start Page with one of the eight Spaces presets
(Sage, Sky, Iris, Rose, Clay, Sand, Slate, Graphite) instead of artwork.

- **Fill.** Soft tints the theme's own background and keeps its text; Solid
  is the color exactly; Gradient runs from a lighter glow to a deeper corner
  of it. Solid and Gradient switch the page to the text set that suits the
  color and use its ink (white for every preset). Every stop keeps that ink
  and its quieter dim tone at 4.5:1 or better, and Soft keeps the theme's dim
  text at 4.5:1.
- **Match each space's color.** While Color shows, a window in a Blanc Space
  draws that Space's color with the chosen fill, live as the Space is saved or
  recolored. The swatches then apply only outside Spaces. The page receives
  the color alone, never the Space's name or id.
- **Sync.** The choice, the preset, the fill and the switch are synced
  (`newtabColorWallpaper`, `newtabWallpaperColor`, `newtabWallpaperFill`,
  `newtabFollowSpaceColor`). This device's own image (F49) still wins on this
  device. Older builds ignore these keys and show Sunrise or time of day.
- **Private tabs** never show a color.
- **Portability.** `src/main/start-page-paint.js` (the stops, inks and soft
  tints, with no Electron dependency) decides every color; the page applies
  the finished values.
- **Acceptance:** `test/desktop/custom-wallpaper-smoke.mjs`,
  `test/unit/start-page-paint.test.js` and `test/unit/wallpaper-model.test.js`.

## F51 — What's New page (desktop)

After an update that adds features, Blanc opens that release's highlights page
on blanc.day once, in the style of Chrome's What's New tab. The Start Page's
What's new pill links to the same page. The changelog keeps the full detail
(`docs/superpowers/specs/2026-10-19-whats-new-page-design.md`).

- **When it opens.** The first launch after an update that changes
  `major.minor` (1.38.x → 1.39.0), once, as an ordinary active tab beside the
  restored tabs. Never after a bug-fix update, a fresh install, a pre-release
  or a downgrade, never as a private tab, and never in a renamed build.
- **Only when the page exists.** Main first sends one `HEAD` for
  `https://blanc.day/whats-new/<major>.<minor>` (no cookies, no redirects,
  5 s timeout; only a 200 counts), at most once per launch while the pill's
  7-day window is open. No page yet (the site deploy trails the release, or the
  release has none) means no tab and a changelog link on the pill; a later
  launch in the window tries again. With no window to take it, the tab stays
  owed.
- **The page.** One highlight at a time (headline, short text, steps,
  Learn more and Next, with a capture, clip or site demo), colored tiles in the
  Spaces palette, and a link to the changelog. It runs no analytics. Every page
  needs the owner's sign-off before it deploys.
- **State.** `whatsNewPageVersion` and `whatsNewTabRelease` are device-local
  settings, never synced.
- **Portability.** `src/main/whats-new.js` holds every decision without an
  Electron dependency; `src/main/whats-new-check.js` is the request.
- **Acceptance:** `test/unit/whats-new.test.js`,
  `test/unit/whats-new-check.test.js`, `test/unit/whats-new-settings.test.js`,
  `test/unit/whats-new-site-data.test.js` and `test/site/whats-new-page.test.mjs`.

## F52 — Tab Archive (desktop)

Blanc can close loose tabs nobody has looked at in a while and keep them in a
searchable Archive, in the style of Arc's archived Today tabs
(`docs/superpowers/specs/2026-10-19-tab-archive-design.md`).

- **Setting.** `tabArchive` (`off|12h|1d|7d|30d`), default `off`,
  device-local and never synced. An update never turns it on.
- **What can be archived.** Only ungrouped, unpinned, non-private tabs that
  are not active, not in Glance, not playing or capturing media, not waiting
  on a permission prompt, not a popup's opener, not loading, and holding no
  unsaved form work, after the chosen time without being viewed. An idle blank
  new tab is closed without an entry.
- **Idle clock.** `lastViewedAt` is stamped when a tab is viewed and saved in
  session meta, so idle time counts across relaunches. Nothing is archived for
  10 minutes after launch, resume or a change to the setting, and at most 20
  tabs per window per 30-second sweep.
- **The Archive.** One per local profile (`archive.json`), holding only URL,
  title, icon, custom name, timestamps and the Space name; never page state,
  back history or openers. Entries expire after 30 days, at most 500 per
  profile. Clearing history clears it. Archiving never adds a Recently closed
  entry.
- **Restore.** From the ⌘L Quick Switcher (rows marked Archived) or the
  History sheet's Archived view (`/archive`): a new ungrouped tab at the end of
  the window, loaded fresh, with its custom name.
- **Portability.** `src/main/tab-archive.js` holds every decision without an
  Electron dependency.
- **Acceptance:** `spec/acceptance/tab-archive.feature`,
  `test/unit/tab-archive.test.js`.

## F53 — Split View (desktop)

Two to four ordinary tabs in one window shown side by side, kept as one item
that survives relaunch and Spaces (spec
`docs/superpowers/specs/2026-10-19-split-view-design.md`). Glance is the first
step: **Keep as split** in its header turns the current Glance into a split.

- **Making one.** Keep as split (from Glance), or a tab's **Split with ▸**
  menu. A pinned tab can join, and the split is then pinned. The initiating
  tab's group wins: every other tab moves into it, or out of its group (D1).
- **Layout.** Two or three columns; four panes are a 2×2 grid with one shared
  cross. Narrow windows fall back in a fixed order (rows, then focus only;
  for four panes, four columns first). Fallbacks are never saved (D3).
- **Chrome.** One Island, centred in the strip, always addresses the focused
  pane, which is the window's active tab. Every pane has a header band at its
  top, painted by the chrome document in space reserved between page views
  (D5). Pane focus cycles with `Cmd+Option+]` / `[` on macOS and
  `Ctrl+Alt+]` / `[` on Windows and Linux (D6).
- **In the tab list.** One row per split in the ⌘L panel and the rail; its
  tabs stay real tabs. ⌘1–9 count a split once (D4).
- **Leaving.** Remove from Split lands the tab directly below the split's row
  (D8); a split left with one tab dissolves. A split is pinned as a whole:
  Pin Split on any pane pins every pane (D7). Close Split is one Recently
  closed entry that reopens it whole.
- **Persistence.** Saved in `session.json` v2 windows and in Spaces
  (`splits`, `splitIds`), never in the flat rollback mirror, never synced.
  Private tabs are never saved; a split with fewer than two saved tabs is
  written as plain tabs (D2).
- **Other features.** Visible panes never go quiet; split tabs are never
  archived (F52). A Glance floats over the whole split (F34): focus moving
  between the panes keeps it, a pane closing or leaving hands the window to
  the remaining pane under it, and its Keep as split is hidden while a split
  shows. Glance on a pane of a two-pane split takes that pane out of the
  split instead.
- **Portability.** `src/main/split-model.js` and `src/main/split-layout.js`
  hold every decision without an Electron dependency. A desktop window-model
  capability (D11); phones are N/A.
- **Acceptance:** `spec/acceptance/split-view.feature`,
  `test/unit/split-model.test.js`, `test/unit/split-layout.test.js`.

## F54 — Billboard clock Font & color (desktop)

The Billboard layout's clock takes the iOS Lock Screen's Font & Color
choices (`docs/superpowers/specs/2026-10-21-billboard-clock-style-design.md`).
Customize shows **Clock font & color…** while Billboard is the layout; it
opens a popover under the clock, so every change shows on the clock as it is
made.

- **Font.** Four bundled OFL faces, each shown as the numerals "12":
  Instrument Sans, Instrument Sans Condensed (its 75% width), Inter and
  Roboto Flex (a clock-only 11 KB subset).
- **Weight.** A slider across the chosen face's own range (Instrument Sans
  400–700, Inter 100–900, Roboto Flex 100–1000). The weight is saved as
  chosen and drawn inside the face's range, so moving to a narrower face and
  back restores it.
- **Height.** The Lock Screen's stretch, as type: the figures are set larger
  and drawn narrower and lighter through the face's own width and weight
  axes, so the clock keeps its width and stroke and nothing is distorted; it
  stays real text. Roboto Flex reaches 300%, Instrument Sans 130%; the others
  offer no Height. Held to half the window's height.
- **Color.** **Automatic** (the page's own text color, following the theme
  and wallpaper) or one of the eight Spaces presets, with a **Tone** slider
  from deeper to lighter. The color is the person's choice; there is no
  contrast guard.
- **Style.** **Solid** (flat ink) or **Glass**: the figures are a lens that
  bends the page behind them, lit with a bright rim. It is drawn in the page,
  on every platform (not macOS's native Liquid Glass, which Electron does not
  expose). Glass draws as Solid under reduced transparency.
- **Shadow.** Every clock carries a shadow so it reads over any background in
  any color: a dark one under light ink, a light halo around dark ink, and an
  outside-only shadow for Glass.
- **Defaults** draw the clock as it was (Instrument Sans 500, Automatic,
  Solid, 100%), with the shadow.
- **Sync.** All five choices are synced like the layout (`newtabClockFont`,
  `newtabClockWeight`, `newtabClockColor`, `newtabClockTone`,
  `newtabClockStyle`, `newtabClockHeight`). Older builds ignore them. Private tabs draw the same
  clock.
- **Portability.** `src/main/start-clock-style.js` (validation, weight ranges
  and the toned ink, with no Electron dependency) finishes every value; the
  page applies them. The Height fit and the glass and shadow rules in
  `src/renderer/pages/clock-art.js` are pure functions.
- **Acceptance:** `test/desktop/billboard-clock-smoke.mjs`,
  `test/unit/start-clock-style.test.js`, `test/unit/clock-art.test.js` and
  `test/unit/clock-font.test.js`.

## F55 — Send to device

A person sends the page they're on to one of their other synced Blanc devices,
where it waits in a short **Sent to this device** list until they open or
dismiss it; nothing opens by itself
(`docs/superpowers/specs/2026-10-24-ios-m7b-send-to-device-design.md`).

- **Sending.** Desktop: the tab menu's **Send to Device ▸** and
  `/send <device>` (device names match without regard to case). iPhone: a
  **Send** menu on the pill. Private tabs, internal pages and inert
  page-opened tabs can't be sent, and the controls don't appear for them.
- **Targets.** Every other device of the sync account that publishes
  presence in the `sends` store or a tab list, named as the Other devices
  drawer names it. With none, the menu item says **No other devices**.
- **Result.** "Sent to {device}." — never "delivered" — or "Sending isn't
  available yet." when the sync Worker doesn't serve the store, or
  "Couldn't send. Check your connection and try again." A page that didn't go
  is taken back.
- **Receiving.** At most 20 pages per sender, each kept 7 days. Desktop shows
  them first in the ⌘L Other devices drawer (whose button then counts them)
  and above Other devices on the Start Page; the phone at the top of
  the palette. Opening one opens a new ordinary tab; opening or dismissing it
  hides it on that device only.
- **Sync.** A new optional store, `sends`, end-to-end encrypted like the
  others; each device writes only its own entry. Presence alone never creates
  it, and leaving a sync publishes a retraction. Pulled with the focus refresh
  (no new timer).
- **Portability.** `src/main/sends-model.js` (no Electron dependency) holds
  every rule; the iOS port is checked against vectors generated from it.

## F56 — Tab gestures (iPhone)

Two gestures Arc's iPhone users rely on, asked for on r/ArcBrowser
(2026-10-24; `docs/superpowers/specs/2026-10-23-ios-user-feedback-plan.md` §7).

- **Switch tabs from the pill.** A sideways swipe on the resting pill moves to
  the previous or next tab in the order the pill's dots show (the active tab's
  group or run of ungrouped tabs), the page following the finger; the pill
  resists at either end. A tap still opens the palette. Back and forward stay
  the page-edge gestures (D7).
- **Flick up to close.** The palette's resting switcher is a horizontal strip
  of page cards, groups as labeled runs; a card closes when flicked up, like
  the iOS app switcher, and reopens like a tab closed with `/close`.
- **Pull to refresh.** Pulling a page down from its top reloads it, as
  the Sunrise menu's Reload does (desktop's ⌘R, D7), as Safari does. The system spinner, in
  its light or dark style, whichever shows against the page, stays until the
  reload finishes or fails, and Stop ends it. A page scrolled down scrolls back up first. Not on the Start
  Page, in Reader (its own view, the page beneath untouched), or on a quiet tab
  until it wakes. Added on 2026-11-02 at the owner's request.
- **Equivalents.** VoiceOver actions (Next tab, Previous tab, Close) and
  `/close`; Reduce Motion replaces the slide with a cross-fade.
- **Desktop.** Not applicable: trackpad and keyboard tab switching already
  exist, and the Island has no bottom bar.

## F57 — Shared Spaces sync (desktop)

Each desktop device may opt selected Blanc Spaces into Profile Sync. The
encrypted records contain shareable HTTP(S) addresses, titles, custom names,
pins, groups, ordering and final close tombstones; they never contain page
content, history, private tabs, internal pages, local files, permissions or
document-policy-restricted pages. Active and visible tabs defer remote closes
and navigations until they are no longer protected.

Moving a bound tab to an internal page, local file or other excluded page does
not delete its shared record: other devices retain the last shareable web page.
Only an actual close publishes deletion. The switch is off by default and is
local to each device. See `acceptance/shared-spaces.feature` and the M16 design.

**Unreleased (owner, 2026-10-31):** the selection sheet opens at once from the
device's saved index and checks other devices in the background, with no "Sync
is busy" at that moment. While the switch is on, **Choose Spaces to sync** adds
more Spaces without switching it off, and a Space saved while it is on is
shared by itself. A Space left unticked in a sheet stays on the device.

Shipped in public v1.45.0 (October 29, 2026), Personal profile only, up to 25
shared Spaces, after the Gate D device rerun passed Mac↔Windows and Mac↔Linux
(`docs/reviews/2026-10-28-shared-spaces-gate-d-1.45.0.md`); evidence in
`docs/release-incidents/2026-10-29-v1.45.0.md`.

**iOS (M17c, unreleased):** Settings → Sync → **Keep Spaces and groups in
sync on this iPhone** (off by default) with the same first-time sheet,
dormant copies, Rejoin / Add as a copy, sync marks, full-Space dot, status
lines and "kept on this iPhone" recovery Spaces. The selected tab defers
remote closes and navigations; a deferred change applies at the next cold
start while every tab is still quiet. The palette's Recently closed band
merges the phone's closes with other devices' ("Closed on {device}"); with
the switch off it is the phone's own, kept 24 hours. While Blanc is open
with the switch on, the phone checks for changes every minute, as desktop
does. A Space's name, colour, symbol and order are written when changed on
the phone, never by comparison at sync time. The two-device check against
the deployed Worker passed on October 29, 2026 (desktop v1.45.0 on macOS
and an iPhone Air on iOS 27.2).

**iOS, unreleased (owner, 2026-10-31; parity with desktop's change of that
date):** while the switch is on, a Space made on the phone is shared by
itself about 1.5 s after the change settles. A Space the person saw in a
Choose Spaces sheet and left unticked stays on the phone until they choose
it; one that can't be shared (too many tabs, too large, no room) stays on
the phone and is offered in the sheet. The phone keeps the Spaces already
offered as `knownWorkspaceIds` in `shared-spaces.json`, as desktop does; a
phone switched on by an older build counts the Spaces it holds as already
offered, so the update shares nothing on its own.

## F58 — Reader Mode

Free, manually activated article reading, implemented on the candidate branch;
not shipped in public v1.43.1. `/reader` always permits a manual attempt. A
suitability hint offers Enter Reader Mode in the expanded Island (desktop) or
palette (iOS), or both the Island's menu and the panel (Android); the active reader has Exit Reader Mode and appearance controls.

- Extract the already-loaded main-frame article locally, retaining its source
  view for return without reloading. No pre-load transformation or speed claim.
- Shared Source Serif 4, Instrument Sans, Inter, and JetBrains Mono fonts;
  System/Light/Dark/Sepia, 16–28px text, and three widths;
  remember appearance locally, with private changes confined to memory.
- Retain headings, available metadata, links, figures/captions, tables, and code;
  sanitize untrusted markup and preserve language/direction. Failure retains
  the source and explains that no article was found.
- Keep source identity for history, Favorites, sharing, and restore. Never save
  or sync reader article content or reader-active state.
- Desktop uses a sandboxed companion, blocker-checked cookie-free image broker,
  and reader-aware Find/Print/zoom/focus/Glance/Split View. iOS uses a separate
  nonpersistent WKWebView and already-loaded, canvas-readable images (D31).
- Android puts a separate reading page over the tab's own, takes images through
  the article's frame so the blocker decides (D31), offers three fonts, and lists
  no Page Zoom while reading. A page that may carry its opener's sandbox has no
  reader.
- See `docs/reader-mode.md`, `browser-api/reader.json`, and F58 acceptance tests.
  Automatic activation, speech, AI, annotations, offline saving, and pre-load
  simplification are outside this version.

## F59 — Switch tabs in the order you used them (desktop)

Ctrl+Tab goes back through the window's tabs in the order they were last used,
as Firefox and Arc do (asked for on r/ArcBrowser, 2026-10-24). Design:
`docs/superpowers/specs/2026-10-24-mru-tab-switcher-design.md`. Implemented on
the candidate branch; not shipped in public v1.43.1.

- **Keys.** A tap of Ctrl+Tab goes to the previous tab, and a second tap comes
  back. Holding Ctrl and pressing Tab again steps further back; letting go of
  Ctrl switches to the pick. Ctrl+Shift+Tab steps the other way. Esc, a click,
  any other key or the window losing focus cancels and stays put. Nothing
  changes until Ctrl is released: stepping never moves focus or wakes a quiet
  tab.
- **Order.** The current tab, then the window's tabs newest-first by
  activation, then tabs never activated in list order. A split is one entry.
- **Setting.** Settings → General → Switch tabs with Ctrl+Tab: in the order
  you used them (default) or in the order of the tab list. Device-local, never
  synced. Ctrl+PageDown / Ctrl+PageUp always go by list position.
- **Platforms.** Recent order needs Blanc to see the Ctrl release; it ships
  only where that has been proven with real keys (Linux, Windows and macOS).
  Elsewhere Ctrl+Tab keeps going by position and the setting is hidden. On
  Windows, Ctrl+Esc is the Start menu, so Esc can't cancel; Blanc losing focus
  cancels the switch. On macOS, where ⌘W closes tabs, Ctrl+W during a switch
  cancels like any other key.
- **Card.** From the second step (or 150 ms into a held Ctrl), a row of
  favicon tiles under the Island shows the pick raised, with its title and
  host. It never takes focus; a click on a tile switches at once; Ctrl+W closes
  the picked tab and the pick moves one step older. Screen readers hear
  "Switch tabs, {title}, {n} of {count}" and each step. With another Island
  surface open the switch works without the card.
- **Mobile.** Not applicable: phones have no Ctrl key.

## F60 — Open links from other apps where they belong (desktop)

A short, ordered list of rules sends a link another app hands Blanc to the
profile, and optionally the Space, it belongs in, like Arc's Air Traffic
Control (asked for on r/ArcBrowser, 2026-10-24). Design:
`docs/superpowers/specs/2026-10-26-link-routing-design.md`. Implemented on the
candidate branch (PR 1); not shipped in public v1.43.1.

- **What is routed.** Only web URLs the OS hands Blanc: macOS `open-url`, and
  http(s) URLs on the command line at startup or through a second launch.
  Local HTML files, tab handoff, links clicked inside Blanc and typed
  addresses are never routed, except as below.
- **Links opened in a new tab from a page** (#1199, opt-in: *Also for links I
  open in a new tab*, off by default, device-local). With it on, a link the
  person activates in a tab's own top-level page that opens a new tab (a
  `target=_blank` or modified click, a middle-click) or Open Link in New Tab
  follows a rule that points at another profile, a Space this window isn't
  showing, or a private tab, and opens there like a link from another app.
  A link in a sandboxed frame, a page's own `window.open`, a featureful pop-up
  (OAuth, payments, which keep their opener), a form post, a private tab and
  a same-tab click never route, and a rule pointing where the link already is
  changes nothing, so nothing loops. A background open never brings a window
  forward. The window the link left reads out where it went. Rules can't
  match by the sending app: Electron passes only the URL (spec §3.8).
- **Rules.** *Links to example.com open in Work*: a `domain` rule matches the
  URL's parsed host (ASCII, lowercase, a leading `www.` dropped from the rule)
  and its subdomains; IP addresses match only exactly; userinfo never counts,
  so `https://work.example.com@evil.test/` matches `evil.test`. *Match
  addresses containing…* is a case-insensitive substring of the whole URL. The
  first matching rule wins. At most 50 rules, each value at most 200
  characters, no regular expressions.
- **Destinations.** A profile: its most recently focused window, else a new
  window of that profile holding just the link. A profile and Space: the
  window showing that Space, else the Space opens in a new window (never by
  switching the current one); if that is refused or fails, a new window of
  the profile. Optionally as a private tab. The receiving window comes to the
  front; a multi-URL handoff routes each URL, keeps their order per window
  and selects only the last.
- **Deleted targets.** Deleting a profile removes its rules. A rule whose
  Space was deleted is kept, marked "Space deleted" and skipped, because
  Spaces have Undo. A skipped rule lets the link fall through.
- **Unmatched links** open exactly as before: in the window used last.
- **Settings.** Settings → Profiles → Open links from other apps, shown with
  at least two profiles or one Space. Rules are device-local, never synced and
  never visible to websites.
- **Making a rule from where you are.** With two or more profiles, the
  shield popover has *Open links to this site in this profile* (*…in this
  Space* when the window shows one): it writes or replaces the domain rule
  for the page's host, pointing at this window's profile and Space, and a
  second click removes it. A new rule goes first, so a broader rule further
  down can't shadow it. When a rule sends the site elsewhere, the row says
  where. `/route` does the same for the active tab and `/route off` removes
  the rule for its host. Neither is offered in a private tab, which would
  write its host to settings; the pill says so.
- **Mobile.** Not applicable until a mobile Blanc has profiles to route
  between (D32).

## F61 — Mini Window (desktop)

A small Blanc window opened over the app the person is in, to look something
up or open a link without going back to the Blanc window (#1138). Design:
`docs/superpowers/specs/2026-11-02-mini-window-design.md`. Implemented on the
candidate branch (PR 1); not in a public release.

- **Opening one.** File → New Mini Window, the macOS Dock menu, or an opt-in
  shortcut that works in any app while Blanc runs (Settings → General → Mini
  window shortcut; off by default, device-local). The choices are ⌥⌘N or ⌃⌥Space
  on macOS, and Ctrl+Alt+Space or Ctrl+Shift+Space on Windows and Linux. A
  chord that can't be used is reported in Settings.
- **The window.** 760 × 600 on the display under the pointer, a new tab with
  the Island's search focused. Otherwise an ordinary window: the same Island,
  blocking and permissions.
- **Ephemeral.** Never saved with the session, never where a link from
  another app or a link rule opens, and holds no Space. Closes by itself after
  an hour without focus, unless a page in it is in use or has unsaved work.
  Its pages stay in History. Closing its last tab (⌘W) closes the window
  rather than leaving a blank tab.
- **Open in Blanc.** The Island's leading button (and a File menu item) keeps
  it as an ordinary window: a new window's size, saved from then on.
- **Move to Space** (#1734, `docs/superpowers/specs/2026-11-25-mini-window-move-to-space-design.md`).
  A Spaces button beside Open in Blanc (and File → Move to Space ▸) lists the
  profile's Spaces and New space…. Choosing one moves every tab into that
  Space, closes the mini window, and brings the Space's window forward or
  opens it. An unused start page stays behind. If any page can't go to a
  Space (a private tab, sound, camera or microphone, screen sharing, a pop-up),
  nothing moves and the menu says why.
- **Switch to tabs and Spaces** (#1734 part 2, `docs/superpowers/specs/2026-11-28-mini-window-switch-design.md`).
  A mini window's search also finds the profile's tabs in its other windows
  and in its Spaces set aside (held or saved), each saying where it is, and
  offers Spaces again. Picking a tab brings its window forward, or opens its
  Space, with that tab selected; picking a Space goes to it. Nothing moves. An
  untouched mini window then closes; one holding pages stays. Private tabs,
  other mini windows and other profiles' tabs are never listed.
- **Links from other apps** (#1734 part 3, `docs/superpowers/specs/2026-11-28-mini-window-links-design.md`).
  With Settings → General → Open links from other apps in a mini window on
  (off by default, device-local), a link from another app that no link rule
  claims opens in a mini window: the open one of its profile, as a new tab,
  or a new one with the link as its only tab. Link rules still win.
- **Mobile.** Not applicable.
- **Acceptance:** `spec/acceptance/mini-window.feature`.

## F62 — Default page zoom (desktop)

- **Default page zoom.** Settings → General → Appearance sets the size web pages
  open at, from 50% to 200%. A change reaches open tabs at once. Blanc's own
  pages stay at 100%; PDFs keep the viewer's zoom; sign-in popup windows are not
  covered.
- **Per-site zoom.** ⌘+ and ⌘− save a size for that site in the current profile,
  and every tab on the site follows. ⌘0 forgets it and returns to the default. A
  site can stay at 100% under another default. Steps follow Chrome's list, so
  100% is always reachable. Settings lists saved sites with Remove and Clear all.
- **Privacy.** Saved sites stay on the device, are never synced, and stay when
  history is cleared. Private tabs read them and write nothing: their own zoom
  lasts until quit. Browsing leaves no list of visited sites in Chromium's files.
- **Mobile.** Not applicable: pages use native pinch-zoom and reflow (F23, D10).
- **Acceptance:** `spec/acceptance/page-zoom.feature`.

## F63 — Favorites manager (desktop)

- **Nested folders.** A folder can hold folders. A folder's path is its names
  joined by ` › ` and stored whole in the favorite's existing `folder` field, so
  clients that know only flat folders keep it intact. A name never holds `›`; a
  whole path is at most 100 characters. Folder identity ignores case.
- **A chosen order.** The person orders folders and favorites inside any folder.
  Order and empty folders live in a per-profile layout record that syncs inside
  the settings payload as `favoritesLayout`. A profile nobody has reordered
  shows folders A–Z, then favorites newest first, as before.
- **The manager.** The Favorites sheet shows a folder tree beside the open
  folder's contents: search across every folder, several selected at once, drag
  and drop, and a keyboard path for every action (menus with Move to…, Move up
  and Move down). Deleting a folder moves what was in it up one level; nothing is
  deleted with it. A folder stays after its last favorite leaves.
- **Other surfaces.** The Favorites menu nests folders as submenus in the same
  order. `/save <folder>` takes a path typed with `>` or `›`: an existing full
  path first, then a folder with that name if exactly one exists, otherwise the
  path from the top level. Import keeps a source's full folder paths in its
  order. The Start Page does not change.
- **Older clients.** No favorite or folder is lost when an older desktop, the
  iPhone or the fork syncs. Their folder edits act on one flat folder (D40).
- **Acceptance:** `spec/acceptance/find-favorites-history.feature` (`@F63`) and
  `npm run test:favorites-manager:desktop`.
