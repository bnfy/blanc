# 1Password login fill

Status: shipped on macOS since v1.9.0, and on Windows and Linux since v1.34.0
(October 14, 2026; see *Windows and Linux enablement* below). Their
live-account gate ran in virtual machines on October 10–12, 2026, with a
written waiver for what those machines could not show (see *Windows and Linux
real-account gate* below). They shipped unannounced; on October 16, 2026 the
owner chose to announce them on the website, within that evidence and naming
the Windows on Arm limit. The
product-owner risk decision is recorded in
[`1password-legal-inquiry.md`](1password-legal-inquiry.md). This integration is
independent, is not affiliated with or endorsed by 1Password, and remains
subject to 1Password's SDK terms. Any other platform exposes no setting, menu
item, keyboard shortcut, slash command, preload method, or IPC handler, and
cannot create the credential broker.

## User setup

1. Install the current 1Password desktop app for macOS, Windows, or Linux and
   sign into the account to use.
2. In 1Password, open **Settings → Developer** and turn on **Integrate with
   1Password SDKs**.
3. In Blanc, open **Settings → Privacy & Security → 1Password**, turn on
   **Fill logins from 1Password**, and enter the email address you sign in to
   1Password with (an account ID also works). Use **Verify** to confirm it on
   the spot.
4. On a website login form, choose **View → Fill Login from 1Password**, press
   **⌥⌘P** on macOS or **Ctrl+Shift+P** on Windows and Linux, or run
   **/1password** from the Island.
5. Approve Blanc in the 1Password desktop prompt (on macOS it's named Blanc
   Browser). If several Login items match, choose one from the native menu.

Blanc never fills automatically. The setting and account identifier stay on
this device and are excluded from Profile Sync.

## Security boundary

- The page is inspected without credentials before the SDK is contacted.
- The platform capability gate (`src/main/onepassword-availability.js`) runs
  before any client or UI construction. It allows macOS, Windows, and Linux;
  any other platform fails closed without creating a 1Password client or
  utility process. The sandboxed chrome preload mirrors the same list.
- `@1password/sdk` is pinned exactly and loads only in
  `src/main/onepassword-broker.js`, an Electron utility process named **Blanc
  Credential Broker**. The SDK finds 1Password's IPC library at fixed install
  locations (`libop_sdk_ipc_client.dylib` on macOS, `op_sdk_ipc_client.dll` on
  Windows, `libop_sdk_ipc_client.so` on Linux). Blanc reports
  `desktop-unavailable` when the app is absent, and also when the library loads
  but finds no SDK endpoint (`IPC operation failed: -2`: the app is not running
  or **Integrate with 1Password SDKs** is off).
- Settings' "installed" hint and **Open 1Password** button use
  `src/main/onepassword-app.js`, which checks only fixed install locations. On
  Linux it starts the detected binary directly, detached and without
  arguments, because `xdg-open` would open an executable as a file.
- On macOS that process alone uses `Blanc Helper (Plugin).app`. It retains
  Electron's required `allow-jit` and `allow-unsigned-executable-memory`, and
  only that helper adds `disable-library-validation` so it can load 1Password's
  separately signed native bridge. Signed-build verification fails if any
  required Plugin entitlement is missing or if the library-validation exception
  appears on Blanc or an ordinary helper.
- The SDK authorization may cover the approved account. Blanc calls only
  vault/item list and item read operations. Overview metadata is matched in the
  broker and the native picker is bounded to ten candidates. Because the pinned
  SDK (0.6.0, like 0.5.0) exposes no field-projection read, a multiple-match flow opens only that bounded
  candidate set inside the broker, projects each built-in username for the native
  picker, and immediately drops the full items. Passwords, notes, and custom
  fields never leave the helper during selection. The chosen item is read again,
  and only its built-in username and/or password required by the page leaves the
  broker for filling. The broker binds the picker snapshot to the item's SDK
  version and aborts without credentials if the item changes before selection.
- Projected candidate usernames and the selected credential cross only the
  broker→main utility-process channel, are never sent through renderer IPC, and
  are never written to disk, Profile Sync, logs, telemetry, or crash reporting.
  Only the selected credential is injected into the dedicated isolated world.
