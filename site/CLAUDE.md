# Marketing site (`site/`)

A self-contained **Astro** project (own `package.json` — the Electron app's root
dependency tree is untouched). Pages live in `src/pages/` (`index`, `download`,
`features`, `about`, `privacy`, `terms`, `changelog`, `arc-alternative`, `ublock-origin-after-chrome`, and
`features/{island,ad-blocking,private-tabs,command-palette,tab-groups,sync,security}`),
sharing `src/layouts/BaseLayout.astro` with three explicit page profiles —
island (index: rich OG), standard, legal
(privacy/terms: **no** analytics/consent, **no**
OG/Twitter meta). Don't flatten these differences — they're deliberate. The
footer is one shared component (`components/Footer.astro`, `.website-footer`),
a white band like the masthead. It has the Display Blanc lockup and the newsletter (the tagline “A
little less browser.” was retired on December 12, 2026, owner), three link
columns, then a legal and social row; a page can put numbered notes above the
columns through BaseLayout's `footnotes` slot, as the homepage does). Its top
edge is the horizon rule — a gold hairline with a soft glow rising into the page
above (`revamp.css`; see `docs/brand-usage.md`). The masthead is
`components/Header.astro`: one white, sticky 52px bar (`--site-header-h`) with
the small lockup and the direct links fed by `src/data/navigation.mjs` and kept
in step by `test/unit/site-navigation.test.js`. At 920px and narrower the links
fold behind a Menu button (an inline script, so phones never flash the full
row; without scripting they wrap onto a second row). From 921px up it is three
columns (#1735): the lockup, the links centered, and search, Download and Menu
held together on the right. On the homepage the two product links sit together
and the primary actions live in their respective tabs. The Browser menu's All features link is its one
primary button (`primary: true` in `navigation.mjs`). It never hides on scroll:
the homepage's sticky Island stage sits just below it. On the homepage and on
the night heroes of Privacy & Security (`/trust`, #1721) and Support
(`/support`, #1741) the bar starts clear over the first screen and turns solid
once the page scrolls (`overlayTone`, chosen by path in Header.astro; dark-tone
pages only from 921px up); without scripting it stays solid. While `src/data/mail-reservations.json`
says `open`, `components/MailReserveBanner.astro` puts a slim dark strip above
the bar, one link to `/mail#download` (the iPhone beta's TestFlight link since December 7, 2026; `/mail/reserve` before) naming the default ending, which scrolls
away while the bar stays put; Header.astro leaves it off the Mail, legal and
What's New pages (`test/site/mail-reserve-banner.test.mjs`). Site-wide styles are `src/styles/site.css`
plus `revamp.css`, both imported by `BaseLayout.astro`; pages add their own
(`home.css`, `features-bento.css`, `mail.css` …)
(bundled + hashed). **Every page's headings are Allo Display, and its text
is Allo Text** (Blanc 2.0 website rebrand, December 2026; Blubird Display and
Instrument Sans before it): two Modified Versions of Allo Variable 1.2.3 (SIL
OFL 1.1), committed in `public/fonts/allo/` and rebuilt byte for byte from the
pinned release by `scripts/build-site-fonts.py` (`--zip` takes a local copy
of the release, `--check` fails on a stale file). Allo Display is Black at
roundness 10 with the single-storey a and round dots built in, and has that
one weight, so heading rules ask for `font-weight: 900`; headlines sit at 0
tracking (`--site-font-display` and `--site-font-patron`), and a small Display
title, 24px and under, may open up to +0.03em (owner, October 22, 2026), never
negative. Allo Text (weights 400–700, roundness 50, no contextual alternates)
is the `html, body` stack and the site's own labels and controls, through
`--font-brand-text`. Both fall back to Arial matched to Allo's metrics
(`Allo Fallback` in `site.css`), and `BaseLayout.astro` preloads them.
Blancmail never used Blubird (owner, December 4, 2026): `/mail`, its subpages
and the homepage's Mail tab keep their own Allo file (*Mail page* below).
Mockups of the app's own UI (the Island
figures, demo UI, coded illustrations) use the app's face, Instrument Sans at
width 98 and +0.01em, never Blubird (owner direction, October 17, 2026); its
`@font-face` comes from the app's own file,
`src/renderer/pages/instrument-sans-latin-wdth-normal.woff2`, declared once
for every page by `BaseLayout.astro` (SpacesDemo, ShieldDemo and
NativeIslandHero also declare it for their shadow roots). Counts and key caps
in a mockup stay Inter, as in the app. The shared `.demo-island` replica in
`site.css` draws in it through `--font-app`, so the Island figures on the
feature pages and the share cards rendered from them follow; Inter stays
self-hosted via fontsource with a metric-matched `Inter Fallback` (also what
the site's own stacks no longer use). The `/features` bento tiles' mini UI (`.ui`,
`.demo-pill` in `features-bento.css`) still draws in Inter.
**A replica draws only what the released app's code draws** (owner direction,
October 17, 2026): copy each element, string and icon from
`src/renderer/overlay.html`, `overlay.js`, `styles.css` and
`copy/messages/en.json`, and invent no state, text or layout. The open panel's
action buttons and footer come from `components/IslandPanelActions.astro` and
`components/IslandFooter.astro`; the footer is one row. Resting-Island figures
(the Island, ad-blocking with its Site protection popover, private tabs,
security, vertical tabs) are `components/NativeWindowFigure.astro`, which
renders a whole Blanc window from the app's own markup and CSS
(`nativeWindowArt` in `src/lib/native-island-art.mjs`) and scales it as one
piece; never hand-draw a pill again. An Island figure is a desktop drawing,
so a narrow figure shows the same 620px drawing scaled down (container steps on
`.island-figure` in `site.css`), never a reflowed, icon-only or chrome-shedding
"phone" version, and the page behind a figure is always a desktop capture.
The display-headings rule at the end of `site.css` is what makes every
heading display; `test/site/site-type.test.mjs` and
`test/unit/site-font-fallback.test.js` enforce the faces, the weight and the
0 tracking. Newsreader and its condensed build were removed in December 2026.
These files are NOT under the root `tokens/` substrate guard.
`src/scripts/site.js` (release-link resolution + region-dependent website measurement with an opt-out, all pages
except legal) is Astro-processed. The Privacy choices panel never opens by itself (owner, November 19, 2026):
it opens only from a footer or note button, so where a choice is required, or the location is unknown,
measurement stays off until the visitor turns it on there. Anything needing a **stable URL** — favicons,
`og-image.png`, `logo.png`, `feature-*.png` (OG images), `robots.txt`,
`shots/**` (the Island figures' page captures) — lives in `public/`; never hash or
rename these.

**Blanc 2.0 website rebrand (owner decisions, December 11–12, 2026; PR #1934; readiness plan G9 Phase 5):** every `blanc.day` page, share card (`render-og-cards.mjs`, `render-press-card.mjs`) and media-kit logo is on **Allo**, **Champagne** surfaces (`--site-*` in `site.css`, repeated in `revamp.css` and `home.css`; `test/unit/site-cream.test.js`) and the custom sculpted `B-l-a-n-c` wordmark masters in `docs/design-system/wordmark/` (**H3** horizontal, **S2** stacked, **H4** lettering-only). There is **no tagline** for Blanc or Blancmail: “A little less browser.” was retired on December 12, 2026 (`docs/website-tagline-retirement-2026-12-12.json`). Product replicas keep the released app's faces and look until Blanc 2.0 ships. Blanc's emails (`cloudflare/newsletter-worker/src/email.js`) use Allo, Champagne and the H3 lockup's 480px PNG; Blancmail's emails, in bnfy/blanc-mail, still show the earlier `blanc-mail-lockup-*-480.png`, which `render-press-lockup.mjs` leaves alone.

**The lockup:** `components/BlancLockup.astro` draws the wordmark inline at
the masters' exact geometry: `horizontal` (H3; the 52px masthead's small size
and the footer's larger one), `stacked` (S2) and `lettering` (H4). The lettering takes the text color
(`--site-wordmark-ink` #24211F, `--site-wordmark-white` #F8F2E8 on dark), so
one drawing serves light and dark. `scripts/build-lockup-assets.mjs` copies the
H4 masters into `public/lockup/blanc-lettering-{ink,white}.svg` (checked
against `wordmarks.lock.json`) beside WebP exports of the Sunrise, rendered
from the textured master `assets/sunrise-mark-4096.png` (2048px and
256px, with the smaller file used in the homepage studio credit). `site:build` runs its `--check`.
`scripts/render-press-lockup.mjs` renders the media kit's Blanc and Blancmail
logos (and the emails' 480px PNG) from the H3 masters and the Blancmail
wordmark in `public/mail/wordmark/`. Blanc no longer uses Blubird: no website
page, card or screenshot tool loads it, and its installer (`site:fonts`) is gone.

**Homepage** (December 13, 2026, `pages/index.astro`, `styles/family-home.css`,
`styles/home.css` and `scripts/home.js`). Blanc Browser and Blancmail share the
opening. Selecting a tab updates the fragment and shows that app’s actions and
media. The two apps never switch automatically. Without script, the links go
to stacked sections. Blancmail shows still iPhone previews and uses the same
TestFlight URL and minimum OS as the Mail page. The dark header announcement
remains while reservations are open. The large address promotion and the
first-launch cards have been removed.

The Browser tab retains the **device tour** (November 23, 2026,
`docs/superpowers/specs/2026-11-23-homepage-device-tour-design.md`): tabs for
Desktop, iPhone, iPad and iPhone Duo, one slide at a time
(`scripts/device-tour.js`). The desktop slide is the floating Island window
without its traffic lights (`<FloatingIslandWindow lights={false} />`, owner);
the others are App Store 1.1 captures from `docs/ios/app-store/captures/`,
exported unchanged but resized by `scripts/build-device-hero-images.mjs` into
`public/devices/` and framed in CSS like the App Store screenshots. It moves on
by itself only with motion allowed and nothing holding it (pointer, focus, off
screen, a hidden tab); a chosen tab or the pause button holds it until play.
Without script only the desktop slide shows. Its captions are in
`docs/website-homepage-devices-claims.json`. When the App Store captures are
re-shot, re-run the export and update that ledger's release.

The overview links to the Island walkthrough, Spaces and blocking. The sticky
Island sits under the 52px header. Glance and gestures precede an expandable
set of other tools. The longer guides use native disclosures and keep their
fragment URLs. The Sunrise animates at the studio credit. Scroll effects use
`animation-timeline: view()` only when supported and motion is allowed.
The switching
steps, the Chrome comparison and the questions are data in the frontmatter;
without the script every path shows, and with it `home.js` shows one at a time
and preselects the visitor's system from the page itself, sending nothing.
Every sentence on the page must be recorded in a claims ledger
(`docs/website-family-homepage-claims.json` or an earlier ledger) or
listed there as a label; `test/unit/website-feature-evidence.test.js` fails
otherwise. There is no dark
mode toggle: it was removed with the redesign.

**Build contract:** `astro.config.mjs` pins `build.format: 'file'` (dist emits
`about.html`, `features/island.html` … — the exact pre-Astro URL layout; never
switch to directory format) and disables asset inlining
(`assetsInlineLimit: 0`, `inlineStylesheets: 'never'`) so CSS/JS are always
external hashed files. Internal links are root-relative extensionless
(`/features/island`) matching the canonicals Cloudflare Pages serves. It also
gives the CSS minifier real browser targets (`vite.build.cssTarget`): Astro
builds for `esnext`, and with no targets Lightning CSS folds
`animation-timeline` into the `animation` shorthand, which no browser accepts
yet. Every scroll-driven animation then vanished from the build while the
unminified dev server still showed it (October 2026);
`test/site/scroll-motion.test.mjs` checks the built site.

Commands (root proxies): `npm run site:dev`, `npm run site:build`,
`npm run site:deploy` (build + `npx wrangler pages deploy site/dist
--project-name=blancbrowser --branch=main` to the Cloudflare Pages project `blancbrowser`,
BNFY account, canonical domain `blanc.day` since October 13, 2026, read from
`src/lib/site-origin.mjs`; `blancbrowser.com` redirects there path for path through
`cloudflare/blancbrowser-redirects`, as does `getbowser.com`, per
`docs/superpowers/specs/2026-10-13-blanc-day-domain-design.md`, and
`test/unit/site-domain.test.js` keeps the old origin out of the site and its Workers).
**Deploy `site/dist`, never `site/`.** CI (`.github/workflows/site.yml`) builds
the site on any change to `site/**`, root `package.json` (a build input — the
JSON-LD `softwareVersion` imports its `version`), or the changelog generator.
The explicit `--branch=main` is mandatory: release worktrees are detached at
`origin/main`, and without it Wrangler labels the upload as a `HEAD` preview
that never reaches the canonical domain. After deployment, confirm Wrangler
reports `Environment: Production`, `Branch: main`, and the expected source SHA.

**Changelog pipeline:** `scripts/generate-site-changelog.mjs` (root, needs an
authenticated `gh`) fetches GitHub releases, scrubs the legacy "Bowser" name,
and writes **`site/src/data/releases.json`** (committed). `src/pages/changelog.astro`
renders it; `src/pages/changelog.xml.js` emits the RSS via `src/lib/rss.mjs`.
Each release parses into ordered **`sections`** (`{heading, blocks}`, blocks
being paragraphs and bullet lists) so a body renders in the order it was
written — an intro paragraph above the bullets it introduces, each heading
keeping its own list. Most releases are GitHub's auto-generated "What's
Changed" notes, whose boilerplate headings are dropped and whose bullets keep
their PR link; a hand-written body (v1.0.0 was the first) also uses `**bold**`,
`` `code` ``, and `[text](url)`. That inline markup becomes **typed spans**
(`text`/`strong`/`code`/`link`) that `components/ReleaseText.astro` maps onto
real elements — never an HTML string, and never `set:html`: bullet text comes
from contributor-supplied PR titles, so Astro's auto-escaping is what keeps
release notes from introducing markup. Inline link hrefs are pinned to
https/mailto. RSS flattens the same spans back to plain text.
`npm run site:changelog` regenerates; `npm run site:changelog:check` is the
freshness guard (release-time/manual — not in CI; needs `gh`), and
`npm run site:deploy` runs it first, so a deploy refuses a changelog behind
GitHub. Never hand-edit `releases.json`.

**Every build on the changelog (November 23, 2026, spec
`docs/superpowers/specs/2026-11-23-changelog-all-builds-design.md`):** the
same generator also writes **`beta-releases.json`** from the published
`chromium-beta-*` pre-releases (Mac, Windows and Linux, keeping what changed
and *Not in this beta yet*, dropping intros and download boilerplate), and
`npm run site:ios-changelog` (owner's Mac only, App Store Connect through
1Password) writes **`ios-releases.json`** after each App Store version goes on
sale. Only `src/lib/changelog-entries.mjs` reads those two files, so a beta
never becomes "the latest release" on Download, What's New, Roadmap or Bangs.
`/changelog` opens on **Stable** (desktop and iPhone; chips Stable, Desktop,
iPhone & iPad, Blanc Beta, All, kept as `?product=`), its header cards link
the newest release of each product, and `/changelog/{beta,iphone,all}.xml`
sit beside the unchanged desktop feed. The Mac beta's website PR
(`chromium/release/daily/site-pr.mjs`) refreshes `beta-releases.json` itself;
the hand-made Windows and Linux website PRs (`blanc-beta-windows.json`,
`blanc-beta-linux.json`) must run `npm run site:changelog` and include
`site/src/data/beta-releases.json`.

`release-feature-names.json` is the hand-maintained editorial
overlay (desktop releases only) that gives feature-bearing builds their short, scannable names on the
page; every detected feature release must have at least one, enforced by the
unit suite. A new hand-written release can avoid an overlay entry by starting
each feature bullet with a bold name (`- **Glance.** ...`), which the page
extracts automatically. `release.sh` runs the regenerate step (non-fatal) but no
longer seds any site file — the JSON-LD version and sitemap `lastmod` both
resolve at build time, so the routine post-release redeploy picks them up.

**Newsletter signup:** the footer form (`src/components/NewsletterForm.astro`,
rendered by both `Footer.astro` variants, legal pages included — it's a form,
not analytics) posts `{email, website}` to the `blanc-newsletter` Worker
(`cloudflare/newsletter-worker/` in the repo root; deploy/export/unsubscribe
runbook in its README). `website` is a honeypot; the Worker keeps a filled one
off the list but quarantines the address (`hp:`, 30-day TTL, visible in the
export) since autofill is the one way a human trips it — see the README.
The endpoint constant lives in the component, so a Worker URL change
means a site redeploy. The Worker stores only email + signup timestamp in KV;
no double opt-in yet and unsubscribe is manual (token-gated DELETE) until a
sending provider is chosen. The privacy page's "Newsletter (optional)" section
describes exactly this contract — change them together or not at all.
`components/NewsletterPrompt.astro` is the discreet signup card BaseLayout
adds to measured, non-legal pages (not `/mail*`, `/ambassadors`, `/patron`, `/teams`):
bottom corner, shown once per visit only after 8 s on the page and a quarter of it read,
never while the footer form is on screen, no focus stealing. "Not now" snoozes
it 60 days and a request from either form stops it for good, through one
`localStorage` entry (`blanc-newsletter-prompt-v1`) that the privacy page
discloses. It submits through NewsletterForm's script
(`form[data-newsletter-prompt]`, `blanc:newsletter-requested` event), so the
Worker contract stays in one place; `test/site/newsletter-prompt.test.mjs`.
Add `?newsletter-card` to a page's URL to show it at once for checking; that
ignores and never writes the memory.

**Blanc Patron (`/patron`):** the footer and the homepage’s studio links
point here (the header dropped its Patron link on November 23, 2026). It
explains the plans, the single Polar checkout link (the buyer picks
monthly or annual there; the same link as the app's Patron settings) and
activation with the license key. Its copy repeats claims from the Terms,
Privacy and About pages; keep it in step with them.
Owner direction (October 17, 2026): the page names the payment provider only
by role, never as Polar (the Terms and Privacy Policy still name it, as the
law needs), and offers Patrons priority feature requests: requests emailed to
support@blanc.day from the checkout address are read and answered first.
Patron still unlocks no browser features.

**Mail page (`/mail`, owner, December 4, 2026):** rebuilt in the Blancmail
brand as an Apple-style product page on warm paper (Direction A, chosen from
three mockups). It is soft and light: no gold envelope, no dark gold stage, and
gold only in the wordmark's Sunrise and small text ("we're softening up to
target a wider demo"). The order is the hero (the Blancmail wordmark, "A better
place for your mail.", one primary action: Join the beta on TestFlight
(`mail-iphone-beta.json`, owner, December 7, 2026), with Reserve your address
while `mail-reservations.json` says `open` and the waitlist as quiet links; then the Mac capture with the iPhone
standing at its right edge), the Blanc address (the lead feature), one chapter
per feature (`chapters` in `mail.astro`: a Mac | iPhone radio switch where both
apps have it, one device otherwise), "And the details" as a two-column list,
pricing, questions and a light closing with the waitlist. `/mail` is set in
**Allo**, the Mail apps' typeface, not Blubird and Instrument Sans: Allo
Variable 1.2.3 (OFL) cut to Latin and to the weights and roundness the page
uses by `scripts/build-mail-brand.py`, which also writes the web copies of the
approved wordmark into `public/mail/wordmark/` (their `?v=` is the SVG's SHA-256
prefix), plus `blancmail-lettering-light.svg`, the lettering alone: the Mail bar
shows no Sunrise (owner, December 4, 2026), only the `/mail` hero shows the whole
wordmark. `styles/mail-brand.css` holds the face and the paper tokens; the Mail
bar loads it, so every `/mail/*` page gets the paper bar too. **Blubird is never
used with Blancmail** (owner, December 4, 2026): every `/mail/*` page's `<main>`
carries `.mail-type`, so its headings are Allo Black (the reserve page keeps its
dark gold stage, with an Allo title), and the homepage’s Mail tab sets its
headline in Allo (`family-home.css` and `mail-brand.css`).
`test/site/site-type.test.mjs` fails on Blubird anywhere on a Mail surface. Every sentence is in
`docs/website-mail-redesign-2026-12-04.md`, and
`test/unit/site-mail-brand.test.js` fails on a sentence the ledgers don't hold.
`MailShot` gives each group of captures one "Preview builds" caption; a capture
not yet taken is `pending` (an empty frame saying what goes there), and
`scripts/check-mail-captures.mjs`, run by `site:deploy`, refuses to deploy
while one is left. The Mac and iPhone are recaptured in light mode only when the
owner says, because the Mac must sit idle.

**Mail pricing and providers (owner, December 7, 2026, and December 4, 2026):** the
page shows one plan, Blancmail, at $5.99 a month or $49.99 a year, and every
subscription includes the mailbox: one Blanc address with 15 GB, one custom domain with
up to 10 addresses, 10 hide-my-email aliases, on iPhone and the web and the Mac when it
arrives. Reservers pay $34.99 for their first year (a $15 Polar code emailed only to
them, never shown on the site). There is no app-only plan, address add-on or Blanc
Bundle for new customers; existing ones keep renewing, which the Mail terms say. Decision:
bnfy/blanc-mail `docs/superpowers/specs/2026-12-07-one-plan-pricing-design.md`, which
supersedes the November 24 add-on layout and the December 5 prices. The owner committed on December 4, 2026 to launching with Gmail and
Proton Mail, so the Mail pages name both again, always as Mac accounts, with
Proton through Proton Mail Bridge (reversing
`docs/website-mail-no-proton-2026-11-24.md`). The Mail repository still builds
customer releases without Proton; it must follow before launch. Spaces may be
named too. Prices come from `src/data/mail-commerce.mjs`.

**Running the site tests:** `test/site/*.test.mjs` default to
`http://127.0.0.1:4322`, the port CI serves the build on. Locally, another
worktree's dev server may already hold that port, so set `BLANC_SITE_URL` to the
server for the checkout you changed (for example `http://localhost:4321`),
or every page test fails or, worse, passes against the wrong branch.

**The name is one word: Blancmail** (owner, December 4, 2026): every page,
heading, title, meta description, FAQ answer and alt text says Blancmail, never
"Blanc Mail". Code, file and URL names (`/mail`, `mail-*`) and dated records
(earlier claims ledgers, release incidents) keep what they had. The newsletter
and survey Workers' emails still say "Blanc Mail" until they are changed and
deployed on their own.

**Blanc for Teams (`/teams`):** a pilot interest page for branded builds,
from the draft in the "Blanc for Teams pilot" doc (October 18, 2026). It is not in
the sitemap, the header or the footer, search engines are told not to index it, shows no price, and its one call
to action is an email to support@blanc.day; the name and the contact link are
constants at the top of `pages/teams.astro`. Every sentence, meta copy
included, is recorded in `docs/website-teams-claims-v1.37.json`, and
`test/unit/website-feature-evidence.test.js` fails on unrecorded copy or on the
draft wording it corrected. Name no third-party providers there.

**Blancmail waitlist:** `components/MailWaitlistForm.astro` (on `/mail`, twice,
and in the Mail bar) posts `{email, website}` to the same Worker's
`/mail-waitlist` route. It is a separate double opt-in list under its own
`mailwait*` KV prefixes, never joins the newsletter, and is purged after the
Mail launch announcement (runbook in the Worker README). The form copy, the
Worker contract and the privacy page's `#mail-waitlist` section must change
together.

**Blancmail survey:** `pages/mail/survey.astro` and
`components/MailSurveyForm.astro` post anonymous answers to the separate
`blanc-mail-survey` Worker (`cloudflare/mail-survey-worker/`), which keeps no
request logs and stores only the answers and the ISO week. Its ids live in the
Worker's `src/survey.js`; the page, the Worker contract and the privacy page's
`#mail-survey` section change together. `src/data/mail-survey.json` (`open`)
shows the form or a closed message, and ships `false` until the go-live PR
in the Worker README opens it with the Worker; the page is noindex and unlisted, and
closing (summary, purge, flag, privacy update) follows the Worker README.
Spec: `docs/superpowers/specs/2026-11-12-mail-feature-survey-design.md`.

**Ambassador applications:** `src/pages/ambassadors.astro` posts the compact
application form to `/ambassador-apply` on the same Worker. It sends name,
email, one HTTPS creator-profile URL, a short introduction, and the hidden
honeypot. The form has a real form-encoded POST fallback so script failure can
never put application data into a URL. The Worker validates the request, uses
its `AMBASSADOR_RATE_LIMITER` binding, then asks Resend to deliver it to the
fixed `AMBASSADOR_TO` inbox with the applicant as reply-to.
It never writes applications to KV or enrolls applicants in the newsletter.
The application form, Worker contract, and privacy-page disclosure must change
together. Deploy the Worker and confirm inbox delivery before deploying a site
version that advertises the form.

**Sitemap:** `src/pages/sitemap.xml.js` — an explicit route manifest with
per-route `changefreq`/`priority`, asserted at build time against the real
page list (adding/removing a page without updating the manifest fails the
build; that's the point). Served at `/sitemap.xml` (URL unchanged for Search
Console).

Releases don't deploy the site. After a release: `npm run site:changelog`,
commit `releases.json`, update the Feature Roadmap, re-pin the Bangs page to
the new tag (`npm run site:bangs -- --ref <tag> --release <tag>`), after a
feature release re-check `/compare`, then `npm run site:deploy`.

**Compare page (`/compare`):** `src/pages/compare.astro` renders the
owner-approved chart in `src/data/compare.json` (Blanc next to Crest, Arc,
Helium and Brave; spec
`docs/superpowers/specs/2026-11-02-compare-page-design.md`). Every cell is a
claim in `docs/website-compare-claims-<release>.json`, answers about other
browsers cite first-party pages the page links, and a cell whose pages are
silent reads `Not stated.`. It is re-checked after each Blanc feature release
(`test/unit/site-compare-data.test.js` fails until `checkedAgainst` moves),
every month for the other browsers, and when Arc ends on December 22, 2026
(a build after `endsOn` drops its column). Procedure and schedule:
`docs/compare-page-maintenance.md`. Changed cell wording needs the owner's
approval.

**Feature Roadmap (`/roadmap`):** `src/pages/roadmap.astro` renders the
hand-edited `src/data/roadmap.json` (Now / Next / Later, no dates) plus a
Recently shipped list built from `releases.json` and
`release-feature-names.json`. After every release, in the same follow-up as
the changelog: add concise feature names (40 characters max) for the new
version if it shipped features, move anything that shipped off the roadmap,
re-check every remaining item against the release, and bump `updated`. The
page must never list as planned something the changelog shows as shipped.
`test/unit/site-roadmap.test.js` fails while `updated` is older than the
newest release in `releases.json`, so the changelog refresh cannot land
without that review.
Roadmap copy describes plans, so keep each item's qualifier (testing, paused,
depends on…) and follow `docs/marketing-claims.md`.

**Bangs page (`/bangs`):** `src/pages/bangs.astro` is icon-first (the
redesign of October 17, 2026,
`docs/superpowers/specs/2026-10-17-bangs-page-redesign-design.md`): a search,
the app's own popular bangs as icon cards (`featuredCards` in
`src/scripts/bangs-directory.mjs`, never hand-picked), a fold into the full
list, and one short *How bangs work* section. Every bang it asks you to type is
the app's chip (`.bang-chip` in `site.css`). Its data never comes from main's
working tree, which runs ahead of the public release:
`scripts/build-bangs-data.mjs` reads the app's
`src/renderer/pages/bangs-catalog.js` at one pinned git ref and writes
`src/data/bangs.json` (the directory, with the bangs that search through
Google or DuckDuckGo tagged), `public/bang-hosts.json` (the hosts the icon
server answers for, which it reads from blanc.day, so a re-pin plus a site
deploy updates it with no Worker deploy) and
`public/licenses/kagi-bangs-MIT.txt`. Never hand-edit those; `npm run site:bangs:check` and
`test/unit/site-bangs-data.test.js` guard them. Since bangs shipped in public
v1.36.0, the data is pinned to the latest release tag (`release` must equal
`releases.json`'s newest tag, so a release's changelog refresh fails the data
test until the page is re-pinned in the same follow-up), and the page's copy is
recorded in `docs/website-v1.36-claims.json`. Site icons load from the same
origin at `/bang-icons/<host>`, answered by the bang icons Worker
(`cloudflare/bang-icons-worker/`), never by a third party; each sits on a
lettered tile that stays when a site has none, and `scripts/verify-seo.mjs`
skips those paths as it skips `/dl/*`. What a visitor types never leaves the
page; it fetches only its own data file and the icons of the cards and of the rows it shows.

**Slash-command lists:** the command palette page and its Support guide list
commands through `src/lib/released-slash-commands.mjs`, never straight from
the root `copy/slash-commands.json`, which runs ahead of the public release.
A command merged on main stays in `src/data/unreleased-slash-commands.json`
until a release ships it; `test/unit/site-slash-commands.test.js` compares
that list with the latest release in `releases.json`, so the post-release
changelog refresh is also when a shipped command comes off it.

**Support (`/support`, redesigned November 23, 2026, #1741, spec
`docs/superpowers/specs/2026-11-23-support-page-redesign-design.md`):** one
page for all of Blanc, with product tabs for desktop, iPhone & iPad, Blanc Beta
and Mail. The tabs are radios that switch their panels in CSS with `:has()`
(`styles/support.css`), so the page works without scripting; where `:has()` is
missing every panel shows under its name. `scripts/answers.js` (shared with
`/trust`) adds search across every tab, deep links that open the right tab
(`/support#iphone-pair`, and the legacy `/faq#…`), `?product=desktop|iphone|beta|mail`
and an iPhone & iPad preselect for iOS visitors, read from the page itself.
Which row sits in which tab and group is `src/data/support-products.json`; the
desktop guides and answers keep their text and ids (`support-questions.json`
keeps its first 22 answers in order, new `iphone-`/`beta-` answers are
appended), and Mail's questions come from `src/data/mail-questions.mjs`, which
`/mail` renders too. Every `<details id>` is a deep link that other pages, the
site search and `verify-seo.mjs` rely on: never drop or rename one. Every new
string is in `docs/website-support-redesign-2026-11-23-claims.json`, which
`test/unit/site-support-page.test.js` checks word for word; the Beta answers
name no version, say updates are offered, and keep the protected-video and
Sync caveats. The App Store listing's Support URL and the Windows beta's
`help_center_url` still open the desktop tab (`?product=iphone` and
`?product=beta` would open theirs).

**Features (`/features`, November 23, 2026, #1736):** a two-column header ("A
quiet browser with a lot built in.", a lead, Download and See what's new) over
the bento, which covers features through public v1.52.0; its sentences are in
`docs/website-features-bento-claims-v1.52.json`.

**Download page (`/download`, reimagined November 14, 2026):** the owner
asked for far fewer words. One button for the visitor's system sits under a
Mac / Windows / Linux / iPhone segmented control (radios that switch the
panels in CSS, so it works without scripting; `src/scripts/download-switcher.js`
only preselects the system). The Mac panel has two quiet tabs, Download and
Homebrew (owner, November 23, 2026): two more radios swap the download
(button, requirement and the Intel link, which must stay a direct child of
`[data-download-options]` for `site.js` to reveal it) and the Homebrew
command with its Copy button, in panes that share one grid cell so the panel
keeps its height. Below come the tiles and one line of facts. First, across the row in dark
ink, the **Betas** panel (owner, November 23, 2026: compact cards that
expand): one row each for Blanc Beta for Mac, Windows and Linux, showing the
platform, its beta or build number and Chromium major version and its
download, every row closed until its Details (`<details>`, so it works
without scripting) opens the full versions, the requirement and release day,
what isn't in the beta yet and the release notes; Linux shows an x64 / arm64
switch (two radios, CSS `:has()`) beside .deb and .rpm buttons. The Android
beta row left on December 10, 2026, and the iPhone and iPad TestFlight row on
December 11, 2026, when the owner turned the public TestFlight link off (retired
for now; its claims wait under `retiredClaims` in the Download ledger). A click anywhere on a desktop beta row opens its details, and each
beta row shows "Last updated" as a relative date filled in by
`src/scripts/beta-rows.js` (hidden without scripting). It counts calendar
days where the viewer is from the data's `publishedAt`, the release's exact
publish time from GitHub (`gh release view <tag> --json publishedAt`), and
falls back to the UTC `published` day; counting UTC days alone made the three
betas published on December 2, 2026 read "yesterday" in New York from 7 p.m.
that evening. A Windows or Linux beta's website PR sets both fields
(`test/unit/site-beta-rows.test.js` requires it), and the Mac generator
(`site-pr.mjs`) writes them. While the iPhone and iPad row was up it named the newest build in the public
TestFlight group from `src/data/ios-testflight.json`, kept current by
`npm run site:ios-testflight` on the owner's Mac; if the beta returns, restore
the row and its two retired claims, and add `joinUrl` back to
`src/data/ios-availability.json`. The iPhone and iPad and Homebrew tiles were removed on November 23,
2026: the App Store button stays in the iPhone tab, and Homebrew moved into the
Mac panel. Keep every `/dl/*`
link, the `#download-options` anchor the rest of the site links to, the
measurement disclosure before the tiles, the phone note and the iCloud
Keychain limitation. Every piece of text is recorded in
`docs/website-download-redesign-2026-11-14-claims.json` (the Betas panel's heading and sentence and its Mac row in
`docs/website-blanc-beta-<version>-claims.json`, which records the beta and
Chromium lines twice because they show in the row and in its details; the
Windows row in `docs/website-blanc-beta-windows-<version>-claims.json`; `/dl/beta-win` and
`site/src/data/blanc-beta-windows.json` are updated by hand for each Windows
beta, and `test/unit/site-blanc-beta-windows.test.js` keeps them equal; the
Linux tile's sentences are in `docs/website-blanc-beta-linux-<version>-claims.json`,
its four packages go through counted `/dl/beta-linux-<arch>-<format>` routes
(`BETA_LINUX_DOWNLOADS` in blanc-ping's `dl.js`, updated by hand with each Linux
beta), and `site/src/data/blanc-beta-linux.json` carries those assets and the
repository commands copied verbatim from `chromium/linux/manual-repository.md`
on `chromium/next`, checked by `test/unit/site-blanc-beta-linux.test.js`), and
`test/unit/site-download-page.test.js` fails on any unrecorded text; large
headings carry no full stop.

The JSON-LD deliberately has
**no `aggregateRating`** — no real user ratings exist yet; fabricating one
violates Google's structured-data policy. `logo.png` (1024², the gold
mark in the centered 824px box on white), `apple-touch-icon.png` (180², the
light Dock icon's composition: the gold mark at 80% width on its cream field,
full bleed), the favicon family (the gold mark with no tile; the `.ico`
carries 16 to 64px frames for tabs and the Island's pinned tiles), the email
signature images (gold, no white edging), and the two launch cards are
generated by the root `scripts/build-brand-assets.js` (`npm run brand:build`;
`brand:check` guards drift) from the Sunrise artwork in the transparent
`assets/sunrise-mark-4096.png`, downsampled and never redrawn. Since December
13, 2026 every Sunrise on the site is the gold artwork (owner); the ink
silhouette survives only in the dated launch cards and the Product Hunt
thumbnail, which record what those launches used. Never hand-edit those
outputs. `og-image.png` and
`feature-*.png` are Sunrise share cards rendered by
`site/scripts/render-og-cards.mjs` (after a build) from the gold
`sunrise-hero-mark.png`, each page's own headline and eyebrow, and real
product: a public native capture or the page's own Island figure (see
*Share cards* in `docs/brand-usage.md`). The card renderers set type in
the website's own Allo files through `scripts/allo-card-fonts.mjs`, and
`og-image.png` shows the stacked (S2) lockup master; `press/blanc-press-card.png` reads
`favicon.svg` via `render-press-card.mjs` (from the media kit's native
expanded-island capture). The demo island shows no
favicon on its blank tab because the app hides that slot on internal pages. Utility scripts in `site/scripts/`: `verify-parity.mjs` +
`shoot-pages.mjs` (conversion-era comparators against the `site-pre-astro` git
tag) and `compress-images.mjs` (re-runnable lossless image optimization —
jpegtran + oxipng via Homebrew, with a pixel/ICC/cICP-equality gate; several
PNGs are cICP Display P3, so never optimize them with a tool that drops
ancillary chunks).
