#!/usr/bin/env python3
"""Build the Blancmail web brand files for /mail with fontTools 4.62.1 and Pillow.

1. site/public/fonts/allo/allo-variable-latin.woff2 and OFL.txt: Allo
   Variable 1.2.3 (SIL OFL 1.1), Latin only, its weight axis cut to 400-900
   and its roundness axis to 10-50, the two settings the page uses (headings
   at ROND 10, text at ROND 50, as in the Mail apps).
2. site/public/mail/wordmark/blancmail-wordmark-{light,dark}.svg: the approved
   Blancmail wordmark (Blancmail repository, docs/brand/wordmark, December 26,
   2026) with its embedded Ping PNG resized at 192 px, enough for a 700 px
   wide wordmark on a 2x screen, so each file is a few kilobytes rather than
   a third of a megabyte. The lettering paths are copied unchanged.

Run from the repository root:
  python3 site/scripts/build-mail-brand.py --mail-repo "../Blanc Mail" [--zip Allo-1.2.3.zip]

The output is byte-for-byte reproducible from the pinned sources.
"""

import argparse
import base64
import hashlib
import re
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image

RELEASE = "Allo-1.2.3"
RELEASE_URL = f"https://github.com/joshpuckett/allo/releases/download/v1.2.3/{RELEASE}.zip"
SOURCE_SHA256 = "6a83a31e89f416bf843ec00ca03c54c85747409e2a4ec8c763313ae0feb75df2"
FONT_TIMESTAMP = 2_082_844_800  # 1970-01-01 in the OpenType epoch.

# Wordmark sources as approved on December 26, 2026.
WORDMARKS = {
    "light": "30a7b798e4ee65d7894b1c57ac383450a75ad339b926c520f93a8334362c25b2",
    "dark": "2fdccbe1b68679c1187b6f90dff5125a0b42725555978fc63f46b8d1e22cee1a",
}
PING_PX = 192
# The Mail bar pairs Ping with the original lettering. The lettering group’s
# bounds (getBBox x 0, y -0.5, 635.5 by 102.5) moved by its translate(7.15 94).
LETTERING_BOX = "7.15 93.5 635.5 102.5"

SITE = Path(__file__).resolve().parents[1]
FONT_DIR = SITE / "public/fonts/allo"
BRAND_DIR = SITE / "public/mail/wordmark"

# Basic Latin, Latin-1 Supplement and Latin Extended-A, the typographic
# punctuation the page uses (curly quotes, dashes, ellipsis, ›, •, €, ™) and
# the Mac shortcut symbols the page names.
CODE_POINTS = {
    *range(0x0020, 0x007F), *range(0x00A0, 0x0180),
    0x0131, 0x0152, 0x0153, 0x02C6, 0x02DA, 0x02DC,
    0x2009, 0x200A, 0x2011, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C,
    0x201D, 0x201E, 0x2022, 0x2026, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2190,
    0x2191, 0x2192, 0x2193, 0x2212,
    *(ord(symbol) for symbol in "⌘⌃⌥⇧"),
}
AXES = {"wght": (400, 900), "ROND": (10, 50)}


def read_release(local_zip):
    if local_zip is None:
        with urlopen(RELEASE_URL, timeout=60) as response:
            local_zip = BytesIO(response.read())
    with ZipFile(local_zip) as release:
        source = release.read(f"{RELEASE}/fonts/variable/AlloVariable.ttf")
        digest = hashlib.sha256(source).hexdigest()
        if digest != SOURCE_SHA256:
            raise SystemExit(f"AlloVariable.ttf SHA-256 mismatch: expected {SOURCE_SHA256}, got {digest}")
        return source, release.read(f"{RELEASE}/OFL.txt")


def build_font(source):
    with TTFont(BytesIO(source), recalcTimestamp=False) as font:
        font = instancer.instantiateVariableFont(font, AXES)
        options = subset.Options()
        options.layout_features = ["*"]
        options.name_IDs = ["*"]
        options.name_languages = ["*"]
        options.flavor = "woff2"
        subsetter = subset.Subsetter(options=options)
        present = font.getBestCmap().keys()
        subsetter.populate(unicodes=CODE_POINTS & present)
        subsetter.subset(font)
        font["head"].created = FONT_TIMESTAMP
        font["head"].modified = FONT_TIMESTAMP
        font.flavor = "woff2"
        output = BytesIO()
        font.save(output, reorderTables=True)
        return output.getvalue()


def build_wordmark(svg):
    match = re.search(r'href="data:image/png;base64,([^"]+)"', svg)
    if not match:
        raise SystemExit("wordmark has no embedded PNG")
    image = Image.open(BytesIO(base64.b64decode(match.group(1)))).convert("RGBA")
    image = image.resize((PING_PX, PING_PX), Image.LANCZOS)
    png = BytesIO()
    image.save(png, format="PNG", optimize=True)
    encoded = base64.b64encode(png.getvalue()).decode("ascii")
    compact = svg[: match.start(1)] + encoded + svg[match.end(1):]
    # The minimized Browser promotion uses just the painted envelope via #ping.
    return compact.replace('<image ', '<view id="ping" viewBox="266.9875 -21.24 115.825 81.94"/><image ')


def build_lettering(svg):
    """The light wordmark without Ping, cropped to the lettering."""
    svg, images = re.subn(r'<image [^>]*/>', '', svg)
    svg, boxes = re.subn(r'viewBox="[^"]+" width="[^"]+" height="[^"]+"',
                         'viewBox="{}" width="{}" height="{}"'.format(LETTERING_BOX, *LETTERING_BOX.split()[2:]), svg)
    svg, descs = re.subn(r'<desc id="description">[^<]*</desc>',
                         '<desc id="description">Custom upright Blancmail lettering.</desc>', svg)
    if (images, boxes, descs) != (1, 1, 1):
        raise SystemExit("light wordmark changed shape; update build_lettering")
    return svg


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--mail-repo", type=Path, required=True, help="a checkout of bnfy/blanc-mail")
    parser.add_argument("--zip", type=Path, help="local Allo 1.2.3 release archive")
    args = parser.parse_args()

    source, license_text = read_release(args.zip)
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    font = build_font(source)
    (FONT_DIR / "allo-variable-latin.woff2").write_bytes(font)
    (FONT_DIR / "OFL.txt").write_bytes(license_text)
    print(f"allo-variable-latin.woff2: {len(font):,} bytes, SHA-256 {hashlib.sha256(font).hexdigest()}")

    BRAND_DIR.mkdir(parents=True, exist_ok=True)
    for tone in ("light", "dark"):
        path = args.mail_repo / f"docs/brand/wordmark/blancmail-wordmark-{tone}.svg"
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        if WORDMARKS[tone] and digest != WORDMARKS[tone]:
            raise SystemExit(f"{path.name} SHA-256 mismatch: expected {WORDMARKS[tone]}, got {digest}")
        out = build_wordmark(data.decode("utf-8")).encode("utf-8")
        (BRAND_DIR / path.name).write_bytes(out)
        print(f"{path.name}: source {digest}, web {len(out):,} bytes, SHA-256 {hashlib.sha256(out).hexdigest()}")
        if tone == "light":
            lettering = build_lettering(data.decode("utf-8")).encode("utf-8")
            (BRAND_DIR / "blancmail-lettering-light.svg").write_bytes(lettering)
            print(f"blancmail-lettering-light.svg: {len(lettering):,} bytes, SHA-256 {hashlib.sha256(lettering).hexdigest()}")


if __name__ == "__main__":
    main()