- The exact runtime, tab, navigation epoch, URL, document time origin, and DOM
  element identities are revalidated after every prompt and before injection.
  Signup/new-password, ambiguous, hidden, search, and newsletter fields fail
  closed. A heuristic current-password target requires an extra native prompt
  before SDK authorization.
- Disabling the feature or changing the account stops the broker immediately.
  Otherwise its credential-free SDK client is discarded after ten minutes of
  inactivity, matching 1Password's documented authorization window.
- **Ambient hint (structure only).** While the feature is enabled and
  configured, Blanc runs a bounded isolated-world check on the active tab's
  page (on load, same-document navigation, and activation, with one delayed
  recheck) asking a single yes/no question: does the page declare a visible
  `autocomplete="current-password"` field without a contradicting
  `new-password` token? The check reads form structure only — never values,
  text, or content — returns a boolean, never contacts the SDK or broker,
  and can never surface an error. Its only output is the island's key-glyph
  affordance; clicking that runs the same explicit fill as ⌥⌘P. Every probe
  is bound to the tab's navigation epoch, live-renderer identity, and its
  scheduling generation, so navigations, quieting, disabling, or an account
  change discard in-flight results. The hint is never persisted or synced.
- **Fill capsule (credential-free by construction).** In-flow prompts,
  errors, and confirmations render in a dedicated `blanc-chrome://`
  fill-status view with its own narrow preload (no `browserAPI`). The
  renderer receives only a fixed message-kind identifier and a request id;
  all copy is bundled in the document, and replies are fixed verbs validated
  against the sender, the request id, and the kind's verb set. No
  vault-derived, page-derived, or free-form string ever crosses to a
  renderer — strictly less data than the native dialogs previously showed.
  The multiple-match picker remains a native menu; candidate usernames still
  never cross renderer IPC.
- **Whole-flow invalidation.** Every working-surface transition (island
  overlay, utility sheet, Glance, permission-prompt arrival, tab switch)
  advances a per-window generation captured by the fill flow after its own
  setup cleanup. Any transition — even one opened and closed entirely inside
  a broker wait — aborts the flow at its next checkpoint, silently; genuine
  page changes keep their notice, and broker errors are never shown for a
  page or surface the user has already left. The picker anchors at the login
  field's live position, re-read under the fill's nonce immediately before
  the menu opens.
- **Which page is filled (Glance).** With Glance open, the fill targets the
  focused pane: the reference when keyboard focus is in it, otherwise the main
  page (`commandTargetTab` in `src/main/glance-focus.js`). The ambient hint
  probes both visible panes, and the Island's chip shows the focused pane's
  result. At every checkpoint the flow re-verifies that its tab is still one
  of the window's two visible panes, and the picker anchors at the field
  inside that pane's own view bounds. A capsule message belongs to the pane
  it is about: that pane's main-frame or same-document navigation dismisses
  it, the other pane's does not (`invalidatePending(runtimeId, tabId)`). The
  broker, the credential path, the explicit-invoke rule and the
  renderer-free boundary are unchanged.

## Release gates

- `npm run substrate:check`, `npm run test:unit`,
  `npm run test:acceptance:dry`, `npm run test:acceptance:desktop`, and
  `npm run test:onepassword:utility` pass.
- Production dependency audit is clean at high severity.
- A signed unpacked macOS build proves the Plugin helper is the sole
  library-validation exception, retains all three required Plugin runtime
  entitlements, and the package contains the pinned SDK (0.6.0 since
  December 17, 2026) plus its bundled MIT notice.
