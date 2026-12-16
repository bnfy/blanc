#!/bin/bash
# Blanc 2.0 art for the Windows beta's online installer and updater.
# Run with Node, ImageMagick and librsvg (rsvg-convert):
#   bash chromium/tools/windows-updater-art.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
MARK=assets/sunrise-mark-4096.png
WORDMARK=docs/design-system/wordmark/blanc-wordmark-stacked-light.svg
ART=chromium/blanc/branding/win-beta/updater
SERVED=cloudflare/update-worker/assets
node chromium/tools/wordmarks.mjs
mkdir -p "$ART" "$SERVED"

# bmp OUT ARGS…: render ARGS as a 24-bit BMP3 to OUT.
bmp() { local out="$1"; shift; magick "$@" -alpha off -type TrueColor "BMP3:$out"; }

for theme in light dark; do
  palette=$(node -e '
    const champagne = require("./tokens/tokens.json").visualThemes.champagne;
    const {canvas, secondary} = champagne[process.argv[1]];
    console.log(canvas, secondary, champagne.dark.accent);
  ' "$theme")
  read -r canvas secondary gold <<< "$palette"
  if [ "$theme" = light ]; then
    opacity=0.55
    suffix=''
    # splash_wnd.cc uses one logo for both themes. Render the complete S2
    # master at 8x before reducing it to keep the rays and lettering crisp.
    rsvg-convert -w 832 "$WORDMARK" |
      bmp "$ART/splash.bmp" png:- -resize 104x -gravity center -background "$canvas" -extent 120x120 -alpha remove
  else
    opacity=0.12
    suffix=_dark
  fi

  # Mirror a soft gold wash in the lower corners. The central 136px stay
  # flat all the way down for progress_wnd.cc's opaque bitmap controls.
  bmp "$ART/background_$theme.bmp" -size 248x282 -define gradient:center=0,281 \
    -define gradient:radii=180,104 "radial-gradient:$gold-none" \
    -channel A -evaluate Pow 1.5 -evaluate multiply "$opacity" +channel \
    -background "$canvas" -alpha remove \( +clone -flop \) +append

  # Use a single-tone Sunrise for errors and the original gold for the
  # downloaded logo. Both tiles include the same canvas as the window.
  bmp "$ART/error$suffix.bmp" -size 100x60 "xc:$canvas" \
    \( "$MARK" -resize 50x50 -fill "$secondary" -colorize 100 \) -gravity center -composite
  bmp "$SERVED/logo_$theme.bmp" -size 48x48 "xc:$canvas" \
    \( "$MARK" -resize 48x48 \) -gravity center -composite
done

node --input-type=module - "$MARK" "$WORDMARK" "$ART" "$SERVED" <<'JS'
import fs from 'node:fs';
import crypto from 'node:crypto';
import {relative} from 'node:path/posix';
const [mark, wordmark, art, served] = process.argv.slice(2);
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const files = {};
function pin(dir, names) {
  for (const name of names) {
    const path = `${dir}/${name}`;
    files[relative('chromium', path)] = sha(path);
  }
}
pin(art, ['background_light.bmp', 'background_dark.bmp', 'error.bmp', 'error_dark.bmp', 'splash.bmp']);
pin(served, ['logo_light.bmp', 'logo_dark.bmp']);
fs.writeFileSync(`${art}/art.lock.json`,
  JSON.stringify({source: sha(mark), wordmark: sha(wordmark), files}, null, 2) + '\n');
JS
echo "Wrote the updater art and art.lock.json."
