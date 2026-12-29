# domutils and css-what build-tooling reachability review

Reviewer: Claude (Claude Code), with the owner's approval to record this
exception on December 22, 2026. Reviewed source: the website branch for Blanc
Beta 2.0.0-beta.28, based on `main` at `23d052c81`.

Six advisories published on December 22, 2026 affect domutils through 4.0.2
(fixed in 4.1.0): GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr, both high, and
GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762, GHSA-5pwf-qwq7-cwxj and
GHSA-pvqx-4ghw-x6gp, moderate. Each makes a deeply nested or very wide
document, or a crafted feed, use excessive CPU or overflow the call stack.
Three moderate advisories from December 10 affect css-what before 8.1.0:
GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942 and GHSA-9j36-46c5-8qff. The audit
gate rejects a package rated high unless every advisory under it is accounted
for, so the moderate ones are recorded too.

## What was fixed

- The website moved to domutils 4.1.2 and css-select 7.0.0 through
  `site/package.json` overrides. svgo 4.1.0 gives byte-identical output for
  the site's 25 SVG files and for a sample whose `<style>` selectors use
  css-select.
- The Firefox tab-import add-on's tools moved to semver 7.8.6.

## What remains, and why it doesn't affect Blanc

```
extensions/blanc-tab-import: web-ext 10.6.0 -> addons-linter 10.10.0
  -> cheerio 1.2.0 -> domutils 3.2.2, css-what 6.2.2      (development only)
site: astro -> svgo 4.1.0 -> css-what 7.0.0               (static build only)
```

- A maintainer runs web-ext by hand (`lint:firefox`, `build:firefox`,
  `sign:firefox`) on the add-on's own committed files, which hold one HTML page
  of 895 bytes. The selectors are the linter's own.
- svgo reads SVG files committed to this repository.
- Neither tool ships in the desktop app, a release payload, the deployed
  website or the tab-import Worker, and neither is given anything from a
  visitor or a website.

No compatible fix exists: with cheerio 1.2.0, the newest release, domutils 4
fails with `adapter.isTag is not a function`, and css-select 7 fails with
`_compileToken is not a function`. The newest web-ext (10.10.0) still uses
cheerio 1.2.0.

## Re-review when

- cheerio, web-ext or svgo releases a version that accepts domutils 4.1 or
  css-what 8.1: update and retire these statements.
- `test/unit/dependency-vex.test.js` fails: an affected domutils reached
  another lockfile, a reviewed version changed, or the add-on gained a page.
