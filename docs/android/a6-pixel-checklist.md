# A6 Pixel hands-on checklist

One sitting on the owner's Pixel 10 Pro for every A6 row the emulator can't
settle (`docs/android/a6-platform-spike.md`, audit of 2026-11-28). Run it on
**Blanc 1.0.0-beta.7 (7) from Play's alpha track** (`f174d7128`): it already
carries the long-press menu (#1679), autofill (#1680), the HTTP sign-in
refusal, the certificate-warning line, shared text (#1803) and the video
codecs (#1804). Patches 0130 (warning pages name Blanc) and 0131 (room for the
Island on warning pages) are not in beta.7; they were checked on the emulator
and get their Pixel look with beta.8.

Before starting: Play Store → Blanc shows version 1.0.0-beta.7, the phone has a
screen lock, and Wi-Fi is on. Record each row as Pass, Fail (with what
happened) or Not run. A screenshot helps for any Fail.

## 1. Passwords (P1)

The test form is `https://the-internet.herokuapp.com/login`, a public practice
page whose credentials are printed on it (`tomsmith` /
`SuperSecretPassword!`). Use nothing real.

| # | Step | Pass |
| --- | --- | --- |
| P-1 | Android Settings → Passwords, passkeys and accounts → Preferred service: **Google**. In Blanc, Settings shows the autofill row turned on. | Row is on |
| P-2 | Open the test page, sign in with the printed credentials. | Android offers to save to Google Password Manager; saving works |
| P-3 | Sign out, reload, tap the username field. | Google Password Manager offers the saved login and fills both fields |
| P-4 | Install **Bitwarden** (free) from Play, sign in to your own account, set it as Preferred service. Restart Blanc (the choice takes effect on restart). | Blanc still opens normally |
| P-5 | Repeat P-2 and P-3 with Bitwarden. | Bitwarden saves the login, then offers and fills it |
| P-6 | Put the preferred service back to what you use day to day. | — |

The spike found no path for Google Password Manager's own in-browser fill in an
open-source Chromium build; P-2 and P-3 test the Android autofill route instead.
If they fail while Bitwarden passes, the gate stands on "Bitwarden and one
other free manager" (spike §1, owner ruling).

## 2. Widevine (W1, K1)

| # | Step | Pass |
| --- | --- | --- |
| W-1 | Open `https://shaka-player-demo.appspot.com/`, choose **Angel One (multicodec, multilingual, Widevine)**, play. | Video and sound play |
| W-2 | Same page, **Sintel 4k (Widevine)**. | Plays (any resolution) |
| W-3 | One real service you subscribe to that plays in a phone browser. Note which. | Plays past the first minute |

K1 itself (the licensing position) is the owner's call, separate from these
rows; on Android the CDM is the phone's own. Make no public claim about
protected playback until K1 is recorded.

## 3. Back gesture (B1)

| # | Step | Pass |
| --- | --- | --- |
| B-1 | Open a page, follow a link, start a back swipe from the edge and hold. | Android's predictive-back preview shows the previous page |
| B-2 | Finish the swipe. | Previous page, still in Blanc |
| B-3 | Back again on the first page of the tab. | Blanc does what Chrome does there (closes the tab or goes to the Home screen), no blank screen |
| B-4 | On a long page, pull down from the top to refresh, then swipe back from the edge. | Each gesture does only its own thing |

## 4. Long-press menu (C1, C2)

| # | Step | Pass |
| --- | --- | --- |
| C-1 | Long-press a link. | Open in new tab, Open in private tab, Preview page, Copy link address, Copy link text, Save link as…, Share link; no Lens, Gemini or reading list |
| C-2 | Open in private tab, Preview page and Share link each once. | Each does what it says |
| C-3 | Long-press an image. | Save and share work; no search by image |

## 5. Sharing, sign-in prompts and warnings (SH1, H1, S1)

| # | Step | Pass |
| --- | --- | --- |
| SH-1 | In another app, select a few plain words and share them to Blanc. | Blanc searches with the engine in Blanc's Settings, not Google |
| SH-2 | Share a link to Blanc. | The page opens |
| H-1 | Open `https://httpbin.org/basic-auth/user/passwd`. | No "Sign in" dialog; the page shows its own 401 |
| S-1 | Open `https://expired.badssl.com/`, tap Advanced. | No "Turn on enhanced protection" line; Advanced can be tapped (beta.7's Island may cover part of it, fixed in 0131) |

## 6. Passkeys fail safely (Review Focus 3, passkey half)

Passkeys wait on K6 (Google's and the providers' allowlists for Blanc's Play
signing certificate). Until then the gate is that they fail safely.

| # | Step | Pass |
| --- | --- | --- |
| K-1 | Open `https://webauthn.io`, enter any username, Register. | No crash; the site reports the failure or offers its fallback |

## Recording

First run: December 3, 2026 on 1.0.0-beta.9 (9), results in
`docs/android/a6-platform-spike.md` ("Pixel hands-on, 2026-12-03").


Put the results in the audit table of `docs/android/a6-platform-spike.md`
(one line per section, with the date and build) and the Pixel rows in
`chromium/STATUS.md`'s Android section.
