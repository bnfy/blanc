#!/usr/bin/env python3
"""Build blanc.day's two Allo faces (Blanc 2.0 rebrand, Phase 5) with fontTools.

The design system (docs/design-system/DESIGN-SYSTEM.md, section 2) gives Allo
two voices, and this bakes each voice into its own file, so a page only has to
name the family. The pages set no font-feature-settings or
font-variation-settings for them, so nothing leaks into the app replicas inside
a page, which keep the released app's own faces:

1. site/public/fonts/allo/allo-text-latin.woff2 ("Allo Text"): body copy,
   labels and controls. Weight 400-700, optical size 9-32, roundness fixed at
   50. Contextual alternates and contextual ligatures are removed (the
   design's "clig 0, calt 0"), so a typed -> never turns into an arrow.
2. site/public/fonts/allo/allo-display-latin.woff2 ("Allo Display"): every
   heading. Black (900) at roundness 10, optical size 9-32, with the
   single-storey a (ss01) and round dots (ss05) built in, and the same
   alternates removed.

Both are Allo Variable 1.2.3 (SIL OFL 1.1; OFL.txt beside them), Latin only.

Run from the repository root:
  python3 site/scripts/build-site-fonts.py [--zip Allo-1.2.3.zip] [--check]

The output is byte-for-byte reproducible from the pinned source.
"""

import argparse
import hashlib
import sys
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

RELEASE = "Allo-1.2.3"
RELEASE_URL = f"https://github.com/joshpuckett/allo/releases/download/v1.2.3/{RELEASE}.zip"
SOURCE_SHA256 = "6a83a31e89f416bf843ec00ca03c54c85747409e2a4ec8c763313ae0feb75df2"
FONT_TIMESTAMP = 2_082_844_800  # 1970-01-01 in the OpenType epoch.

SITE = Path(__file__).resolve().parents[1]
FONT_DIR = SITE / "public/fonts/allo"

# Basic Latin, Latin-1 Supplement and Latin Extended-A, typographic
# punctuation, and the key symbols the site names.
CODE_POINTS = {
    *range(0x0020, 0x007F), *range(0x00A0, 0x0180),
    0x0131, 0x0152, 0x0153, 0x02C6, 0x02DA, 0x02DC,
    0x2009, 0x200A, 0x2011, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C,
    0x201D, 0x201E, 0x2022, 0x2026, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2190,
    0x2191, 0x2192, 0x2193, 0x2212, 0x2713,
    *(ord(symbol) for symbol in "⌘⌃⌥⇧↵⏎⌫⌦⇥⎋"),
}
OFF_FEATURES = {"calt", "clig"}
FACES = {
    "allo-text-latin.woff2": {"axes": {"wght": (400, 700), "ROND": 50}, "bake": ()},
    "allo-display-latin.woff2": {"axes": {"wght": 900, "ROND": 10}, "bake": ("ss01", "ss05")},
}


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


def bake_stylistic_sets(font, tags):
    """Point the cmap at each set's single-substitution alternates."""
    gsub = font["GSUB"].table
    lookups = {
        index
        for record in gsub.FeatureList.FeatureRecord if record.FeatureTag in tags
        for index in record.Feature.LookupListIndex
    }
    mapping = {}
    for index in sorted(lookups):
        lookup = gsub.LookupList.Lookup[index]
        for table in lookup.SubTable:
            if lookup.LookupType == 7:  # Extension
                table = table.ExtSubTable
            if not hasattr(table, "mapping"):
                raise SystemExit(f"Lookup {index} of {tags} is not a single substitution")
            mapping.update(table.mapping)
    changed = 0
    for cmap in font["cmap"].tables:
        for code, glyph in list(cmap.cmap.items()):
            if glyph in mapping:
                cmap.cmap[code] = mapping[glyph]
                changed += 1
    if not changed:
        raise SystemExit(f"Baking {tags} changed nothing")


def build_face(source, axes, bake):
    with TTFont(BytesIO(source), recalcTimestamp=False) as font:
        font = instancer.instantiateVariableFont(font, axes)
        if bake:
            bake_stylistic_sets(font, bake)
        features = sorted({r.FeatureTag for r in font["GSUB"].table.FeatureList.FeatureRecord}
                          | {r.FeatureTag for r in font["GPOS"].table.FeatureList.FeatureRecord})
        options = subset.Options()
        options.layout_features = [tag for tag in features if tag not in OFF_FEATURES and tag not in bake]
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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--zip", type=Path, help="a local copy of the pinned Allo 1.2.3 release")
    parser.add_argument("--check", action="store_true", help="fail if the committed files differ")
    args = parser.parse_args()
    source, licence = read_release(args.zip)
    outputs = {name: build_face(source, **face) for name, face in FACES.items()}
    outputs["OFL.txt"] = licence
    stale = []
    for name, data in outputs.items():
        target = FONT_DIR / name
        current = target.read_bytes() if target.exists() else None
        if current == data:
            continue
        if args.check:
            stale.append(name)
        else:
            target.write_bytes(data)
            print(f"Wrote site/public/fonts/allo/{name} ({len(data):,} bytes)")
    if stale:
        sys.exit(f"Stale: {', '.join(stale)}. Run python3 site/scripts/build-site-fonts.py.")
    if args.check:
        print("site/public/fonts/allo matches the pinned Allo 1.2.3.")


if __name__ == "__main__":
    main()
