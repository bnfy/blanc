# Tabs that come back after a uBlock Origin outage

**Date:** 2026-12-07
**Status:** approved by the owner 2026-12-07 ("Yes, fix them", after the
investigation below)
**Amends:** `docs/superpowers/specs/2026-10-06-ubo-automatic-recovery-design.md`
(decision 4, "A fourth eligible failure in that window stops retrying and
shows today's manual recovery") and the matching sentence in
`CLAUDE.md`/`AGENTS.md`. Fail closed, the three-per-10-minutes limit and the
no-substitution rule are unchanged.

## Why

A Windows user on 1.55.1 reported on 2026-12-07 that whenever uBO "goes down"
the active tab is unusable: refreshing does nothing, and even after
restarting uBO in Settings the tab stays stuck, so they open a new one. They
asked for automatic restarts, a restart button in the shield, and tabs that
work again after a simple refresh. Their diagnostics export held two GPU
process crashes (exit code 34) and an unclean exit, and nothing about uBO: the
crash ledger never recorded blocker failures.

Reading `main` (`5426f5a3`) found four causes:

1. **Reload reloaded the error page.** A cancelled load becomes
   `blanc://error/?url=…&code=-20`. The toolbar's Reload, the menu and keyboard
   Reload, the mouse gesture, the tab menu and the tab selection's Reload all
   called `wc.reload()` on that page, which only showed the same error again.
   Only the page's own **Try again** link loaded the site.
2. **Pages blocked after automatic recovery gave up never came back.** The
   2026-10-06 design reloads only loads cancelled *during* an episode
   (`noteOutage` was called from the hold queue and from rejected decisions).
   Once the budget or deadline ended the episode, `decide()` cancelled every
   request without recording it, so a manual Retry reloaded nothing.
3. **Recovery stopped for good after the third restart in 10 minutes.** After
   that the profile stayed closed until the user found Settings.
4. **Retry lived only in Settings.** The blocked page linked to Blocking
   settings; the shield popover only said "Blocking needs attention".

## Decisions

1. **Reload on an error page retries the failed address**
   (`src/main/tab-navigation.js` `errorPageRetryTarget`, `reloadOrRetry`). Only
   http(s) addresses; never an inert tab's explanation or a kept local-file
   record, which offer no way to load the page. Every user Reload goes through
   it: toolbar, menu/keyboard, gesture, tab menu, selection and the page's
   right-click menu.
2. **Pages cancelled while uBO is down reload when it is back.** `decide()`
   records the outage for a cancelled main-frame GET whenever the provider is
   not ready, not only during an episode. The existing token rules apply
   unchanged: bound to the exact request, claimed within 10 s by its own
   `-20` failure, reloaded only while the tab still shows that error page, at
   never POST. Because an outage can now outlast tabs closed meanwhile, a
   33rd token evicts the oldest instead of being refused, so the newest
   blocked page always reloads. A manual or automatic Retry then reloads them.
3. **uBO tries again later.** When an episode ends for `budget` or `deadline`,
   or a recoverable failure finds the budget spent, the provider starts a new
   episode once `budget.nextAllowedIn()` allows another restart and at least
   `LATER_RECOVERY_MIN_MS` (60 s) later. The later episode takes its attempts
   from the same budget, so there are still at most three automatic restarts
   per profile in any 10 minutes. A manual Restart that times out or fails
   to start (`ubo-startup-timeout`, `ubo-initialization-failed`) is tried
   again later the same way, as those codes are within an episode. Never
   after an `ineligible` ending or a failure before the first ready; cancelled by disposal, by reaching ready
   and by any episode starting, and skipped if a manual Retry, a different
   failure or disposal got there first. Only the timer armed by the latest
   ending can fire. The timer is unref'd.
4. **Restart from where the failure shows.**
   - Shield popover: **Restart uBlock Origin** (`shield.uboRestart`), shown
     when the active blocker is uBO, it has failed, blocking is on and the tab
     is not private (`shieldProviderModel().canRestartUblock`). It calls the
     new `browserAPI.retryBlocking` (`chrome:blocking-retry`), which retries
     the active tab's profile only from the open shield popover.
   - Blocked page (`code=-20`): **Restart uBlock Origin**
     (`error.blockingRestart`, then `error.blockingRestarting`), shown only
     while uBO has failed in that tab's profile
     (`bowserPages.errorPage.blockingRestartable`). `restartBlocking` takes no
     arguments: main resolves the sender's own tab and profile, retries, then
     loads the page's address through `queueTabNavigation`, which coalesces
     with an outage-token reload of the same tab. The tab is looked up again
     after the restart and when the load runs: a tab closed (parked), slept,
     made private or navigated meanwhile is left alone.
5. **The crash ledger records uBO outages** (`kind: 'blocker'`): `failed`,
   `restarting` (with attempt), `exhausted` (with reason) and `recovered`, with
   the error code. No URL, profile or page. At most 20 of the ledger's 50
   entries are blocker events, and a blocker event only takes a free slot or
   replaces the oldest blocker event, so outages never push process crashes
   out. Settings and the trust receipt keep counting crashes only, but
   Clear stays available while any record is stored. Outage records are a
   routine (debounced) save, never a synchronous write inside a provider
   state change.
   `createBlockerTracker()` turns provider status broadcasts into these
   events; startup records nothing, and a recovery is credited to an
   automatic attempt only when it ends a restart episode (otherwise attempt
   0, a manual Retry).

## Not in scope

- The GPU process crashes in the report. A tab whose compositor stopped
  after a GPU crash may also look frozen; that needs a Windows reproduction
  first.
- Back/Forward on an error page, which go through Chromium's own history.
- Changing the decision deadlines, the 30 s episode bound or the budget.

## Invariants (added to the 2026-10-06 list)

1. Reload never loads anything but the failed http(s) address shown on the
   error page, or the page itself elsewhere.
2. A later episode never exceeds the 3-per-10-minutes budget and never starts
   sooner than 60 s after the episode that gave up.
3. The error page and shield restart only a failed uBO, only for the asking
   tab's own profile, and never in a private tab.
4. Ledger blocker events carry no URL, profile or page detail.

## Testing

- `test/unit/tab-navigation.test.js`: retry targets (blocked, crashed,
  certificate pages; inert and local-file records refused; javascript:, missing
  and non-error URLs refused) and Reload's branch.
- `test/unit/ublock-recovery.test.js`: `nextAllowedIn()` and the new constant.
- `test/unit/ublock-provider-recovery.test.js`: a later episode after the
  budget is spent; none after an ineligible failure or disposal.
- `test/unit/ublock-provider-outage.test.js`: a page cancelled after recovery
  gave up reloads after a manual Retry; a POST cancelled then is never recorded.
- `test/unit/shield-model.test.js`: `canRestartUblock`.
- `test/unit/diagnostics-model.test.js`: blocker events sanitised, capped and
  tracked once per transition.
- `npm run browser-api:check` covers `retryBlocking`, `canRestartUblock` and
  the two error-page bridge members; `npm run copy:check` the three strings in
  all six languages.
