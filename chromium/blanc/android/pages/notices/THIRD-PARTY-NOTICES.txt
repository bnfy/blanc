# Third-party notices

Blanc's software and its associated documentation are released under the MIT
License (see [LICENSE](LICENSE)). The components below are redistributed with
Blanc under their own terms, which the MIT grant does not supersede.

The notices that ship inside packaged Blanc builds are in
[compliance/THIRD_PARTY_NOTICES.txt](compliance/THIRD_PARTY_NOTICES.txt); this file is the
repository-level version of the same record.

## Reader Mode — Mozilla Readability, DOMPurify, and Source Serif 4

Mozilla Readability 0.6.0 is redistributed under Apache-2.0. DOMPurify 3.4.17
is dual-licensed under MPL-2.0 or Apache-2.0; Blanc uses the Apache-2.0 option.
The desktop runtime license records are generated in the packaged compliance
notices. Full upstream texts also ship in `src/renderer/pages/reader-*-LICENSE.txt`
and `reader-dompurify-MPL.txt`, including in the native iOS bundle.

Blanc's executable copy of Readability applies two documented changes through
`src/main/reader-readability-adaptation.js`: fully anchored article-type matching
and an HTTP(S)/fragment link allowlist. The pinned upstream npm files are unchanged;
desktop and iOS share the adapted code and retain the upstream copyright notices.

Source Serif 4 Regular is copyright Adobe and its contributors, distributed
under SIL OFL 1.1; its full text is `src/renderer/pages/source-serif-4-OFL.txt`.
Reader executable inputs and the font bytes are recorded in `reader-pinned.json`.
These third-party grants do not change Blanc's reserved identity assets.

## EasyList and EasyPrivacy filter lists — CC BY-SA 3.0 or later

Copyright (c) The EasyList authors — <https://easylist.to/>

The EasyList and EasyPrivacy filter lists are dual-licensed by their authors
under the GNU General Public License version 3 (or, at your option, any later
version) **and** the Creative Commons Attribution-ShareAlike 3.0 Unported
licence (or, at your option, any later version). The upstream statement is at
<https://easylist.to/pages/licence.html>.

