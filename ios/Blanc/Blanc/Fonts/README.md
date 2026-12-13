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

The native Liquid Glass clock uses `ClockInstrument.ttf`, `ClockInter.ttf`,
and `ClockFlex.ttf`, lossless SFNT repackagings of the desktop's respective
Instrument Sans, Inter and Roboto Flex WOFF2 variable fonts. Generated with
fontTools `TTFont(source); font.flavor = None; font.save(destination)`; axes,
outlines and embedded notices are unchanged. Core Text reads these directly
and supplies glyph outlines to SwiftUI's native `glassEffect(_:in:)`.
Inter and Roboto Flex's OFL notices are included alongside Instrument Sans's.

`ClockAllo.ttf` draws the 2.0 Start Page's Allo clock natively. It is a
Modified Version of the fork Start Page's
`chromium/blanc/android/pages/start/allo-variable-latin.woff2` (Allo Variable
1.2.3, SHA-256 `597e13db…6c7e3`), subset to the characters the native clock
accepts (`0`–`9`, `:`, `.` and space) with its optical size, weight and
roundness axes kept variable. Generated with fontTools 4.62.1
`subset.Subsetter` (text `0123456789:. `, layout features `calt`, `clig`,
`tnum`, `pnum` and `kern`, all name IDs, `flavor = None`). Allo declares no
Reserved Font Name; its licence is `allo-OFL.txt`. `NativeClockOverlay` draws
it as the page sets Allo: roundness 50, optical size following the type size,
contextual alternates and ligatures off.
