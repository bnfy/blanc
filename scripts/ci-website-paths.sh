#!/usr/bin/env bash
# Both desktop workflows use the same diff and path rules. With no arguments
# read NUL-delimited paths from stdin, including both sides of renames.
set -euo pipefail

if [[ ${1:-} == --event ]]; then
  case "$GITHUB_EVENT_NAME" in
    pull_request)
      # Compare the synthetic merge with its base, not just the latest commit.
      git rev-parse --verify HEAD^2 >/dev/null
      base=HEAD^1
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
  result=$(git diff --name-only -z --no-renames "$base" HEAD | bash "$0" --base "$base")
  printf '%s\n' "$result"
  exit 0
fi

# Share the website test list with the classifier. site-mute, site-security
# and site-zoom are app features. Unknown site-* files still run both matrices
# when a change also touches the site.
is_website_unit() {
  case "$1" in
    test/unit/ci-website-only-gate.test.js|test/unit/website-*.test.js|test/unit/public-truth.test.js|test/unit/og-cards.test.js|\
    test/unit/mail-keep-site.test.js|test/unit/mail-survey-site.test.js|test/unit/whats-new-site-data.test.js|\
    test/unit/whats-new-platforms.test.js|test/unit/changelog-entries.test.js|test/unit/media-page.test.js|\
    test/unit/mail-commerce.test.js|test/unit/ios-testflight-site.test.js) return 0 ;;
    test/unit/site-*.test.js)
      local name=${1#test/unit/site-}
      case "${name%.test.js}" in
        attribution-consent|bang-chips|bangs-data|bangs-logic|beta-rows|blanc-beta|blanc-player|\
        blanc-beta-linux|blanc-beta-windows|changelog|compare-data|cream|deploy|domain|\
        download-page|eyebrows|font-fallback|island-visual|mail-brand|mail-compare-data|\
        mail-screens|mail-teasers|measurement-region|native-island|navigation|roadmap|\
        slash-commands|support-page) return 0 ;;
      esac
      ;;
  esac
  return 1
}

if [[ ${1:-} == --test-site ]]; then
  # A beta website change can include download redirects and the audit record.
  files=()
  for file in test/unit/*.test.js; do
    if is_website_unit "$file"; then files+=("$file"); fi
  done
  (( ${#files[@]} > 0 )) || { echo 'No website tests found' >&2; exit 1; }
  exec node --test "${files[@]}" test/unit/ping-worker*.test.js test/unit/newsletter-worker.test.js
fi

# Shared workflows normally require app coverage. Compare both revisions
# without the website checkout settings and website-only read permissions.
# Missing history, renames, job or gate changes still select full coverage.
website_setup_only() {
  local file=$1 base=$2 before after
  [[ -n "$base" ]] || return 1
  before=$(git show "$base:$file" | without_site_setup) || return 1
  after=$(git show "HEAD:$file" | without_site_setup) || return 1
  [[ -n "$before" && "$before" == "$after" ]]
}

without_site_setup() {
  sed -e '/^  changes:$/,/^      - id: /{
    /^          sparse-checkout-cone-mode: false$/d
    /^          sparse-checkout: |$/d
    /^            \/scripts\/ci-website-paths\.sh$/d
    /^            \/scripts\/ci-fork-only-push\.sh$/d
  }' -e '/^  site:$/,/^    needs: changes$/{
    /^    permissions:$/d
    /^      contents: read$/d
    /^      actions: read$/d
  }'
}

website=false
app=false
changed=false
checkout_test=false
homepage=false
while IFS= read -r -d '' path; do
  changed=true
  if is_website_unit "$path"; then
    website=true
    continue
  fi
  case "$path" in
    site/src/pages/index.astro)
      homepage=true
      website=true
      ;;
    # The signup endpoint and result pages are covered by --test-site.
    cloudflare/newsletter-worker/README.md|\
    cloudflare/newsletter-worker/src/index.js|cloudflare/newsletter-worker/src/newsletter-page.js|\
    cloudflare/newsletter-worker/src/ambassador-page.js|test/unit/newsletter-worker.test.js|\
    site/*|test/site/*|functions/measurement-region.js|.github/workflows/site.yml|scripts/ci-website-paths.sh)
      website=true
      ;;
    test/unit/patron-checkout-cta.test.js)
      # Covers both Settings and the homepage link. Only exempt it with the homepage.
      checkout_test=true
      ;;
    .github/workflows/unit-tests.yml|.github/workflows/parity-guards.yml)
      website=true
      if [[ ${1:-} != --base ]] || ! website_setup_only "$path" "${2:-}"; then
        app=true
      fi
      ;;
    # Shared Site build inputs also need desktop coverage.
    package.json|package-lock.json|scripts/generate-site-changelog.mjs|scripts/ci-apt-mirror.sh|\
    assets/wordmark/*|assets/sunrise-mark.svg)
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
