#!/usr/bin/env python3
"""Rebuild the fork and design workbench fonts from Allo 1.2.3 (SIL OFL 1.1).

    python3 -m pip install fonttools==4.62.1 brotli==1.2.0
    python3 scripts/build-allo-fonts.py --check [--zip Allo-1.2.3.zip]

Omit --check to write the four files. The build does not read the committed fonts.
"""

import argparse
import hashlib
import ssl
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
RELEASE = "Allo-1.2.3"
RELEASE_URL = f"https://github.com/joshpuckett/allo/releases/download/v1.2.3/{RELEASE}.zip"
SOURCE_SHA256 = "6a83a31e89f416bf843ec00ca03c54c85747409e2a4ec8c763313ae0feb75df2"
FONT_TIMESTAMP = 2_082_844_800  # 1970-01-01 in the OpenType epoch.

# One full-axis subset for the workbench and both Start Pages.
COMMON = {
    *range(0x0020, 0x007F), *range(0x00C0, 0x0180),
    *map(ord, "–—‘’‚“”„•…‹›€™←↑→↓⌘⌃⌥⇧"),
}
WORKBENCH = COMMON | {0x00A0, *map(ord, "¡¢£¥§¨©ª«®¯°´¶·¸º»¿↵⏎⌫⌦⇥⎋")}


def read_release(local_zip):
    if local_zip is None:
        # Some macOS Python installations ship without a default CA bundle.
        context = ssl.create_default_context()
        paths = ssl.get_default_verify_paths()
        if not paths.cafile and not paths.capath and Path("/etc/ssl/cert.pem").is_file():
            context.load_verify_locations("/etc/ssl/cert.pem")
        with urlopen(RELEASE_URL, timeout=60, context=context) as response:
            local_zip = BytesIO(response.read())
    with ZipFile(local_zip) as release:
        source = release.read(f"{RELEASE}/fonts/variable/AlloVariable.ttf")
    digest = hashlib.sha256(source).hexdigest()
    if digest != SOURCE_SHA256:
        raise SystemExit(f"AlloVariable.ttf SHA-256 mismatch: expected {SOURCE_SHA256}, got {digest}")
    return source


def build_font(source, output, flavor="woff2"):
    options = subset.Options()
    options.layout_features = ["*"]
    with TTFont(BytesIO(source), recalcTimestamp=False) as font:
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(unicodes=WORKBENCH & font.getBestCmap().keys())
        subsetter.subset(font)
        font["head"].created = font["head"].modified = FONT_TIMESTAMP
        font.flavor = flavor
        font.save(output, reorderTables=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--zip", type=Path, help="local Allo 1.2.3 release archive")
    parser.add_argument("--check", action="store_true", help="compare bytes without writing to the checkout")
    args = parser.parse_args()
    source = read_release(args.zip)
    with TemporaryDirectory() as folder:
        workbench = Path(folder) / "Allo-Variable.woff2"
        build_font(source, workbench)
        stale = []
        data = workbench.read_bytes()
        for target in (
            ROOT / "chromium/blanc/island/pages/allo-variable-latin.woff2",
            ROOT / "chromium/blanc/android/pages/start/allo-variable-latin.woff2",
            ROOT / "docs/design-system/assets/Allo-Variable.woff2",
        ):
            if args.check:
                if not target.is_file() or target.read_bytes() != data:
                    stale.append(str(target.relative_to(ROOT)))
            else:
                target.write_bytes(data)
            print(f"{target.relative_to(ROOT)}  rebuilt SHA-256 {hashlib.sha256(data).hexdigest()}")
        # The iPhone registers the same subset as a TrueType file with Core Text.
        ttf = Path(folder) / "AlloVariable.ttf"
        build_font(source, ttf, flavor=None)
        data = ttf.read_bytes()
        target = ROOT / "ios/Blanc/Blanc/Fonts/AlloVariable.ttf"
        if args.check:
            if not target.is_file() or target.read_bytes() != data:
                stale.append(str(target.relative_to(ROOT)))
        else:
            target.write_bytes(data)
        print(f"{target.relative_to(ROOT)}  rebuilt SHA-256 {hashlib.sha256(data).hexdigest()}")
        if stale:
            raise SystemExit("Missing or different Allo fonts: " + ", ".join(stale))


if __name__ == "__main__":
    main()