**Blanc exercises the Creative Commons option** and redistributes these lists,
the checked-in data under `adblock/generated/`, and the compiled blocking-engine
data derived from them under
[CC BY-SA 3.0 or later](https://creativecommons.org/licenses/by-sa/3.0/legalcode.en).

Pinned sources, redistributed verbatim:

| List | Upstream | Pinned | SHA-256 | Path |
|------|----------|--------|---------|------|
| EasyList | <https://easylist.to/easylist/easylist.txt> | 2026-12-12 | `afd74b3814de6b600d8ceeaac2de630ea923dfe796c7a2341a29b06833fe8aaa` | `adblock/sources/easylist.txt` |
| EasyPrivacy | <https://easylist.to/easylist/easyprivacy.txt> | 2026-12-12 | `6a66c6b678f13cd24b9e3718c3b757ebf1461bc220b183b666587fb29bbb3826` | `adblock/sources/easyprivacy.txt` |

**Transformed versions.** The files under `adblock/generated/` and the blocking
engine Blanc compiles at runtime are adaptations of the pinned sources above,
mechanically transformed by `npm run adblock:build` into other rule formats.
They are derivative works of EasyList and EasyPrivacy, carry the same
CC BY-SA 3.0-or-later terms, and require the same attribution to The EasyList
authors. See [adblock/sources/SOURCES.md](adblock/sources/SOURCES.md) for the
update procedure.

## 1Password JavaScript SDK — MIT

Copyright (c) 2024 1Password. Full licence text in
[compliance/THIRD_PARTY_NOTICES.txt](compliance/THIRD_PARTY_NOTICES.txt).

## Blanc WebUI fonts — SIL OFL 1.1

- `allo-variable-latin.woff2` is a Modified Version of Allo Variable 1.2.3.
  Blanc keeps the weight, optical size and roundness axes and subsets the
  character set for Latin, Latin Extended-A and keyboard shortcuts with
  `scripts/build-allo-fonts.py`.
- `jetbrains-mono-latin.woff2` is the JetBrains Mono Latin webfont.
- `roboto-flex-clock.woff2` is a Modified Version of Roboto Flex from
  `@fontsource-variable/roboto-flex` 5.3.0. The Billboard clock subset
  keeps variable weight and width, upright at display optical size.

Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)
Copyright 2017 The Roboto Flex Project Authors (https://github.com/googlefonts/roboto-flex)
Copyright 2026 Josh Puckett (https://joshpuckett.me)
Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL

-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION AND CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.

## Lucide desktop icons — ISC

`src/renderer/panel-left.svg` is adapted from Lucide's Panel Left icon.
The uBO popup SVGs in `src/renderer/ublock-popup-icons/` are exact Lucide 0.468.0
assets. Their upstream ISC notice (including Feather attribution) is in that
directory's `lucide-LICENSE.txt` and the packaged
`ThirdPartyLicenses/lucide-LICENSE.txt`.
Copyright (c) 2026 Lucide Icons and Contributors. It remains under Lucide's ISC
License; the full notice ships in
[compliance/THIRD_PARTY_NOTICES.txt](compliance/THIRD_PARTY_NOTICES.txt). Upstream:
<https://github.com/lucide-icons/lucide>.

## Hairline Icons on iPhone and iPad — MIT

Blanc for iPhone and iPad draws Hairline Icons in place of SF Symbols, and for
its Space symbols, as the browser forks do. The drawings are vendored in
`ios/Blanc/hairline/icons.json` and converted into the custom SF Symbols in
`ios/Blanc/Blanc/HairlineIcons.xcassets`. Copyright (c) 2026 Hairline UI, under
the MIT License, whose full text is `ios/Blanc/hairline/LICENSE` and ships in the
app as `hairline-icons-LICENSE.txt`. Upstream: <https://hairlineui.com/icons>.

## Dark Reader — MIT

Dark websites embeds the unmodified npm API build of Dark Reader 4.9.133
(`dark-reader/upstream/darkreader.js`, pinned by hash in
`dark-reader/pinned.json`) in the generated
`src/main/dark-websites-preload.js`.
Copyright (c) 2026 Dark Reader Ltd. It remains under Dark Reader's MIT
License, kept in `dark-reader/darkreader-LICENSE.txt` and shipped as
`ThirdPartyLicenses/darkreader-LICENSE.txt`. The MIT License covers the code,
not the Dark Reader name or logo. Upstream:
<https://github.com/darkreader/darkreader>.

## Kagi bangs — MIT

Bangs (`!yt lofi`) resolve from Kagi Search's open bang list,
`data/bangs.json` at commit `449cf7a18c6614b4472168004c9b8804331885cc`
(October 15, 2026), committed verbatim as `bangs/sources/bangs.json` and
pinned by hash in `bangs/pinned.json`; `bangs/build.mjs` compiles it into
the generated `src/renderer/pages/bangs-catalog.js`. Copyright (c) 2024 Kagi
Search. It remains under Kagi's MIT License, kept in `bangs/sources/kagi-bangs-LICENSE.txt`
and shipped as `ThirdPartyLicenses/kagi-bangs-LICENSE.txt`. The MIT License covers the
list, not the Kagi name or logo. Upstream:
<https://github.com/kagisearch/bangs>.

## Runtime dependencies

Blanc is built on Electron (MIT) and bundles the Chromium engine, which carries
its own BSD-style licence and third-party notices. Blocking uses
`@ghostery/adblocker-electron`. Dependency licences resolve through
`package-lock.json` and are not vendored into this repository.

## Names, logos, and trademarks

The MIT License grants copyright permissions only. It conveys no rights in the
**Blanc** or **Bananify Creative** names, logos, or other trademarks, whether
registered or unregistered. You may build, modify, and redistribute the
software; you may not present a modified build as Blanc, or use the Blanc or
Bananify Creative names or logos to endorse or identify your build without
permission. [TRADEMARKS.md](TRADEMARKS.md) sets out which uses need no
permission, how to rename a fork, and the conditions for community packages.

Specific artwork that is not covered by the MIT grant is enumerated in
[ASSET-LICENSE.md](ASSET-LICENSE.md). No directory is excluded wholesale.

## Optional uBlock Origin candidate — GPL-3.0-or-later

Raymond Hill and contributors' full uBlock Origin 1.75.0 Chromium package is
preserved under `ublock/upstream/`, with per-file hashes, upstream license and
the matching source-tag archive. The host-adapted extension remains GPL-covered;
Blanc's separately authored host sources retain MIT. Upstream libraries, fonts,
and filter data retain the notices inside that package. The adapted Swatinem
`diff` implementation by Arpad Borsos declares LGPLv3; uBO's modification notice
remains in `lib/diff/swatinem_diff.js`. Its cited original source revision
`b583915047596e2c67fe9f117d9cb775bd88dcd7` is included in
`ublock/sources/swatinem-diff-b58391504759.tar.gz`, alongside uBO's readable
modified source. The full GNU LGPLv3 text is in `ublock/licenses/LGPL-3.0.txt`
and in bundled candidates' `ThirdPartyLicenses/`; the GPLv3 text is also included. Reproduction instructions
and dated adaptation records are in `ublock/README.md` and `ublock/adaptation.*`.
The owner-directed distribution decision and reviewed source/notice scope are
recorded in `docs/ublock-origin-owner-distribution-2026-10-03.md`; there is no
external legal sign-off. Platform acceptance remains required before enablement.

## Website summary icons

The website’s shared Chromium/Chrome browser symbol, Electron, Apple and
Linux glyphs come from Simple Icons (CC0); its Code XML icon comes from
Lucide (ISC). The Chromium symbol uses the common three-sector browser-mark
geometry; only its decorative title is changed. Names and marks retain their
upstream trademark rights. Full notices are preserved in
`site/public/licenses/summary-icons.txt`; pinned sources and file hashes are
recorded in `docs/website-summary-icons.json`. The four-pane platform glyph
is original geometry, and the Patron mark uses Blanc’s reserved Sunrise
identity through a black presentation filter. These are website assets and
are not bundled in the desktop app.

## Website platform symbols — Font Awesome Free 6.7.2

The Apple, Windows, and Linux brand symbols used on the website are from
Font Awesome Free 6.7.2, copyright 2024 Fonticons, Inc., licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The upstream SVG attribution is preserved. Files, license and source URLs
are in `site/public/revamp/`. Presentation adds CSS sizing and decorative
accessibility attributes; the symbol paths are unchanged. These are website
assets, not an endorsement by the platform vendors.

### Website sample-page captures

The website's `site/public/revamp/{rest,tabs,command-filtered}.png` files contain
Wikipedia article content and photographs with separate reuse terms. Their
attribution, source links, display treatment and licenses are recorded in
`site/public/revamp/credits.txt`, linked beside the Island demo. The Wikipedia
article text remains CC BY-SA 4.0; it is not included in Blanc's MIT grant.

## Website 3D rendering — Three.js 0.186.1

The homepage's Horizon Shield uses Three.js and its RoomEnvironment helper.
Copyright © 2010–2026 three.js authors; MIT licensed. The complete notice ships
at `site/public/licenses/three-MIT.txt`. The shield artwork remains a reserved
Blanc product mark; the rendering library does not confer rights to that mark.
