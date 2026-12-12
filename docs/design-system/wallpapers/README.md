# Pure Open Sea wallpapers

`pure-open-sea-{dawn,day,dusk,night}.jpg` are the four Start Page wallpaper
phases the owner approved on December 11, 2026 (Decision #8 in
`../BLANC-2.0-REBRAND-SCOPING.md`).

- **How they were made:** generated with Google's AI image tools. Each file
  carries Google's C2PA provenance metadata; keep it. They are not
  photographs, and no release note, website copy or press text may call them
  that.
- **Size:** `1344×756` (`16:9`). They fix the composition (horizon at `77%`
  of the height, sun and reflection centered), not the production art.

## Production art (December 12, 2026)

Each phase was generated again at full size from the same composition, not
enlarged: `2560×1600` (`16:10`) RGB PNG masters made with Google's Gemini API
image model (`gemini-nano-banana-3`, `--image-size 2560x1600`) on December 12,
2026 UTC. They are AI-generated images, not photographs.

| Phase | Shipped as | PNG master SHA-256 | Horizon |
| :--- | :--- | :--- | :--- |
| Dawn | `start-page-sunrise.jpg` | `c2f9d18b51da539b72f42385f333102f0c736abb75906d511c5ec64403de93ca` | row 1236 (77.3%) |
| Day | `start-page-day.jpg` | `fc64c3bd278d60cf07c9fded35817c4195fd81721bb7cba5b3effb310ec1e357` | row 1234 (77.1%) |
| Dusk | `start-page-dusk.jpg` | `e43500b4047124545953b40cc8f7f0f6c9f6e9cf9d60e9a43117a7ca1d6863e3` | row 1236 (77.3%) |
| Night | `start-page-night.jpg` | `9693fbcd283ef916ab0b9a8a3f739d4c313021f4615bbc6dcd77838b723e3c2e` | row 1234 (77.1%) |

The masters (5–6 MB each, with their C2PA metadata) are kept outside this
repository. The shipped files in `chromium/blanc/island/pages/` and
`chromium/blanc/android/pages/start/` are JPEG re-encodes (owner's choice,
December 11, 2026): `magick MASTER -strip -quality 88 -sampling-factor 4:2:0
-interlace JPEG`, about 1.4 MB for all four instead of about 22 MB as PNG.
Re-encoding drops the C2PA metadata, so this table is their provenance record.
JPEG was chosen over WebP because WebP at a similar size smoothed away the
water's fine texture.

Still to do: list the shipped files in the asset licence statement
(`ASSET-LICENSE.md` and its fork copy `chromium/blanc/notices/ASSET-LICENSE.md`)
as AI-generated, with the date. That file is packaged into the shipping app
too, so the entry waits for the owner's approval of its wording.
