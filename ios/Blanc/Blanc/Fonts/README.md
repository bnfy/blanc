# Native chrome fonts

The interface text is Allo (`AlloVariable.ttf`, below): `BrowserStyle.font`,
`display` and `numeric` set its `wght`, `ROND` and `opsz` axes (optical size
follows the point size, 9 to 32) through `AlloFont`, with ligatures off, and scale
with Dynamic Type. `BrowserStyle` registers the font from the bundle on first use.
Instrument Sans, which drew this text before Blanc 2.0, was removed.

The native Liquid Glass clock uses `AlloVariable.ttf` and `ClockFlex.ttf`.
`AlloVariable.ttf` (Allo 1.2.3, SIL OFL 1.1; licence in `allo-OFL.txt`) is the
same Latin subset as the fork's `allo-variable-latin.woff2`, written as TrueType
by `scripts/build-allo-fonts.py` (its `--check` compares the bytes). Its
PostScript name, `AlloVariable-Regular`, is `BrowserStyle.alloPostScriptName`.
`ClockFlex.ttf` is a lossless SFNT repackaging of the desktop's Roboto Flex
WOFF2 variable font (fontTools `TTFont(source); font.flavor = None;
font.save(destination)`); axes, outlines and embedded notices are unchanged.
Core Text reads these directly and supplies glyph outlines to SwiftUI's native
`glassEffect(_:in:)`. Roboto Flex's OFL notice is `roboto-flex-OFL.txt`.
The clock's other faces (Instrument Sans, Inter) were retired with the fork's
Start Page.
