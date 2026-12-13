# Native chrome fonts

These are static instances of the repository's bundled
`src/renderer/pages/instrument-sans-latin-wdth-normal.woff2` (SIL OFL 1.1).
They use width 98 and weights 400/600, matching the desktop UI's width and
regular/semibold treatments. The native family is named `Blanc Instrument Sans`
to distinguish these instances from the upstream variable font.

Generated with fontTools `TTFont` and `instantiateVariableFont` using
`{"wght": 400, "wdth": 98}` / `{"wght": 600, "wdth": 98}`, with WOFF2 flavor
removed and name IDs 1, 2, 4 and 6 set for the static family and style.
`BrowserStyle` registers the fonts from the application bundle on first use.
The original copyright and license notices remain embedded in each font;
`OFL.txt` is copied from the upstream license bundled with the desktop app.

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
Start Page; `InstrumentSans-*.ttf` still draws the native chrome.
