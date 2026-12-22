#!/usr/bin/env bash
# Both desktop workflows use the same diff and path rules. With no arguments
# read NUL-delimited paths from stdin, including both sides of renames.
set -euo pipefail

if [[ ${1:-} == --event ]]; then
  case "$GITHUB_EVENT_NAME" in
    pull_request)
      if [[ -n ${AFTER:-} && $(git rev-parse HEAD) == "$AFTER" ]]; then
        # Buildkite checks out the PR's own head. Compare it with where the PR
        # left its base; that head can itself be a merge of main.
        git fetch -q --no-tags --filter=blob:none --depth=1000 origin "$BASE" "$AFTER"
        base=$(git merge-base "$BASE" "$AFTER")
      else
        # Compare GitHub's synthetic merge with its base, not just the latest commit.
        git rev-parse --verify HEAD^2 >/dev/null
        base=HEAD^1
      fi
      ;;
    push)
      # A push can contain several commits. Depth two usually has the old tip.
      base=${BEFORE:-}
      if [[ ! $base =~ ^[0-9a-f]{40}$ || $base == 0000000000000000000000000000000000000000 ]]; then
        printf 'website=false\nwebsite_only=false\napp=true\n'
        exit 0
      fi
      if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
        git fetch --no-tags --depth=1 origin "$base"
      fi
      ;;
    *)
      printf 'website=false\nwebsite_only=false\napp=true\n'
      exit 0
      ;;
  esac
  # Publish no skip decision if the diff or classifier failed.
  result=$(git diff --name-only -z --no-renames "$base" HEAD | bash "$0")
  printf '%s\n' "$result"
  exit 0
fi

website=false
app=false
changed=false
checkout_test=false
homepage=false
while IFS= read -r -d '' path; do
  changed=true
  case "$path" in
    site/src/pages/index.astro)
      homepage=true
      website=true
      ;;
    site/*|test/site/*|functions/measurement-region.js)
      website=true
      ;;
    # site-mute, site-zoom and site-security are desktop features. Keep
    # site-* explicit and use website-* for new marketing-site unit tests.
    test/unit/website-*.test.js|test/unit/public-truth.test.js|test/unit/og-cards.test.js|\
    test/unit/mail-keep-site.test.js|test/unit/mail-survey-site.test.js|test/unit/whats-new-site-data.test.js)
      website=true
      ;;
    test/unit/site-*.test.js)
      name=${path#test/unit/site-}
      case "${name%.test.js}" in
        attribution-consent|bang-chips|bangs-data|bangs-logic|beta-rows|blanc-beta|\
        blanc-beta-linux|blanc-beta-windows|changelog|compare-data|cream|deploy|domain|\
        download-page|eyebrows|font-fallback|island-visual|mail-brand|mail-compare-data|\
        mail-screens|mail-teasers|measurement-region|native-island|navigation|roadmap|\
        slash-commands|support-page) website=true ;;
        *) app=true ;;
      esac
      ;;
    test/unit/patron-checkout-cta.test.js)
      # Covers both Settings and the homepage link. Only exempt it with the homepage.
      checkout_test=true
      ;;
    # Shared Site build inputs also need desktop coverage.
    package.json|package-lock.json|scripts/generate-site-changelog.mjs|scripts/ci-apt-mirror.sh|\
    assets/wordmark/*|assets/sunrise-mark.svg|.github/workflows/site.yml|\
    .github/workflows/unit-tests.yml|scripts/ci-website-paths.sh)
      website=true
      app=true
      ;;
    # Website claims, download redirects and the redirect audit record.
    docs/*|cloudflare/ping-worker/*|security/audit-surface-inventory.json) ;;
    # Packaged notices and nested Markdown must precede the root README rule.
    THIRD-PARTY-NOTICES.md|ASSET-LICENSE.md|*/*) app=true ;;
    *.md) ;;
    *) app=true ;;
  esac
done

if [[ $checkout_test == true && $homepage == false ]]; then
  app=true
fi
website_only=false
if [[ $website == true && $app == false ]]; then
  website_only=true
elif [[ $changed == false || ${GITHUB_EVENT_NAME:-} == push ]]; then
  # Preserve full checks on main for changes outside the website.
  app=true
fi
printf 'website=%s\nwebsite_only=%s\napp=%s\n' "$website" "$website_only" "$app"
