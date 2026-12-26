const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const baseline = (file) =>
  execFileSync(
    "git",
    ["show", `a3e4a9dbf166730856b6f5fc87417770c7886d7b:${file}`],
    { cwd: root, encoding: "utf8" },
  );
// Compare checked-in prose only; this helper never produces renderable HTML.
const comparisonText = (html) =>
  html
    .replace(/<[^>]*(?:>|$)/g, "")
    .replace(/\s+/g, "")
    .trim();
test("prose comparison handles complete and incomplete markup", () => {
  for (const markup of [
    "<p>Reviewed <strong>evidence</strong></p>",
    "Reviewed evidence<script",
    "Reviewed evidence<<script>",
  ])
    assert.equal(comparisonText(markup), "Reviewedevidence");
});
test("the October 2 transparency answers survive consolidation verbatim", () => {
  const original = JSON.parse(
    baseline("site/src/pages/faq.astro").match(
      /const QUESTIONS = (\[[\s\S]*?\]);/,
    )[1],
  );
  // The only reviewed wording changes since, applied in order: the Blanc
  // Spaces rename, free Blanc Spaces, the v1.34.0 memory re-run, 1Password on
  // every platform, then the v1.43.0 castLabs Electron runtime. Each
  // must still find its exact prior text, so no stale exception lingers.
  const supportAnswers = [
    "docs/website-blanc-spaces-rename-2026-10-11.json",
    "docs/website-blanc-spaces-free-2026-10-14.json",
    "docs/website-memory-rerun-2026-10-15.json",
    "docs/website-1password-all-platforms-2026-10-16.json",
    "docs/website-ecs-runtime-wording-2026-10-24.json",
  ].flatMap((file) => JSON.parse(read(file)).supportAnswers);
  for (const { id, before, after } of supportAnswers) {
    const entry = original.find((candidate) => candidate.id === id);
    const field = ["q", "a"].find((key) =>
      [entry?.[key]].flat().includes(before),
    );
    assert.ok(field, `obsolete rename exception for ${id}`);
    entry[field] = Array.isArray(entry[field])
      ? entry[field].map((value) => (value === before ? after : value))
      : after;
  }
  const current = JSON.parse(read("site/src/data/support-questions.json"));
  // New answers may be added; every original must survive verbatim, in order.
  const survivors = current.filter((entry) =>
    original.some(({ id }) => id === entry.id),
  );
  assert.deepEqual(
    survivors,
    original,
    "All engine, privacy, AI, audit, licensing and Patron answers must survive.",
  );
  assert.match(read("site/src/pages/support.astro"), /questions\.map/);
});
test("release evidence, audit status and known Sync findings stay visible outside disclosures", () => {
  const original = baseline("site/src/pages/features/security.astro");
  const evidence = read("site/src/components/ReleaseEvidence.astro");
  // Re-checked against public v1.52.0 on November 23, 2026. Each reviewed
  // change in docs/website-trust-v1.52-claims.json must find its exact prior
  // text in one of the two sections, so no stale exception lingers.
  const updates = JSON.parse(
    read("docs/website-trust-v1.52-claims.json"),
  ).releaseEvidenceUpdates.map(({ before, after }) => ({
    before: comparisonText(before),
    after: comparisonText(after),
  }));
  const used = new Set();
  for (const id of ["release-verification-title", "security-audit-title"]) {
    const section = original.match(
      new RegExp(`<section[^>]*aria-labelledby="${id}"[\\s\\S]*?</section>`),
    )[0];
    let reviewed = comparisonText(
      section
        .replaceAll("v1.26.0", "v1.27.0")
        .replaceAll("October 2, 2026", "October 3, 2026")
        // Removed with the other filler eyebrows on October 8, 2026.
        .replace('<p class="section-kicker">independent review</p>', ""),
    );
    for (const update of updates) {
      if (!reviewed.includes(update.before)) continue;
      reviewed = reviewed.replaceAll(update.before, update.after);
      used.add(update);
    }
    assert.ok(
      comparisonText(evidence).includes(reviewed),
      `${id} loses reviewed evidence`,
    );
  }
  for (const update of updates)
    assert.ok(used.has(update), `obsolete reviewed change: ${update.before}`);
  const page = read("site/src/pages/trust.astro");
  const visible = page.replace(/<details\b[\s\S]*?<\/details>/g, "");
  assert.match(visible, /<TrustReleases \/>/);
  assert.match(visible, /id="security-audit-title"[\s\S]*independent external security audit[\s\S]*account locator/);
  const releases = read("site/src/components/TrustReleases.astro");
  assert.match(releases, /id="release-verification-title"[\s\S]*SHA-256[\s\S]*href=\{release.releaseUrl\}[\s\S]*file.sha256/);
  assert.doesNotMatch(evidence, /<details/);
  assert.match(
    read("site/src/pages/download.astro"),
    /<details class="dl-legacy"[^>]*>[\s\S]*?Blanc 1 doesn’t support general browser extensions or synced passkeys from providers like iCloud Keychain\.[\s\S]*?<\/details>/,
  );
});
test("home keeps product limits and links to detailed ownership, licensing and audit disclosures", () => {
  const home = read("site/src/pages/blanc-1/tour.astro").replace(/\s+/g, " ");
  for (const phrase of [
    "Chromium + Electron",
    "How they fit together",
    "chromiumMark",
    "electronMark",
    "Usage measurement, preselected",
    "Search suggestions, preselected",
    "Turn either off before saving, or later in Settings.",
    "only after you save",
    "optional Google Analytics mirror",
    "Built by Bananify, an independent software studio.",
    "MIT for Blanc’s own code",
    "Blanc Patron is optional support at US$30 a year or US$4 a month, plus tax, and unlocks nothing.",
    // 1Password fill on Windows and Linux announced October 16, 2026; the
    // Windows on Arm limit travels with it.
    "Off by default. Needs the 1Password app and account. Not on Windows on Arm.",
  ])
    assert.ok(home.includes(phrase), phrase);
  assert.match(home, /href="\/trust#engine"/);
  assert.match(home, /href="\/trust#release-verification-title"/);
  assert.match(home, /href="\/about"/);
  assert.match(home, /href="\/trust"/);
  assert.match(home, /href="\/support#open-source"/);
  const about = read("site/src/pages/about.astro");
  assert.ok(about.includes("AI assists implementation and security review"));
  assert.ok(about.includes("remains accountable for product decisions and release approval"));
  assert.ok(about.includes("No independent external security audit has been completed"));
});
test("all prior guide fragment names survive in the rendered consolidated topics", () => {
  const topics = JSON.parse(read("site/src/data/guide-topics.json"));
  for (const topic of topics) {
    const old = baseline(`site/src/pages/features/${topic.id}.astro`);
    const current =
      read(`site/src/components/guides/${topic.id}.astro`) +
      (topic.id === "security"
        ? read("site/src/components/ReleaseEvidence.astro")
        : "");
    for (const match of old.matchAll(/\bid="([^"]+)"/g))
      assert.ok(
        current.includes(`id="${match[1]}"`),
        `${topic.id} lost #${match[1]}`,
      );
  }
});
test("a reproducible missed-ad reporting path remains available", () => {
  const guide = read("site/src/components/guides/ad-blocking.astro");
  for (const phrase of [
    "template=ad_blocking.yml",
    "page URL, Blanc version, operating system, blocker settings",
    "reproduction and verification evidence",
    "support@blanc.day",
  ])
    assert.ok(guide.includes(phrase));
});