- On a real installed 1Password account on macOS, verify one exact-domain login, one
  AnywhereOnWebsite subdomain login, multiple matching Login items, cancellation,
  `Never`, signup refusal, navigation/tab-switch cancellation, and private-tab
  behavior. For the UX surfaces added after v1.9.1, additionally verify: the
  picker anchors at the login field's current position, including after
  scrolling the page during the DesktopAuth wait; summoning ⌘L or a utility
  sheet during the broker wait aborts the flow with nothing filled; each
  capsule shape (setup nudges, heuristic confirmation, persistent errors,
  auto-dismissing success); Settings Verify success, wrong-account failure,
  and DesktopAuth cancel; the ambient hint on a real login page, an SPA, and
  a non-login page; and a permission prompt taking precedence over a pending
  capsule. The multiple-match gate must confirm that distinct built-in usernames
  appear as the primary picker labels with the item title and vault beneath them,
  and that entries without a username retain the title/vault fallback. With the
  picker open on disposable items, change the selected item in 1Password before
  choosing it; Blanc must report that the Login item changed and fill nothing.
- The redacted field-contract fixture follows [1Password's documented Login IDs](https://www.1password.dev/sdks/manage-items)
  (`username` and `password`); confirm those exact fields in a live DesktopAuth
  response during the real-account macOS gate before calling the contract proven.
- Windows and Linux artifacts must still pass their existing fuse/signature/
  packaged-payload gates, and their native smoke test must prove the
  1Password broker starts and loads the pinned SDK in exactly one utility
  process. A release requires the ordinary explicit owner go-ahead; preparing
  this feature does not itself authorize tagging/publishing.
- Before Windows or Linux 1Password fill is announced or listed as shipped,
  repeat the real-account matrix above on a Windows machine and a Linux
  machine, using the enablement harness below. Either may be a physical
  computer or a virtual machine (owner decision, October 10, 2026); record
  which, and for a VM the hypervisor and host. Windows Hello in a VM may offer
  only a PIN, which counts.

### macOS signed-candidate evidence — 2026-08-23

The fresh signed and notarized unpacked `dist/mac-arm64/Blanc.app` passed strict
nested-signature verification and the repository's DER entitlement verifier.
Its packaged controller and Settings surfaces contain the current **Integrate
with 1Password SDKs** copy. The live Plugin helper remained running after
repeated DesktopAuth reads. Disabling the Blanc setting stopped that helper;
enabling it again created a fresh helper process.

Using three disposable Login items in the real account's Dev vault and a
loopback-only form that never submitted data:

- **PASS:** Exact Host filled the Login built-ins `username` and `password`.
- **PASS:** Fill Anywhere on This Website matched a parent-domain item on a
  subdomain, including the effective port.
- **PASS:** two matching items produced the bounded native metadata picker;
  only the selected item was then revealed and filled.
- **PASS:** picker cancellation left both fields empty.
- **PASS:** an isolated Never item produced **No matching login** and left both
  fields empty. A broad Anywhere item was temporarily narrowed during this
  case so it could not independently match the Never host, then restored.
- **PASS:** switching tabs and navigating while the picker was pending canceled
  the flow; the original and replacement documents remained empty.
- **PASS:** explicit fill worked in a private tab, and signup/new-password fields
  were refused before any item selection.
- **PASS:** locking 1Password revoked the cached SDK grant and produced a fresh
  **1Password Access Requested** DesktopAuth dialog. Canceling it produced a
  clean Blanc authorization error, left both fields empty, and an immediate
  retry produced a new authorization dialog rather than a stuck broker.

The supported reset is to lock the account: 1Password's
[SDK integration security model](https://www.1password.dev/sdks/desktop-app-integrations)
states that locking the desktop app immediately revokes every existing SDK
authorization. The signed macOS functional gate is closed.

### macOS signed-candidate evidence, UX overhaul — 2026-08-29

The signed (unnotarized, locally built) `dist/mac-arm64/Blanc.app` at
`a1f7ad5` passed after-sign verification (pinned certificate, embedded
profile, Plugin-only library-validation exception) and was driven over CDP on
a scratch profile against the operator's real 1Password account, with the
loopback fixture server and four fresh disposable Dev-vault Login items. The
operator supplied every DesktopAuth decision and native-menu interaction.

- **PASS:** Settings Verify — wrong email produced the inline error; the
  correct email produced DesktopAuth then **Connected**. Persist-first was
  observed end-to-end: a wrong value left saved by a Verify test made the
  next fill fail closed with **Account not found** and the corrected
  email-first copy.
- **PASS:** single-match AnywhereOnWebsite fill on `parent.localhost`,
  followed by the polite auto-dismissing success capsule (`role=status`).
- **PASS:** one-way subdomain match on `child.parent.localhost`, port
  included.
- **PASS:** the multiple-match native picker opened **anchored at the
  password field** (operator: "right at the password field and not up top
  near the island like it used to"); choosing the second item revealed and
  filled exactly that item; a later Escape left both fields empty.
- **PASS:** signup refusal (`/signup`) returned no-form before any SDK
  contact, with the persistent `role=alert` error capsule and ✕ dismissal.
- **PASS:** ambient hint — shown on the fixture login page and on the real
  `github.com/login`; absent on the signup page (new-password contradiction)
  and cleared on a non-login page; absent while unconfigured.
- **PASS:** permission precedence — a page microphone request cleared the
  persistent fill capsule and presented the permission bar.
- **PASS:** setup capsules — full two-line body with the revised email-first
  copy, unwrapped buttons, hairline focus ring on the auto-focused Cancel
  (screenshot reviewed); Open Settings verb honored.
- **PASS:** lock cycle — locking 1Password forced a fresh DesktopAuth;
  summoning ⌘L during the wait then cancelling the prompt aborted the flow
  **silently** with nothing filled (the rejected-await revalidation);
  an immediate retry produced a fresh prompt (a second cancel produced the
  clean not-authorized capsule, no stuck helper); approval then filled.

Findings, all fixed during the gate at `a1f7ad5`: the account field's
"account name or account ID" phrasing confused the operator (email-first copy
now everywhere), the capsule body ellipsized mid-instruction with wrapping
button labels (two-line body, nowrap buttons, taller view), and the thick
focus ring on the auto-focused Cancel (hairline ring).

Deferred with rationale: the ExactDomain and Never tier cases were not
re-proven — the operator's real `localhost` dev Logins match every
`*.localhost` fixture host as descendants (by-design AnywhereOnWebsite
matching), confounding those cases; the matching engine is untouched by this
release and its tiers, including Never, remain covered by the 2026-08-23
evidence above. Private-tab fill likewise unchanged and not re-run. Future
gates should use fixture hosts that are not `localhost` descendants.

### macOS-only release decision — 2026-08-24 (superseded 2026-10-10)

The product owner selected a macOS-only first release after Parallels repeatedly
hung during attempted Windows validation. This is a platform boundary, not a
waiver: Windows and Linux expose no 1Password surface and cannot start the
broker. Their ordinary artifact checks remain required, with an automated native
assertion that this feature is unavailable. Expanding support later requires an
explicit code, test, security, documentation, and live-account review.

### Windows and Linux enablement — 2026-10-10

On October 10, 2026 the owner asked for 1Password login fill on Windows and
Linux after user feedback that missing password-manager support blocked daily
use. Pinned SDK 0.5.0 already supports DesktopAuth on both platforms, and the
broker, picker, capsule, and page revalidation were platform-neutral, so the
change widens the capability gate and adds per-platform app detection and the
**Ctrl+Shift+P** shortcut (Ctrl+Alt is AltGr on international layouts). No
Electron fuse, signing, or entitlement changes are needed: only macOS's
library validation required the Plugin-helper exception.

Verified in the Linux container that day: the sandboxed native smoke test
(`npm run test:onepassword:utility`) loads the SDK in exactly one broker;
without the 1Password app, Verify fails closed with `desktop-unavailable`;
and acceptance scenarios F38-2 to F38-7 pass on Linux (they used to be skipped
there). The hosted Windows and Linux native workflows run the same smoke test.

Still open before release: the real-account matrix on Windows and Linux
machines, physical or virtual. Confirm on each that 1Password's **Integrate with 1Password
SDKs** setting is present and sufficient. 1Password's CLI documentation asks
for Windows Hello on Windows and a PolKit agent with system-authentication
unlock on Linux; whether the SDK needs the same is unverified, and Settings
copy should name any such prerequisite once confirmed. Also confirm the
Settings install hint and **Open 1Password** button on per-user and
machine-wide Windows installs and on deb/rpm Linux installs. The 1Password Snap
is not detected: pinned SDK 0.5.0 looks for its IPC library only in fixed
locations a Snap install does not provide, so fill cannot work there.

On Windows and Linux, **Ctrl+Shift+P** is handled before page dispatch
(`matchesOnePasswordShortcut` in `onepassword-availability.js`), like Blanc's
other browser shortcuts there, so it works while a page has focus and a site's
own Ctrl+Shift+P binding does not receive it.

### Windows and Linux real-account gate — 2026-10-10 to 2026-10-12

Both machines were virtual machines in Parallels Desktop on an Apple silicon
Mac. The checklist, with a row-by-row result table, is the owner's
*1Password on Windows and Linux: test checklist* document. Test items lived in a
disposable vault, **Blanc 1Password test**, with generated passwords nobody
displayed.

**Linux:** Ubuntu 26.04 LTS ARM64, GNOME on Wayland and on X11 through XWayland.
The machine ran an ARM64 development build (Electron 44.5.1, Chromium sandbox
on) of `182c615`, re-run on `7d6f8f5d`. The x64 AppImage can't run on ARM64.
1Password was the 8.12.40 ARM64 tarball from 1password.com, since ARM64 Linux
has no deb or rpm.

The whole fill matrix passed. Verify works with system unlock off: 1Password
then asks for the account password in its own dialog, so Settings needs no
extra prerequisite on Linux. Findings, all fixed:
- the fill prompt stopped appearing (#692, fixed in #696);
- a fresh approval dropped the waiting fill (#693, fixed in #700 and
  re-verified October 12 with the page scrolled during the wait);
- Open Settings in the setup prompt landed on General (#722);
- a second launch ran past the single-instance lock (#724, fixed in #726);
- "Search && Commands" on the shortcuts sheet (#727).

Electron's own "&Print…" title is #725.

**Windows on Arm:** Windows 11 Pro Insider 10.0.26220 ARM64. Blanc ships x64
only, and the ARM64 1Password installs an ARM64 `op_sdk_ipc_client.dll` that an
x64 process cannot load. On October 12 the owner chose an honest message over
an ARM64 build: #728 makes fill, Verify, and Settings say "1Password fill isn't
available on this PC" there. The Store (MSIX) 1Password wasn't detected
(#701); #702 fixed that.

**Windows x64, under emulation (October 12):** same VM, with 1Password's x64
MSIX (8.12.40.31, AgileBits signature checked) in place of the ARM64 one and
**Integrate with 1Password SDKs** on. Blanc was a private signed validation
build (Bananify Creative, Valid) from a never-merged test branch. It was main
at `a8e9fea3` with only the ARM64-translation check bypassed (run 38275899238),
then with broker diagnostics added (run 38312684624). The diagnostics logged
SDK call names, timings, and error text only. The VM has no Windows Hello, so
every approval asked for the account password. Verify and fill work without
Hello.

- **PASS:**
  - Settings install hint and **Open 1Password** for the Store MSIX.
  - Verify **Connected**.
  - A wrong account reports account not found.
  - A cancelled approval gives the didn't-authorize message, and a retry
    prompts again and connects.
  - The single match on `[::1]:48767` fills, with Never excluded.
  - Multiple matches show `username — title · vault` rows, and Exact and
    Second match each fill only themselves.
  - Escape on the picker fills nothing.
  - The one-way subdomain fills Anywhere.
  - A private tab fills.
  - Ctrl+L, or a tab switch, during the approval wait means nothing fills
    after approval.
  - A fresh-authorization cancel leaves both fields empty, and the retry
    prompts again.
  - The picker opens after a fresh approval.
  - No SmartScreen or antivirus warning appeared when the broker loaded
    1Password's library.
- **Fixed:**
  - #733: with several matching logins, the picker's parallel item reads
    failed with `IPC operation failed: -2`, shown as "1Password isn't
    available". Five matches failed every time.
- **Closed as a test artifact:**
  - #735: in the diagnostic build, 1Password re-asked to approve Blanc several
    times during one fill. After an approval, the next call could wait
    6–20 s and fail with `invalid client id`. The cause was the diagnostic
    tracing, not Blanc or 1Password (see *#735 resolved* below).
- **Observed, not filed:**
  - After another window took focus, the picker reopened on return once but
    not in two other tries (#700's reopen check reads window focus as the menu
    closes).
  - An error notice from a failed attempt stayed visible under the next
    attempt's picker until a success replaced it.
  - The not-authorized copy said to approve "Blanc Browser", while 1Password
    names the packaged Windows app "Blanc" (#741, since fixed: the copy now
    says "Blanc").

**Waiver — 2026-10-12.** The owner has no other Windows hardware and asked to
"waive any tests that I can't perform". After #735 made each remaining
Windows row cost several password prompts, the owner chose to stop and record.

Missing evidence:
1. A real x64 Windows PC. All Windows fill evidence is x64 Blanc and x64
   1Password under Arm emulation, on a test build.
2. A packaged x64 Linux AppImage with an account. The Linux evidence is an
   ARM64 development build.
3. Windows rows not run on 2026-10-12. All but the last two items ran and
   passed on 2026-10-13 (see *#735 resolved* below):
   - Navigate during Fill;
   - Settings (Ctrl+,) during the wait;
   - quitting 1Password before approving;
   - 1Password not running;
   - item changed while the picker is open;
   - the user-data scan for test passwords;
   - per-user and machine-wide installs;
   - key repeat, AltGr, screen reader, and permission precedence.

Risk:
- #733 showed up only on Windows. Other problems that emulation hides or
  causes stay unknown until Windows users report them. (#735 turned out to be
  a test artifact; see below.)
- AppImage-specific problems on x64 Linux, such as library paths or the
  sandbox, are likewise unseen.

Release notes and marketing claims for Windows or Linux 1Password fill must
stay within this evidence (`docs/marketing-claims.md`).

### #735 resolved and Windows back on — 2026-10-13

On October 12 the owner turned Windows fill off over #735 (PR #742), then
asked for Windows to be fixed and shipped as soon as possible. Narrowing it in
the Windows 11 on Arm VM, with Arm64 1Password and Arm64 Node so nothing was
emulated, found the cause in the diagnostic tracing itself:

- `@1password/sdk` 0.5.0 registers every `Client` with a
  `FinalizationRegistry` that calls `releaseClient` once the object is
  garbage-collected (`dist/client_builder.js`).
- The tracer used in the diagnostic Blanc build and in the Node broker probes
  returned `{ ...client, vaults, items }`. That dropped the only reference to
  the `Client`.
- After a few calls, garbage collection released the client, and 1Password
  treated the next call as a new client: a new approval prompt, then
  `invalid client id`.

Every wrapped run re-prompted; every unwrapped run didn't. As shipped, the
broker keeps the `Client` in `cachedClient` for its lifetime. Run under Arm64
Node with garbage collection forced between rounds, it completed three
5-match `find-logins` rounds after one approval: 25.5 s (including the
approval), then 1.32 s and 1.39 s.

So #735 is closed and #768 reverts #742. The waiver above still stands for
the missing real x64 PC and the rows listed below as still not run.

**Remaining Windows rows, run 2026-10-13.** Same VM with x64 1Password 8.12.40
under emulation. The Blanc build was a private signed validation build of
#768's head (Windows on) with only the Arm-translation check bypassed, no
diagnostics (run 38360342477, never merged, branch deleted). A small Node
helper held one approved SDK client to edit a test item and scan the profile.

- **PASS:** Navigate during Fill while 1Password's prompt waited. After
  approval, Blanc showed no picker and filled nothing.
- **PASS:** Settings (Ctrl+,) during the wait. Same result.
- **PASS:** item changed. The helper changed Second match (version 1 → 2)
  while the picker was open; choosing it gave "Login changed… Nothing was
  filled."
- **PASS:** quitting 1Password during the wait ended the fill with an error
  notice and nothing filled.
- **PASS:** with 1Password not running, fill said "1Password isn't available"
  within about 2 s and Blanc stayed responsive.
- **PASS:** no test passwords in user data. 108 files (about 10 MB) were
  searched in UTF-8 and UTF-16 after Blanc quit; a planted canary was found,
  and none of the five test passwords were.
- **PASS:** a normal 5-match fill after approval read every picker item with
  no further prompt.
- **Still not run** (covered by the waiver): per-user and machine-wide
  installs (only the Store package exists in the VM), key repeat, AltGr, a
  screen reader, and permission precedence.

### SDK 0.6.0 — 2026-12-17

`@1password/sdk` and `@1password/sdk-core` moved from 0.5.0 to 0.6.0. Reviewed
by diffing the two published packages:

- The `items` and `vaults` APIs the broker calls are unchanged, so there is
  still no field-projection read, and `createClient` still registers each
  `Client` with the `FinalizationRegistry` that releases it once
  garbage-collected: `cachedClient` (#735) stays necessary.
- The IPC library is still looked up only at the same fixed install
  locations, so the 1Password Snap is still not supported.
- The one change on Blanc's path: when the library can't be found or loaded,
  `createClient` now rejects with the cause ("1Password desktop application
  not found", `process.dlopen`'s own `ERR_DLOPEN_FAILED` error, or a library
  without `sendMessage`) instead of logging it to the console and failing
  later with "Native library is not available". `fixedErrorCode` maps all
  three to `desktop-unavailable`, as 0.5.0's failure was, and the dlopen
  message (which names a local path) never leaves the broker.
- New in 0.6.0 and unused by Blanc: 1Password Environments management, and
  stricter workload-identity configuration.
- `sdk-core`'s compiled `core_bg.wasm` grew from 13.95 MB to 15.24 MB. Its
  npm package still omits a license file; the committed evidence,
  `compliance/evidence/onepassword-sdk-0.6.0-LICENSE.txt`, is `LICENSE` at the
  SDK repository's `v0.6.0` tag, byte-identical to 0.5.0's. The open
  question about the wasm's corresponding source in
  `docs/ublock-origin-shipping-2026-10-03.md` applies unchanged.

Not yet run on 0.6.0, and due before a release ships it: the release gates
above on a signed macOS candidate (the Plugin helper still the only
library-validation exception, `npm run test:onepassword:utility`) and, on a
real 1Password account, DesktopAuth approval, one exact-domain fill, the
multiple-match picker, Settings Verify, and `desktop-unavailable` with
1Password quit.

### Windows/Linux live-account harness

Run the candidate and this loopback-only fixture server on the same test
machine:

```sh
npm run test:onepassword:live-server
```

The server binds only `127.0.0.1`, accepts GET/HEAD only, never submits forms,
and never logs requests or field values. Chromium resolves the `.localhost`
test names to loopback. Keep the terminal open and create disposable Dev-vault
Login items for these URLs, using the server's printed port (default `48765`):

| Item | Stored website | Autofill behavior |
| --- | --- | --- |
| Exact | `http://exact.localhost:48765/login` | ExactDomain |
| Anywhere | `http://parent.localhost:48765/login` | AnywhereOnWebsite |
| Never | `http://never.localhost:48765/login` | Never |
| Second match | `http://exact.localhost:48765/login` | ExactDomain |

Use `http://child.parent.localhost:48765/login` for the one-way subdomain case
and `http://exact.localhost:48765/signup` for signup refusal. The login page has
a **Navigate during Fill** link and a local field-state indicator; its Sign in
button is inert. For the fresh-authorization case, lock 1Password immediately
before invoking Fill, cancel the prompt, confirm both fields remain empty, then
retry and confirm the prompt returns and the broker is usable.

## Frozen names for the first release

The user-facing feature name is **1Password login fill**. The device-local keys
remain `onePasswordEnabled` and `onePasswordAccount`; broker methods remain
`find-logins`, `reveal-credential`, and `probe-package`, joined (first release
after v1.9.1) by `verify-account` — an addition, never a rename — which
performs authorization plus one discarded vault list and returns only
ok/error-kind for the Settings Verify button; `vaultId` and `itemId` remain
opaque SDK identifiers. Renaming any of these after release requires an
explicit settings/protocol migration rather than an incidental cleanup.
