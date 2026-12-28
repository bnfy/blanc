#!/bin/bash
# Blanc 2.0 art for the Windows beta's online installer and updater.
# Run with Node, ImageMagick and librsvg (rsvg-convert):
#   bash chromium/tools/windows-updater-art.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
MARK=chromium/blanc/island/icons/blanc-2.svg
WORDMARK=chromium/blanc/island/pages/blanc-2-wordmark-light.svg
ART=chromium/blanc/branding/win-beta/updater
SERVED=cloudflare/update-worker/assets
node chromium/tools/install-art.mjs --check
mkdir -p "$ART" "$SERVED"

# bmp OUT ARGS…: render ARGS as a 24-bit BMP3 to OUT.
bmp() { local out="$1"; shift; magick "$@" -alpha off -type TrueColor "BMP3:$out"; }

for theme in light dark; do
  palette=$(node -e '
    const {canvas, secondary} = require("./tokens/tokens.json").visualThemes.champagne[process.argv[1]];
    console.log(canvas, secondary);
  ' "$theme")
  read -r canvas secondary <<< "$palette"
  if [ "$theme" = light ]; then
    suffix=''
    # splash_wnd.cc consumes a single bitmap. Keep the full lockup on
    # Champagne even against a dark desktop.
    rsvg-convert -w 832 "$WORDMARK" |
      bmp "$ART/splash.bmp" png:- -resize 104x -gravity center -background "$canvas" -extent 120x120 -alpha remove
  else
    suffix=_dark
  fi

  # Preserve the opaque controls' entire upper area and center strip.
  # The lower corners echo the two tracks on the Mac installer.
  rsvg-convert <<SVG | bmp "$ART/background_$theme.bmp" png:-
<svg xmlns="http://www.w3.org/2000/svg" width="496" height="282">
  <rect width="496" height="282" fill="$canvas"/>
  <path fill="#ffc159" d="M0 207Q41 267 163 282H0ZM496 184Q460 261 333 282H496Z"/>
  <path fill="#f04a0a" d="M0 222Q36 270 128 282H81Q37 274 0 236ZM496 208Q463 266 370 282H422Q469 268 496 225Z"/>
</svg>
SVG

  rsvg-convert <<SVG | bmp "$ART/error$suffix.bmp" png:-
<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60">
  <rect width="100" height="60" fill="$canvas"/>
  <path d="M43 13Q50 1 57 13L77 46Q81 54 70 54H30Q19 54 23 46Z" fill="none" stroke="$secondary" stroke-width="3.5"/>
  <path fill="$secondary" d="M47 22Q50 18 53 22L52 36Q50 39 48 36Z"/>
  <circle cx="50" cy="44" r="3" fill="$secondary"/>
  <path fill="#f04a0a" d="M66 17Q71 2 75 6T66 17M70 21Q84 10 85 16T70 21M73 26Q89 23 86 29T73 26"/>
</svg>
SVG
  rsvg-convert -w 336 "$MARK" |
    bmp "$SERVED/logo_$theme.bmp" png:- -resize 42x42 -gravity center -background "$canvas" -extent 48x48 -alpha remove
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
