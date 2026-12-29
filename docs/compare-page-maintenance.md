# Keeping /compare current

The chart covers the Blanc 2 desktop beta alongside Crest, Helium and Brave.
Arc for Mac and Windows [ended on December 22, 2026](https://resources.arc.net/hc/en-us/articles/44413577819159-Arc-Sunset-Frequently-Asked-Questions).
The previous comparison with Blanc 1 and Arc remains in the historical ledgers.

## When to re-check

- Review the desktop rows after each Blanc feature release or Chromium milestone.
  The website tests check the Mac feature version and the Chromium milestone on
  all three platforms. Maintenance builds can ship independently. If a build
  changes a capability, update that answer and the builds shown in Sources.
- Review the other browsers on the first working day of each month, after a
  major release and when a reader reports a correction. Check beta and
  early-access products first.
- Before the stable Blanc 2 launch, review beta status, platform limitations,
  Sync, protected streaming and the primary download link.

## Reviewing the chart

1. Check the Mac, Windows and Linux releases in the three
   `site/src/data/blanc-beta*.json` manifests. Read their tagged code, release
   notes and published claims records. Do not infer availability from a change
   on a development branch. Check the separate Player release for streaming.
2. Open every URL under `sources` in `site/src/data/compare.json` in a real
   browser. Follow the external comparisons guidance in `docs/marketing-claims.md`.
   Use first-party pages. Narrow claims to what they document. Use “Not stated.”
   when the sources are silent. Record an explicit answer if the sources now
   provide one.
3. Update the chart, `checked`, source review dates, `chromium` and the three
   `checkedAgainst` tags together. The page derives its dates and release links
   from these fields. A monthly check still updates the dates when the wording
   stays the same.
4. Record each cell, label, source and qualification in
   `docs/website-compare-claims-<Mac beta version>.json`. Keep the earlier
   release ledgers. For a new record update the path in
   `test/unit/website-feature-evidence.test.js`. Each platform has its own
   public tag, commit and evidence file. Check new or removed columns against
   the browser switcher, metadata and links to the chart.
5. Run `npm run site:build`, `bash scripts/ci-website-paths.sh --test-site`
   and the website browser tests including `test/site/compare.test.mjs`.
   Inspect desktop and phone layouts. Check the selector without JavaScript
   and verify each desktop download choice.
6. Get the owner's approval before publishing changes to comparison wording
   or adding or removing a browser. Use a website-only pull request and
   `npm run site:deploy`.
