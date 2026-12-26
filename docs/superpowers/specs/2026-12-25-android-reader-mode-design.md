# Reader Mode on Android: design

**Date:** December 25, 2026. **Feature:** F58. **Status:** waiting for the owner's approval; nothing is built.

## Why

A tester of Blanc for Android asked for an enhanced Reader Mode in private beta
feedback on Google Play. Desktop Blanc (the Electron app) and Blanc for iPhone
have had Blanc's own reader since the fall. Android was planned to get it after
milestone A2 and has had none since: no menu entry, no panel button and no
`/reader` (`SlashCommands.java` lists the command but doesn't offer it).

While planning this I found that Blanc for Android still carries Chromium's own
reader, which asks Google for fonts. That is part of this work and comes first.

## Goals

1. An article on Android opens in the same reader the iPhone has: the same
   extraction, the same clean-up of the page's HTML and the same choices.
2. The iPhone's three ways in: the Island menu, a button in the panel's footer,
   and `/reader`.
3. Leaving the reader shows the original page as it was, at the same scroll
   position, without loading it again.
4. No request to Google, and none to any host the article's own page doesn't use.

**Not in this version:** reading aloud, summaries, notes, saving articles
offline, opening the reader automatically, and a reader in the small windows
other apps open on top of themselves (Custom Tabs), which have no Island.

**It would be a failure if** it looked like Chrome's reader, changed or reloaded
the page underneath, or sent anything to Google.

## What exists today

| | Blanc's reader (iPhone, Electron desktop) | Chromium's reader (in the Android app now) |
|---|---|---|
| Where it opens | Over the page, which stays loaded | Replaces the page; Back returns |
| Fonts | Bundled | Asks `fonts.googleapis.com` for two style sheets |
| Choices | Theme, font, size, width | Theme, font, size |
| Controls | In the reader's own toolbar | In Chrome's bottom sheet, which hides when Chrome's toolbar is hidden, as Blanc's always is |

Chromium's reader can open from three places in the source:

- **A prompt in Custom Tabs**, when an app opens an article inside itself using
  Blanc. This is the likeliest one for a real person.
- **The page menu**, by mouse, or by touch only while the desktop site is requested.
- **The text selection menu**, by mouse.

I opened it from the page menu in a development build on an emulator (Chromium
159.0.8154.112). It issued both Google font requests, the page was still blank
several seconds later, and the Island showed an internal ID in place of the
site's name. That emulator had no internet connection, so this doesn't show that
the requests reach Google from a real phone, and I haven't proven that the fonts
caused the blank page. The Custom Tabs prompt and the published 1.1.0 build
weren't tried; both come from the same source.

## Approaches

**A. Bring Blanc's reader to Android (chosen, for the owner to confirm).** Reuse
the extraction, clean-up and reading-page scripts as they are. Write a small
Android host for the page, and wire it to the Island. It matches the iPhone, as
the owner asked for Android on November 4, 2026, and needs no Google fonts.
Cost: a second page view over the tab, which Find, Back, the status bar color
and the Island's gestures must all be pointed at.

**B. Restyle Chromium's reader.** Less new code, and it follows the November 16,
2026 rule to use Chromium's own features first, as the desktop fork does with
Reading Mode. But it replaces the page instead of covering it, has no width
choice, keeps its controls in a Chrome sheet that expects Chrome's toolbar, and
puts its own address in the tab. Fixing those means patching several Chromium
files at every Chromium update, and it would still differ from the iPhone.

**C. Open Blanc's reader as a page in the tab.** Simpler than A: Find, Back and
gestures work without changes. But the tab's address becomes the reader's, so
history, Sync, Favorites, sharing and restoring tabs would each need an
exception, and Android may discard the original page, which breaks goal 3.

The two owner rules point different ways here. I followed the November 4 one
because it is about Android itself, and because Chromium's reader fails the
Android 1.0 design's own test for free Chromium features: it contacts Google.

## How it behaves

**Finding an article.** After a page finishes loading, a short check runs on it,
and once more 2.5 seconds later if the first found nothing, as on the iPhone. If
it looks like an article, the menu and the footer offer the reader. `/reader`
always tries. When nothing readable is found, the page stays and Blanc says
"Reader Mode couldn't find an article on this page."

It is offered on `http` and `https` pages only, and not on a page its opener has
sandboxed. (The iPhone leaves out every tab a page opened, because it can't tell;
Chromium can.)

**On screen.**

```
┌──────────────────────────────┐
│ Exit Reader Mode  Appearance │  ← the reader's toolbar
├──────────────────────────────┤
│ example.com                  │
│                              │
│ A long article's title       │
│ By A. Writer · Dec 20, 2026  │
│                              │
│ The article's text, in the   │
│ chosen font, size and width… │
│                              │
│   ╭──────────────────────╮   │
│   │ ‹  ✺  example.com  + │   │  ← the Island, unchanged
│   ╰──────────────────────╯   │
└──────────────────────────────┘
```

- **Theme:** System, Light, Dark, Sepia. **Font:** Serif (Source Serif 4), Sans
  (Allo), Mono (JetBrains Mono). **Size:** 16 to 28 px in steps of 2, 20 by
  default. **Width:** Narrow, Comfortable, Wide.
- These fonts are the Blanc 2.0 design system's three. The shared reader page
  still lists four, with Instrument Sans and Inter; Android starts with the three.
- Choices are remembered on the phone. In a private tab they last until the last
  private tab closes. Nothing about the reader syncs.

**The Island while reading.** The site name stays the article's. The menu says
Exit Reader Mode.

| Action | Result |
|---|---|
| Back (Island, gesture or button) | Leaves the reader; the page is where it was |
| Find in Page | Searches the article |
| Share, Copy Link, Favorites, Send | Use the article's address |
| Reload, Request Desktop Website, blocking switch | Leave the reader, then act on the page |
| Page Zoom | Not listed; the reader has its own text size |
| Swipe to another tab, tab grid | The reader stays with its tab and is there on return |
| Pinch, tuck on scroll, status bar color | Follow the reader |

**Links.** A tap leaves the reader and opens the link in the same tab. Touch and
hold shows Blanc's usual link menu.

**When it ends by itself.** Any navigation of the page, closing the tab, the tab
going quiet, a crash of either page, or Android ending the app. Restoring tabs
opens the original address, never the reader.

## How it is built

**The reading page** is served from an address of its own,
`chrome-untrusted://blanc-reader/<token>/`, where the token is random and lives
as long as that reader. This is Chromium's separate class of page for content
that isn't trusted, so the article never shares a process with Blanc's own pages
at `chrome://blanc/`. Its content policy allows only its own files. It can make
four calls and no others, the same four as on the iPhone: `initialize`, `exit`,
`appearance` and `openLink`. Blanc checks on every call that it came from that
reader's main frame and that the reader is still open.

**The article** is extracted in an isolated script world the page can't see, by
the shared Readability 0.6.0 script, with its limits: 50,000 elements, 5 MiB of
markup, at least 200 characters of text. It is sanitized there and again in the
reading page (DOMPurify 3.5.1). It is never written to disk.

**The view** is a second web page view (Chromium's `ThinWebView`) placed over the
tab's page and under the Island. The page below stays loaded and can keep
running, as on the iPhone; it is hidden from TalkBack while the reader covers it.

**Images** are fetched through the original page's own frame, by Chromium's
image downloader. That should be the same path as the page's own images, so
Blanc's blocker decides and the cache is used; a test must prove the blocker
part before this ships. The reading page itself never contacts a website. Limits
match the other apps: 30 images, 5 MB each, 20 MB in all, 8 seconds each. An
image that fails leaves its caption or description.

This differs from both existing apps, so D31 gets an Android entry. The iPhone
can reuse only images its page allows to be copied, and desktop fetches without
cookies. Android's fetch carries what the page's own image request would carry,
to the same address.

**Chromium's reader is turned off** in all three places, and the Google font
links are removed from its page, so a tab restored from an older version can't
request them either.

## What could change this design

Three things have to be proven before the rest is built, in a small throwaway
build. Each has a fallback that keeps the behavior above.

| To prove | If it fails |
|---|---|
| The second view sits over the page and under the Island, scrolls smoothly, and lets text be selected | A `TextureView` surface instead of a `SurfaceView` |
| A `chrome-untrusted://` page can use Chromium's simple message call on Android | A small Mojo interface with the same four calls |
| The blocker sees images fetched this way | Ask the blocker about each address first, and fetch only what it allows |

If the second view fails with both surfaces, I stop and come back with approach C
and what it would cost.

## My calls, for you to correct

1. Approach A, over using Chromium's reader.
2. Chromium's reader is removed in its own small change first, so it doesn't
   wait for the new one.
3. Three fonts, not four.
4. Page Zoom isn't listed while reading. The iPhone still lists it.
5. No reader in Custom Tabs.

## Shipping

It goes out in the first Android release after it merges, on Google Play's
production track like 1.0.1 and 1.1.0. The three shared F58 scenarios join the
Android release gate. The website, the store listing and the reply to the tester
say Android has Reader Mode only once that release is live.
