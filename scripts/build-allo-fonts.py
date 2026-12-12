#!/usr/bin/env python3
"""Rebuild the fork and design workbench fonts from Allo 1.2.3 (SIL OFL 1.1).

    python3 -m pip install fonttools==4.62.1 brotli==1.2.0
    python3 scripts/build-allo-fonts.py --check [--zip Allo-1.2.3.zip]

Omit --check to write the three files. Neither build reads the committed fonts.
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
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[1]
RELEASE = "Allo-1.2.3"
RELEASE_URL = f"https://github.com/joshpuckett/allo/releases/download/v1.2.3/{RELEASE}.zip"
SOURCE_SHA256 = "6a83a31e89f416bf843ec00ca03c54c85747409e2a4ec8c763313ae0feb75df2"
FONT_TIMESTAMP = 2_082_844_800  # 1970-01-01 in the OpenType epoch.

# Both subsets contain Basic Latin, Latin letters through Extended-A,
# typographic punctuation, currency, arrows and keyboard shortcuts.
COMMON = {
    *range(0x0020, 0x007F), *range(0x00C0, 0x0180),
    *map(ord, "–—‘’‚“”„•…‹›€™←↑→↓⌘⌃⌥⇧"),
}
# The two Start Pages carry the same subset as site/scripts/build-mail-brand.py.
START = COMMON | {*range(0x00A0, 0x00C0), 0x2009, 0x200A, 0x2011, 0x2212}
# The workbench keeps all three axes and more shortcut symbols, but fewer
# Latin-1 symbols. These sets describe its cmap independently of the output.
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


def build_font(source, output, *, workbench):
    options = subset.Options()
    options.layout_features = ["*"]
    with TTFont(BytesIO(source), recalcTimestamp=False) as font:
        if not workbench:
            instancer.instantiateVariableFont(font, {"wght": (400, 900), "ROND": (10, 50)}, inplace=True)
            options.name_IDs = ["*"]
            options.name_languages = ["*"]
        subsetter = subset.Subsetter(options=options)
        code_points = WORKBENCH if workbench else START
        subsetter.populate(unicodes=code_points & font.getBestCmap().keys())
        subsetter.subset(font)
        font["head"].created = font["head"].modified = FONT_TIMESTAMP
        font.flavor = "woff2"
        font.save(output, reorderTables=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--zip", type=Path, help="local Allo 1.2.3 release archive")
    parser.add_argument("--check", action="store_true", help="compare bytes without writing to the checkout")
    args = parser.parse_args()
    source = read_release(args.zip)
    with TemporaryDirectory() as folder:
        start = Path(folder) / "allo-variable-latin.woff2"
        workbench = Path(folder) / "Allo-Variable.woff2"
        build_font(source, start, workbench=False)
        build_font(source, workbench, workbench=True)
        stale = []
        for directory, built in (
            ("chromium/blanc/island/pages", start),
            ("chromium/blanc/android/pages/start", start),
            ("docs/design-system/assets", workbench),
        ):
            target = ROOT / directory / built.name
            data = built.read_bytes()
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
