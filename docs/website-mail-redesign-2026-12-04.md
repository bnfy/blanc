# Blancmail page redesign, December 4, 2026

The /mail page rebuilt in the Blancmail brand: an Apple-style product page on
warm paper, set in Allo, that leads with the Blanc address. iPhone comes
first, as a TestFlight beta, so the page shows what the iPhone app does and
lists what the Mac app adds after it, with no Mac visuals for now (decision 7). This
ledger records every new or reworded sentence on the page under
`docs/marketing-claims.md`. Sentences carried over unchanged keep their earlier
record (`website-mail-claims-2026-11-12.md`, `-11-17.md`,
`website-mail-offers-2026-11-20.md`, `website-mail-hero-2026-11-24.md`).
Evidence names commits and pull requests on bnfy/blanc-mail `main` at
`4769d82` (December 4, 2026); the iPhone rows were checked against `main` at
`2f8f74d7` the same day.

## Owner decisions, December 4, 2026

1. **Direction A**, the Apple product page, from three directions shown as
   mockups. The look is soft and light: "No more gold envelopes and dark/gold
   as primary visuals. We're softening up to target a wider demo." The gold
   envelope and the dark gold stage are retired from /mail.
2. **Lead with the Blanc address.** The first draft was "too generic" and led
   with the wrong feature.
3. **Gmail and Proton Mail at launch.** "We need to commit to shipping with
   Gmail and Proton support too." This reverses the November 24 record
   (`website-mail-no-proton-2026-11-24.md`) for the Mail pages: they may name
   Proton Mail again. The Mail repository still builds customer releases with
   `--proton=off` and keeps Proton owner-only; the Mail build must follow
   before launch, and this page must not go live with a launch date until it
   does. Proton accounts are Mac-only and connect through Proton Mail Bridge
   (`f49fbc42`, #152; `d83e438d`, #394; `2c9fc989`, #446), so the page says so.
4. **Allo throughout /mail**, the Mail apps' typeface since December 2, 2026,
   instead of Blubird and Instrument Sans. Mac and iPhone are presented as
   equals.
5. **Spaces may be claimed** from what is built on `main`, lifting the
   November rule against naming Spaces before a release ships them.
6. **Captures later.** The page is built with empty frames where new light
   captures go; the Mac and iPhone are recaptured when the owner says, because
   the Mac must sit idle. A pending capture cannot ship
   (`test/unit/site-mail-screens.test.js`).

7. **iPhone first, no Mac visuals for now.** "iOS will probably come to
   TestFlight beta testers before Mac is available so adjust accordingly.
   remove macOS visuals for now too." The page leads with the iPhone beta,
   claims for iPhone only what the iPhone Release build does, and names the
   Mac app's additions in words under "Coming to the Mac". This supersedes
   decision 4's "Mac and iPhone as equals" and its Mac captures for now. The
   Mail repository plans a free public TestFlight wave
   (`docs/IPHONE_BETA_SIGNUP.md`, `native/scripts/release-iphone.sh`,
   `9124cbe8`); the page states the order, not a date.

8. **"Blancmail", one word, everywhere.** "Remember to always refer to it as
   one word 'Blancmail'." Every Blancmail page, its FAQ, the homepage band and
   the reservation banner say Blancmail; this reverses the December 3 rule
   that prose says "Blanc Mail" and only the wordmark's alt text says
   "Blancmail". Sentences carried from earlier ledgers keep their wording with
   the name written as one word (`test/unit/site-mail-brand.test.js` compares
   them that way). Earlier ledgers stay as written.

9. **No Ask Blanc.** "Don't mention 'Ask Blanc' AI feature anywhere because
   I'm pretty sure we'll be stripping that out, or at least shelving it for
   now." The page names no AI feature; the Mac section lists Gmail and Proton
   Mail, Rules, Ghost Mode, and templates, signatures and Send Later.

Gold stays in the wordmark's Sunrise and in small text only.

### What the iPhone Release build does (`main` at `2f8f74d7`)

- **Accounts:** Blanc addresses only. Gmail is off in Release
  (`native/project-iphone.yml` leaves `BLANC_IOS_GOOGLE_CLIENT_ID` empty,
  `9124cbe8`); Proton Mail and IMAP are not in the iPhone app. So the page
  names Gmail and Proton Mail only for the Mac.
- **Mac only:** Rules, Ask Blanc (not named on the page, decision 9), Ghost Mode, Send Later, and making templates
  and signatures (the iPhone inserts ones made on the Mac). Stories exists on
  iPhone (`a5e33434`, #549) but stays empty for a Blanc address until the Mac
  app publishes its snapshot (`MailHome.swift`, `native/iPhone/README.md`), so
  the page leaves Stories out for now.
- **The beta is free:** onboarding says Blancmail is free in beta, with at
  least 30 days' notice to upgrade or export (`PhoneOnboardingView.swift`).
  There is no in-app purchase or trial on iPhone.

## Page text

| Wording | Source and qualification |
| --- | --- |
| “Blancmail” | Wordmark alt text, as the approved SVG's own `<title>` (`docs/brand/wordmark/blancmail-wordmark-light.svg`, December 3, 2026), and the product's name in prose (decision 8). |
| “Blancmail — A better place for your mail” | Page title. “A better place for your mail.” is the approved tagline (December 3, 2026). |
| “Blancmail comes to iPhone first, as a TestFlight beta, with a private address of your own. The Mac app follows, with Gmail and Proton Mail.” | Meta description. Decision 7; Proton per decision 3. |
| “Coming to iPhone first” | Eyebrow. Decision 7. Neither app is released. |
| “A better place for your mail.” | Headline, the approved tagline. |
| “Get a private address of your own, like mira@inbox.day. Blancmail comes to iPhone first, as a TestFlight beta. The Mac app follows, with Gmail and Proton Mail.” | The example address uses the default ending from `mail-reservations.json`; new iPhone beta addresses are `@inbox.day` (`services/mail-worker/src/ios-beta.js`). TestFlight: decision 7. Gmail on the Mac: Google Sign-In (`GoogleSignInAuthenticator.swift`). Proton: decision 3, Mac only. |
| “Reserving a name is free. The address and its 15 GB mailbox come with a paid plan at launch.” | Reworded from the November 24 hero note, which named the address inline. Same facts. |
| “Just want the app? Join the waitlist” | Waitlist link, replacing “Keeping your Gmail? Join the waitlist”. |
| “The address and its 15 GB mailbox come with a paid plan at launch.” | Shown while reservations are closed. Same facts as above. |
| “Blanc addresses” | Eyebrow. |
| “Choose a name at inbox.day, blnc.day or blancmail.me. Use it in Blancmail on iPhone, and on the Mac when it arrives, or in any browser at inbox.day.” | Endings from `mail-reservations.json`. The iPhone app signs in to all three endings (`native/iPhone/PreviewLogin.swift`). The webmail at inbox.day admits every active hosted address (`0e8cb36d`, #366; opened by `2c5aa808`, #367, November 23, 2026). |
| “Encrypted mailbox storage” / “Your iPhone or Mac creates the key that protects stored message bodies and attachments. Blanc’s server can read mail when it receives or sends it. Senders, recipients, subjects and dates remain visible.” | The November 17 line with “Your Mac” widened: the iPhone generates the mailbox key pair for a new address (`PhoneBetaAccount.swift`, `mailboxKeys()`). |
| “Your password stays on your device” / “When you sign in to your Blanc mailbox, Blancmail uses your password to unlock your mail key on your device. It sends Blanc a separate sign-in credential.” | The November 17 line, widened from the Mac app: the iPhone derives both secrets locally, sends only the sign-in secret and unlocks the key itself (`PreviewLogin.swift`, `PhoneBetaAccount.swift`). |
| “15 GB for your mail” / “Each address includes 15 GB of storage for messages and attachments.” | Unchanged. |
| “Spam and phishing checks” / “Blanc checks incoming mail for spam and phishing before it reaches your inbox.” | Unchanged from the earlier record (server side, for every Blanc address). |
| “Choose when images load” / “Remote images can reveal your IP address and when you opened an email. They load automatically by default. Turn off Load Remote Content in Settings to stop them.” | The November 17 line, reworded for the iPhone's one switch: Settings › Load Remote Content, on by default (`PhoneSettings.swift`). The Mac's Settings › Privacy does the same and more. |
| “Collections” / “A place for mail that can wait.” | Chapter. Collections is the current name (`9c5a9160`, #540, renamed from Groups; the frozen RC2 still says Groups). |
| “Move conversations into a named Collection, like “Read on the flight”, and they leave your Inbox to wait there until you’re ready. Give each one a color.” | The November 17 Groups line, renamed. On iPhone: New Collection and Move to Collection (`PhoneDirectory.swift`), colors (`PhoneCollectionActions.swift`, `f26c82fe`); #545, #546, #547. |
| “Spaces” / “Work in one Space, home in another.” | Chapter. Decision 5. |
| “A Space is a saved set of your accounts and Collections. Switch Spaces to see just the mail that belongs there.” | Spaces hold accounts and Collections (Mail `AGENTS.md`, the `spaces` Blanc State field). On iPhone: the switcher and New Space (`PhoneSpacesSwitcher.swift`, `9ab2e8c1`); #548, #550. |
| “Mac” / “iPhone” | The device switch, shown only where a chapter has both captures (none for now). |
| “And the details” / “Small things, done with care.” | Section heading. Each detail is in the iPhone Release build. |
| “Read with scripts blocked” / “Blancmail removes scripts and embedded forms before displaying an email. Opening a message can’t run the sender’s JavaScript.” | The November 12 line without “on your Mac”: the iPhone uses the same `MailHTMLSanitizer`, with `form-action 'none'` and JavaScript off in its web view (`PhoneHTMLReader.swift`). |
| “Blanc adds no tracking” / “Blancmail sends your message without adding tracking pixels, rewriting links to count clicks, or asking the recipient for a read receipt.” | Unchanged. The iPhone sends plain-text MIME only (`PhoneMIME.swift`) and sets no read-receipt header. |
| “Share photos without geotags” / “When you attach a JPEG or HEIC photo, Blancmail removes its GPS location and camera details before it goes out.” | The November 12 line, device-neutral: iPhone attachments go through `MailAttachmentPipeline` and `MailImageMetadataScrubber` (`ComposeView.swift`). |
| “Sign-in codes, ready to copy” / “When an email carries a sign-in code, it’s one tap away in your Inbox and the reader.” | `PhoneSignInCode.swift` (`15023dfc`, #443): a code chip on Inbox rows and in the reader. Mac: `4e71ac93`, #287. |
| “Snooze” / “Snooze a conversation until you need it. It comes back on time, even while your iPhone is off.” | `ThreadReader.swift` (`PhoneSnoozePicker`) and the Snoozed mailbox; the server wakes the conversation (`native/iPhone/README.md`). |
| “Undo Send” / “Changed your mind? Take a message back in the moment after you send it.” | Mac: `b50fc634`, #334. iPhone: “Sending in Ns” with Undo Send (`ComposeView.swift`, `PhoneOutbox.swift`). |
| “Drafts that keep up” / “If anything interrupts you, your draft picks up right where you left off.” | The November 12 line, its first sentence dropped. iPhone: saved on every change (`PhoneOutbox.save`), with draft-recovery UI tests. |
| “Coming to the Mac” / “Then Blancmail comes to your Mac.” | Section heading. Decision 7. |
| “The Mac app follows the iPhone beta, with everything above and more.” | Decision 7. Every chapter and detail above is also in the Mac app. |
| “Gmail and Proton Mail” / “Bring your Gmail and Proton Mail accounts into one inbox beside your Blanc address, each with its own color. Proton Mail connects through Proton Mail Bridge.” | All Inboxes and account colors (`3d03a6aa`, #520; `58acc7ae`, #501). Proton: decision 3, Mac only, through Bridge (#152). |
| “Rules that read like sentences” / “Say what should happen, like “When a message is from northwind.example, label it receipts.” Before you save, see the past conversations it matches.” | Mail `AGENTS.md`, “Rules replace Filters and read as sentences”: the example is the one recorded there, and the builder previews past matches before saving. Mac only. |
| “Ghost Mode” / “Hide a conversation from view, then unlock it with Touch ID or your password. It locks again on a timer. Ghost Mode keeps things off your screen; it isn’t encryption.” | The November 12 line, shortened. Mac only: the iPhone has no Ghost Mode. |
| “Templates, signatures and Send Later” / “Save the replies you send often, add a signature, and write now to send later. Templates and signatures you make on the Mac are ready on your iPhone too.” | Templates `5e9777d1`, #19; synced through Blanc State, `da234457`, #384; the iPhone inserts them (“Insert Template”, signatures in `ComposeView.swift`) but has no editor. Send Later is Mac only. |
| “Pricing” / “One plan, with your address included.” | Section heading. One plan that always includes the mailbox (owner, December 7, 2026; see *One plan* below). |
| “The iPhone beta is free. You’ll have at least 30 days’ notice before it moves to a paid plan. Planned pricing at launch is below; purchases are not open yet.” | Onboarding: free in beta, at least 30 days' notice to upgrade or export (`PhoneOnboardingView.swift`); paid checkout stays closed (`docs/IPHONE_BETA_SIGNUP.md`). The November 20 “Planned pricing at launch. Purchases are not open yet.” reworded. |
| “Your Blanc address and mailbox, in Blancmail on iPhone and on the web.” | Plan description (December 7): what a subscriber can use today. |
| “Be among the first on iPhone.” | Closing heading. Decision 7. |
| “The beta is for iPhone with iOS 26 or later. The Mac app follows, for macOS 15 or later on an Apple Silicon or Intel Mac. Join the waitlist for an email when each is ready.” | iPhone minimum from `native/project-iphone.yml` (`IPHONEOS_DEPLOYMENT_TARGET: "26.0"`, iPhone only). Mac minimum from `native/project.yml` (`MACOSX_DEPLOYMENT_TARGET: "15.0"`): it said macOS 14 until December 7, 2026, when the owner raised Blancmail's Mac minimum to macOS 15 Sequoia. |

## Carried over

These lines keep the wording an earlier ledger records (some there in
shortened form). They are listed in full so the page's text can be checked
against this file.

| Wording | Earlier record |
| --- | --- |
| “Blancmail sends your message without adding tracking pixels, rewriting links to count clicks, or asking the recipient for a read receipt.” | November 12 |
| “Questions about Mail” | October 22 |
| “For help, email support@blanc.day.” | October 22 |

## FAQ (also on /support)

| Wording | Source and qualification |
| --- | --- |
| “You can keep your current address. The iPhone beta uses a Blanc address. When the Mac app arrives, you can connect a Gmail or Proton Mail account there, or keep using a Blanc address on its own.” | Replaces the November 24 answer. Decisions 3 and 7; the iPhone Release build has Blanc addresses only. |
| “On iPhone, snooze a conversation and keep mail in Collections and Spaces. On your Mac, bring up to five Gmail accounts and your Proton Mail into one inbox, reuse a reply template, or schedule a message to go out when Blancmail is running and online.” | The November 24 answer, split by device (decision 7); Proton added (decision 3). |
| “On your Mac, Ghost Mode hides a conversation or Gmail label …” | The earlier answer, scoped to the Mac: the iPhone has no Ghost Mode. |
| “Can I try Blancmail first?” / “The iPhone beta is free, and you’ll have at least 30 days’ notice before it moves to a paid plan. At launch the Mac app will have a 14-day local trial, without a payment card.” | Replaces “Can I try the Mac app first?” (same `mail-trial` id). The beta terms from `PhoneOnboardingView.swift`; the Mac trial as before. |
| “… with a key made on your iPhone or Mac. Blanc keeps only a copy of the key locked with your password, which stays on your device.” | The encryption answer widened to the iPhone, which makes and unlocks the key itself (`PhoneBetaAccount.swift`, `PreviewLogin.swift`). |

## Captures

No Mac visuals for now (decision 7): the light Mac window (`hero-light`,
November 29, 2026) and the Mac address setup previews are off the page, their
files kept for when the Mac app returns.

The iPhone captures were taken on December 4, 2026 at the owner's request
("take screenshots for the website. make sure to vary use of light/dark modes
and floating/Ink tab bar styles"; "screens need to be taken from
mira@inbox.day demo account"). Each is a Debug build of the Mail repository's
`main` at `2f8f74d7`, launched with `--fixture` on the iPhone 17 simulator, so
it shows the in-memory sample mailbox for `mira@inbox.day`: no network, no
real account, no real mail. The status bar reads 9:41. Each has a 640px copy
from `site/scripts/build-display-images.mjs` and carries the page's “Preview
builds” caption.

| Capture | Look | What it shows | Alt text |
| --- | --- | --- | --- |
| `iphone-inbox-light.webp` (hero) | Light, Ink tab bar (`-PhoneTabBarStyle ink`, the default) | Mira's Inbox: the sample sign-in code with its copy button, the print proofs PDF, the Sunrise sender icon on “Your Blancmail preview”, Search mail and the Space and account button | The Blancmail Inbox on iPhone in light mode for mira@inbox.day, with a sign-in code ready to copy and a PDF attachment |
| `iphone-welcome-dark.webp` (hero, crossfading with the Inbox) | Dark, launched with `--fixture-sign-in` | The welcome screen: the Blancmail wordmark, “A better place for your mail.”, “Your own @inbox.day address / Free while Blancmail is in beta.”, “Only you can unlock it”, “Plenty of notice … at least 30 days to upgrade or export.”, Create an Address, Sign In, Add Gmail, Using Proton Mail?, Privacy Policy and Open demo mailbox | The Blancmail welcome screen on iPhone in dark mode: your own @inbox.day address, free while Blancmail is in beta, with Create an Address and Sign In |
| `iphone-mailboxes-dark.webp` (Collections) | Dark, Floating tab bar | Mailboxes: Inbox, Starred, Drafts, Sent, Archive, Spam, Snoozed, Trash, the sample Studio Collection (green, 2 conversations), Other collections and a Receipts folder | Blancmail Mailboxes on iPhone in dark mode, with a Studio Collection beside the Inbox, Starred, Drafts and other mailboxes |
| `iphone-spaces-light.webp` (Spaces) | Light, Floating tab bar | The Space switcher open over the Inbox: the sample Studio Space (selected) and Personal Space, No Space, New Space…, Edit Spaces, Add Account and Settings | The Blancmail Space switcher on iPhone in light mode, with Studio and Personal Spaces for mira@inbox.day |

The welcome screen was the owner's pick (December 4, 2026: "Use this on the
hero iPhone that transitions to the one currently there. You can loop this"),
retaken on the same simulator at full size to match the Inbox. It crossfades
in over the Inbox and back, 5 seconds each, looping; with reduced motion only
the Inbox shows. Its Add Gmail, Using Proton Mail? and Open demo mailbox
links are those of the Debug build; the page's own words still promise
neither Gmail nor Proton Mail on iPhone. Every control in the other shots is
in the iPhone app on `main`; they show no Gmail, Proton Mail, Rules, Ghost
Mode or AI feature. The December 2 captures
(`iphone-inbox`, `iphone-welcome`) stay in place for the live page until this
one deploys.

### Stories in the Inbox, December 19, 2026

The iPhone tour and the Blanc homepage share `mail/stories/shelf.webp`.
The capture shows Stories directly below Search. The Sunrise and ripples
appear only during pull to refresh. Use the iPhone 17 Pro simulator in light
appearance and Blancmail Debug at `bnfy/blanc-mail@3d7963e4` with
`--fixture --fixture-stories-gallery -PhoneShowsStories YES`. The offline
demo supplies the newsletters, sign-in code and PDF. Export the full
screen at 640 × 1392 as WebP at quality 90.

### Stamp proofs, December 17, 2026

The Mac tour now shows the full collapsed Mailboxes rail with the account
switcher closed. The signed offline demo opens Field Editions’ original
Blancmail stamp proofs in Mira’s Studio Space. Use the window-only
`website-inbox-light` scene of Blancmail’s `capture-public-shots.sh` for
`mac-hero-light.webp` (2200 × 1271). The `main` and `dark` scenes supply
`hero-light.webp` and `hero-dark.webp`. The iPhone’s light website Inbox
shows the same letter in Mira’s Gmail. The public-domain plates remain in
the sample inbox as a separate issue. The older capture notes below describe
previous releases.

### Day-and-night hero captures, December 9, 2026

Decision 16's hero replaces the first two rows above and lifts decision 7:
the Mac is back. All three captures show Mira's one sample inbox, with mail
dated back from 9:41 AM, from Blancmail's `claude/mira-hero-sample-mail`
branch (`MiraSampleMail`). No real account or mail is in them; five
newsletter rows are real issues, of which only the sender's name, the subject
and a first line of 15 words or fewer are copied, from each newsletter's
public web archive (owner: "Use real newsletters", "Copy into sample data").

| Capture | How it was taken | What it shows |
| --- | --- | --- |
| `mac-hero-light.webp` (2200 × 1271, with a 1100px copy) | `capture-public-shots.sh … website-hero-light`: the signed Debug build, light, Ask Blanc off, the window's own frame, kept only with no other window over it | All Inboxes for inbox.day, Gmail and Proton Mail in the Studio Space, Mailboxes folded to its rail, the accounts popover open on Studio and Personal, and The Public Domain Review's issue “Harold T. Clark’s Talking Gloves for the Deaf and Blind (1917)” in the reader with its two plates |
| `iphone-inbox-light.webp` | `--fixture --fixture-website`, light, Ink tab bar, iPhone 17 simulator, status bar 9:41 | The same Inbox on iPhone: Jonah Wells, Dense Discovery, the print proofs PDF and the newsletters, mira@inbox.day and Gmail together |
| `iphone-mailboxes-dark.webp` | The same demo, dark, Floating tab bar | Mailboxes, with the Studio Collection and a Receipts folder |

Unlike the December 4 shots, these show Gmail and Proton Mail beside
inbox.day: the lead says both arrive with the Mac app, and the Mac capture
is the one that shows Proton Mail. The Mac turned light the same night, reading a real newsletter (owner:
"never want to see that sample gold envelope email in screenshots ever again.
The Mac screen needs to be light mode and be featuring a highly visual real
newsletter email"). The issue is The Public Domain Review's, chosen by the
owner because its pictures are public domain: the two plates are from Clark's
1917 pamphlet, scanned by the Internet Archive from the University of
California Libraries, and only the issue's subject and first line are copied
besides them; the captions are written for the demo. The dark capture with
the envelope is gone from the site. The owner kept Gmail in the iPhone captures after review (December 9,
2026: "Keep Gmail"), beside a lead that names Gmail with the Mac app. A dark capture taken earlier the same
night caught a system AirDrop code panel over the window and was discarded;
the capture script now refuses a frame another window covers.

## Share card

`site/public/mail-og.png`, the share card for every /mail page, is redrawn
from `site/scripts/render-mail-og-card.mjs` to match the page (owner,
December 4, 2026: "Yes, redo it"). It shows, on warm paper, the Blancmail
wordmark, “Coming to iPhone first”, “A better place for your mail.” in Allo
Black, `blanc.day/mail`, and the `iphone-inbox-light` capture above (mira@inbox.day's sample
Inbox) in an iPhone frame that runs off the bottom edge. It replaces the
earlier card's “Blancmail · Coming soon for macOS” and “A little less
inbox.” in Blubird; the card uses Allo only (`test/unit/og-cards.test.js`).

## Proton switcher copy, December 5, 2026

The owner identified Proton switchers as the primary audience. Retain the iPhone-first sequence. On December 5 the owner set the proposed annual prices at $39.99 for Blancmail alone and $49.99 with one address and 15 GB of mailbox storage. The product page, reservation page and terms use the prices in `mail-commerce.mjs`. Sources for the revised copy follow.

- “Reserve your Blancmail address for the iPhone beta. When the Mac app arrives, bring your messages, folders and labels from a paid Proton Mail account.” Release order in decision 7; hosted migration source step.
- “Coming from Proton Mail? Reserve a name like {exampleAddress} today. It’s free and doesn’t touch your Proton account. Use it first in the iPhone beta. When Blancmail comes to Mac, read Proton beside it, then bring your folders and labels over when you’re ready.” Default ending from reservations data; a reservation keeps only the name and the email it confirms (Privacy, Blancmail address reservations); Mac Proton accounts through Bridge (decision 3); Mac hosted migration. Reworded December 5 so the hero says what reserving does today and keeps the cross-account Trip Collection on Mac.
- “Free to reserve, no card needed. At launch, Blancmail with a 15 GB mailbox is {priceFor('mail-address-annual')}/year.” Existing reservation policy (the form asks for no payment), hosted quota and annual product price.
- “Preview how much mail will fit in your Blanc mailbox, then copy your messages, folders and labels. You can pause the move and resume it later. The move requires a paid Proton plan and Proton Mail Bridge running on your Mac.” MoveFromProtonSheet.swift, source choice, size preview and resume controls.
- “Bring your Proton mail with you.” Hosted migration sheet and importer.
- “When the Mac app arrives, you can start using your new Blanc address alongside Proton. When you’re ready to move, copy your mail into Blanc and keep your original mailbox intact.” Decision 3; read-only source in ProtonImportKit. Live account support remains a Mac launch commitment.
- “What happens to my Proton address when I switch? Your Proton address stays with Proton. The iPhone beta uses your new Blanc address. When the Mac app arrives, Move from Proton will copy mail into your Blanc mailbox through Proton Mail Bridge on your Mac. Keep your paid Proton plan active during the copy. Mail sent to your old address still goes to Proton unless you set up forwarding there.” MoveFromProtonSheet.swift, forwarding checklist; existing Blanc encryption disclosure; [Proton encryption model](https://proton.me/support/what-is-encrypted-within-protonmail).
- “How does privacy change when I move mail from Proton? Proton automatically uses end-to-end encryption between Proton accounts. Messages copied to a Blanc mailbox follow Blanc’s storage protections: stored bodies and attachments are encrypted with a key created on your device. Blanc’s server can read incoming and outgoing mail during delivery, and senders, recipients, subjects and dates remain visible.” MoveFromProtonSheet.swift, forwarding checklist; existing Blanc encryption disclosure; [Proton encryption model](https://proton.me/support/what-is-encrypted-within-protonmail).

- “One Collection across accounts” and “If your flight confirmation is in Proton and your hotel booking is in Gmail, file both in a Trip Collection. Open it on your Mac to find the whole trip in one place.” Mac Collections span accounts. See the Blanc Mail repository’s Collections owner decision of December 2 and its provider-specific Collection storage names.

### Collections and the reservation code, December 5, 2026

- “Folders and labels sort your mail. A Collection holds conversations you’ll come back to, like “Read on the flight”, and keeps them out of your Inbox until then. Give each one a color. On Mac, one Collection can hold mail from Gmail and Proton together.” Replaces the Collections chapter text above, for a Proton user’s folders and labels. Holding leaves the Inbox (Collections row above); Mac Collections span accounts (“One Collection across accounts” above).
- “Pick a name, then confirm it with a 6-digit code we email you. Reserving is free. We’ll hold your name until addresses open, and for 30 days after that while you claim it.” Reservation page lead. The Mail Worker’s reserve code (bnfy/blanc-mail `services/mail-worker/src/mailbox-codes.js`, six digits) and the existing hold period.
- “One more step: enter the code we emailed you.” and “We don’t hold your name until you enter the 6-digit code from our email. It can take a minute, and it may land in Spam or Junk. If our email says you already have a reservation, there’s no code to enter.” The form’s code step. A request whose code is never entered holds nothing and is deleted after a day (`reservations.js`); an email that already holds a name is sent which one instead of a code, and the page shows every visitor the same text so it never says which happened.

### Address heading and Proton forwarding, December 5, 2026

- “Your own address, encrypted where it’s stored.” Replaces the address band’s heading “A private mailbox of your own.”, which suggested end-to-end encryption Blanc doesn’t offer yet (owner’s December 5 positioning: claim only what’s true). Stored bodies and attachments are encrypted with a key made on the user’s device (“Encrypted mailbox storage” on the same band; existing Blanc encryption disclosure).
- “New mail still goes to Proton. You can keep reading it there. Automatic forwarding requires a paid Proton plan, and forwarding to Blanc turns off end-to-end encryption for mail to and from that Proton address.” Replaces the last sentence of the “What happens to my Proton address when I switch?” answer above. [Proton email forwarding](https://proton.me/support/email-forwarding): automatic forwarding comes with paid Proton Mail plans (forwarding single emails works on any plan), and forwarding to a non-Proton address disables end-to-end encryption for all mail to and from that address.

## Stories on iPhone · December 7, 2026

“Stories on iPhone” / “Flip through your newsletters.” / “Pick a cover in your Inbox, tap through the latest issues, and swipe up when you want to read the email.” Stories opens the feature chapters before Collections. The guide plays once and ends on the Inbox. Tapping a cover hands control to the visitor. The guide’s tap cues, timer and playback controls belong to the website.

The “iPhone preview” is the Debug build of `bnfy/blanc-mail` at `d45e57757a8b37a7e34054b211be82fe0d12c33a`, on iPhone 17 Pro in light appearance, with the sample address mira@inbox.day. Launch with `--fixture --fixture-stories-gallery -PhoneShowsStories YES`. The seven screen images are the Inbox, each of the first three Stories, and each original email opened through “Swipe up to read email”. The picker thumbnails crop the same fixture photographs. Source: `native/iPhone/Mailbox.swift`, `PhoneStoriesView.swift`, and `native/iPhoneUITests/PhoneStoriesFlowTests.swift`.

For the three email sheets, the capture mailbox supplies the same artwork as an HTTPS image in each sample newsletter. In the temporary gallery fixture, replace the `cid:` image source with `https://letters.example.test/photos/<contentID>.webp` and set its dimensions to 900 × 506. The simulator’s Debug image proxy on localhost serves the bundled `story-*.webp` bytes for those six URLs. The normal hosted reader renders each message; the website serves the resulting WebP screenshots locally.

| Publication | Subject | Excerpt |
| --- | --- | --- |
| Noodle Notes | The broth that took three days | Why the best bowls start the night before. |
| Weekend Atlas | Slow mornings on the coast | Three harbor towns that are better out of season. |
| Green Room | Five plants that forgive you | For windowsills, busy weeks and forgotten watering. |

“Back to Story” dismisses the email sheet. “Play tour”, “Pause”, “Resume” and “Replay tour” operate the guided sequence.

## The iPhone beta opens on TestFlight, December 7, 2026

The owner opened the public TestFlight beta of Blancmail: Private Email (App
Store Connect app 6843119623, external group "Public beta", public link capped
at 100 testers) and asked for it on the website. The hero's one primary action
becomes the beta; reserving and the waitlist stay as quiet links. The link is
`site/src/data/mail-iphone-beta.json`. The beta is free (the pricing section:
at least 30 days' notice before a paid plan). The TestFlight link's tester limit
and the Mail Worker's `IOS_BETA_CAP` still limit it to 100, but the owner chose
not to name the number (December 7, 2026); both are raised before they fill.
The page waited for Apple's beta review: #1893 was reverted the same day (#1899)
and comes back with this wording.

- “Now in beta on iPhone” Hero eyebrow; replaces “Coming to iPhone first”.
- “Join the iPhone beta on TestFlight and get your own Blanc address.” Page description, before the Proton sentence carried over from December 5.
- “Coming from Proton Mail? Get a name like {exampleAddress} in the iPhone beta today. It’s free and doesn’t touch your Proton account. When Blancmail comes to Mac, read Proton beside it, then bring your folders and labels over when you’re ready.” Replaces the December 5 hero lead: the name is now created in the app's Create an Address step rather than only reserved.
- “Join the beta on TestFlight” The hero's primary action and the closing's button, opening the public TestFlight link.
- “Free while Blancmail is in beta, on iPhone with {iphoneBeta.minimumOS} or later. Choose your address in the app.” The app's own words (its start screen); iOS 26 deployment target (`project-iphone.yml`); Create an Address.
- “Not ready yet? Reserve your address” Shown while `mail-reservations.json` says open; the reserve form is unchanged.
- “Waiting for the Mac? Join the waitlist” The waitlist form, now for the Mac app.
- “Join the iPhone beta.” Closing heading; replaces “Be among the first on iPhone.”
- “The beta is free, for iPhone with iOS 26 or later. The Mac app follows, for macOS 15 or later on an Apple Silicon or Intel Mac. Join the waitlist for an email when it’s ready.” Replaces the closing lead, which offered an email when each app was ready.
- “How do I join the iPhone beta?” and “On an iPhone with iOS 26 or later, open the TestFlight link on this page and install Blancmail. Then choose Create an Address. The beta is free.” New question (`mail-questions.mjs`).
- “To claim it in the iPhone beta, choose Create an Address in Blancmail, enter your name and use the email you reserved with as your backup email.” Replaces the reservation answer's last two sentences. A reserved name is created only when the sign-up's verified backup email equals the reservation email (bnfy/blanc-mail `services/mail-worker`, reservations honoured at sign-up).

## One plan, December 7, 2026

The owner made Blancmail one plan that always includes the mailbox: $5.99 a month or
$49.99 a year, with a $34.99 first year for people who reserved a name (bnfy/blanc-mail
`docs/superpowers/specs/2026-12-07-one-plan-pricing-design.md`). There is no app-only plan,
address add-on or Blanc Bundle for new customers. Prices come from `mail-commerce.mjs`, which
now holds only the `monthly` and `annual` products. Removed: “$10 more a year” and its
sentence, “14-day trial on your Mac. No payment card needed.” (the plan no longer sells the
Mac app; the Mac trial stays in the FAQ and the terms), the Blancmail + Address lines and the
Blanc Bundle upgrade line.

- “One Blanc address with 15 GB for mail and attachments”, “One custom domain with up to 10 addresses on it”, “10 hide-my-email aliases” and “Blancmail on iPhone and on the web, and on the Mac when it arrives, with your Gmail and Proton Mail accounts there”: what every plan includes, from the spec's §2.
- “Reserved a name? Your first year is $34.99, then $49.99/year.” The reservers' $15 discount on Annual, once (spec §2). Its code is emailed only to reservers and never appears on the site.
- “Claiming requires Blancmail at $49.99/year or $5.99/month. Reservers pay $34.99 for their first year.” and “See pricing”: the reservation form's pricing line, replacing the Blancmail + Address and Bundle prices and “Compare plans”.
- “At launch, Blancmail with your address and a 15 GB mailbox is $49.99/year or $5.99/month. If you reserved a name, your first year is $34.99.” The reservation page's aside, replacing the app-alone sentence.
- “I’m a Browser Patron. Is Blancmail included?” / “No. Blancmail is its own subscription, and Patron stays a way to support Blanc Browser. Patron and founding benefits apply to Browser, and its free features stay free. If you already have Blanc Bundle, it keeps renewing with everything it includes.” Replaces the Bundle question (id `mail-patron`, was `mail-bundle`). Existing Bundle subscriptions keep their benefits (spec §4).


## Minimal editorial redesign and comparison, December 8, 2026

Refined `/mail` into a minimal, high-contrast Apple-style editorial page on warm paper (`#FBF8F2`), crisp white (`#FFFFFF`), warm sandstone, and deep warm-espresso showcase stages, set in Allo, with scroll-triggered choreography and zero card-grid/pill-farm clutter: redesigned Hero featuring an oversized sunlit architectural stone portal (`hero-stone-stage.webp`) with adaptive Day/Night contrast switching, pointer-reactive 3D micro-tilt, unified wordmark/beta lockup, single-row hairline secondary bar, and interactive `Inbox` / `Welcome` screen toggle; unboxed full-bleed interactive Stories (`#features`); oversized 1260px Day/Night adaptive Collections & Spaces cross-dissolve (`MailOrganize.astro`); Your Address & Privacy (`#address`) featuring an oversized cinema key-and-stationery photograph (`private-key-mail.webp`) with scroll-scrubbed zoom, a monumental warm-sandstone domain morph (`mira@inbox.day` / `@blnc.day` / `@blancmail.me`), and a borderless 6-item hairline list with instant inline tap-to-copy sign-in code and expandable remote-images note; Coming to the Mac (`#mac`) featuring a scroll-driven 3-card convergence animation (`Gmail`, `Blancmail`, `Proton`), a borderless 6-item hairline list, and an optional platform availability drawer; a high-contrast warm-sandstone comparison bridge (`#compare-preview`) linking to the streamlined `/mail/compare` page (`docs/website-mail-compare-claims-2026-12-08.json`); an elevated crisp-white Pricing monolith on warm linen; curated Top-5 FAQ with zero-JS reveal for the rest; and a calm Closing CTA.

| Wording | Source and qualification |
| --- | --- |
| “Get a name like {exampleAddress} free in the iPhone beta—and bring Gmail and Proton Mail beside it when the Mac app arrives.” / “Free while Blancmail is in beta, for iPhone with {iphoneBeta.minimumOS} or later, and on the web at inbox.day.” | Tightened hero lead and caption; reflects live TestFlight beta (iOS 26+), `inbox.day` webmail, and upcoming Mac app with Gmail and Proton Mail. |
| “Choose Collections or Spaces” / “Set aside conversations you’ll come back to, like “Read on the flight”, and keep them out of your Inbox until then. Give each Collection a color—and on Mac, hold Gmail and Proton conversations together.” | `MailOrganize.astro` gliding-hairline Collections & Spaces cross-dissolve chapter. |
| “Choose a name at inbox.day, blnc.day or blancmail.me—yours on iPhone, in any browser at inbox.day, and on Mac when it arrives.” / “Reserve your address” | `#address` header and open typographic domain morph. |
| “15 GB, spam checks & remote images” / “Each address includes 15 GB of storage for messages and attachments, with spam and phishing checks before mail reaches your inbox.” / “How remote images work” | Quiet hairline address & privacy list with candid expandable remote-images note. |
| “Safe to read. Clean to send.” / “Opening mail can’t run sender JavaScript, attached photos lose GPS details, and Blanc adds no tracking pixels.” / “Snooze, Undo Send & drafts” / “Snoozed mail returns on schedule even while your iPhone is off, Undo Send takes messages back in the moment, and drafts pick up right where you left off.” | Quiet hairline craft facts (`MailHTMLSanitizer`, `MailImageMetadataScrubber`, server-side Snooze, Undo Send, `PhoneOutbox`). |
| “Bring Gmail and Proton Mail with you.” / “Start with your Blanc address in the iPhone beta today. When the Mac app arrives, read Gmail and Proton beside it in one inbox—without touching the originals.” | `#mac` header with scroll-driven 3-card account convergence animation (no Mac app screenshots). |
| “Move from Proton” / “Preview what fits, then copy your messages, folders and labels from a paid Proton plan via Bridge—pausing anytime.” / “Gmail and Proton Mail” / “Read Gmail and Proton beside your Blanc address in one calm inbox, each with its own color.” / “One Collection across accounts” / “File a Proton flight confirmation and a Gmail hotel booking into one Trip Collection.” / “Rules that read like sentences” / “Write plain-language rules like “When a message is from northwind.example, label it receipts” and preview past matches first.” / “Ghost Mode” / “Keep sensitive threads off screen behind Touch ID or your password, locked again on a timer.” / “Templates, signatures & Send Later” / “Save replies and signatures that sync to iPhone, and write now to send later.” | Quiet hairline list of the six Mac additions. |
| “Compare what’s on iPhone, Web and Mac” / “iPhone · Free beta” / “Web · inbox.day” / “Mac · Coming next” / “Everything in the iPhone beta is free today, with at least 30 days’ notice before paid plans open.” / “Blancmail capabilities across iPhone beta, inbox.day webmail and Mac” | On-demand hairline platform availability table (`mail-features.mjs`). |
| “Switching from somewhere else?” / “See Blancmail side by side with Proton Mail, Gmail, Apple Mail & iCloud+, Mimestream, Spark, HEY and Superhuman—backed by first-party sources.” / “Compare all 8 side by side” / “Or jump straight to:” / “First-party sources checked December 8, 2026, including where other services are ahead.” | Quiet editorial bridge linking to `/mail/compare` and `/mail/compare?vs=<id>`. |
| “Every plan includes” / “For help, email support@blanc.day, or browse all Mail support answers.” / “Try Blancmail on iPhone.” / “Or reserve your address for launch” / “Free for iPhone with iOS 26 or later. The Mac app follows for macOS 15 or later on Apple Silicon or Intel Macs.” / “Report a bug” | Editorial hairline pricing label, curated Top-5 FAQ support link, and calm closing copy. |

## The letter with the app inside, December 9, 2026

The owner chose a new direction for `/mail` from design mock-ups (“I like a mix
of A & B”: A, the page as a letter; B, the app does the talking), and built it
after reviewing the mock-up section by section (“Yes, build it”). It replaces
the December 8 editorial page above: the stone portal, the domain morph, the
convergence cards, the Stories tour, the Collections and Spaces switch and the
platform drawer are gone, with `MailOrganize.astro`, `MailStories.astro`,
`mail-editorial.css/js`, `mail-stories.css/js`, `mail-features.mjs`, the two
`/mail/art/` images and the Stories tour's covers, issues and emails.

Owner decisions, December 9, 2026:

1. **White ground and a closer look.** “Let's try the white bg of B, Look
   closer, Type and colour.”
2. **No serif, no letter in the hero.** “There should be no serif fonts used
   on this page. I also don't like the design of the letter in the hero.” The
   hero shows two iPhone captures on a sand tray.
3. **“Rise and shine. It's inbox.day.”** The headline, picked from a set that
   plays on the inbox.day ending. **Website only**: the apps and the page's
   share card keep “A better place for your mail.”
4. **The site's headline styling.** “I prefer the bolder/sharper headline
   styling of the current site”: Allo Black at ROND 10, as above.
5. **Sunrise gold, not copper.** “I don't like the copper accent color”; the
   owner chose “Brighter Sunrise gold”, `#BD8332`, sampled from the wordmark's
   brushed-metal Sunrise (`--mail-sunrise` in `mail-brand.css`). At 3.25:1 on
   white it is used on large text only: “inbox.day” in the headline and the
   first address ending. (Superseded by 17 and 18.)
6. **The Sunrise in the bar.** “The header needs sunrise mark in front of
   wordmark.” The Mail bar shows the site's Sunrise mark
   (`/lockup/sunrise-mark-256.webp`) before the lettering, reversing the
   December 4 lettering-alone bar.
7. **A simplified comparison.** “Can we add a simplified competitor analysis
   chart to the home page? Gemini made a very dense one.” Six rows, Blancmail
   beside the four services that also give you a mailbox
   (`mail-compare-summary.mjs`; each cell shortens the `/mail/compare` cell
   it names, which carries the sources).
8. **Simpler pricing.** “Pricing section needs to be even simpler/clearer,
   perhaps more visual”: free now, then the plan after at least 30 days'
   notice, with what's included beneath.
9. **Spaces and Stories in one capture.** “We need a more inclusive
   screenshot that allows callouts for Spaces/Stories so we can combine two
   sections into one.” “Look closer.” annotates one Inbox capture
   (`/mail/stories/shelf.webp`, the December 7 Stories capture) with five
   callouts placed on what they name (“Look closer section labels aren't
   pointing to relevant things”). On narrow screens the dots are numbered and
   the notes follow the capture.
10. **A contrasting FAQ.** “Add contrasting FAQ section above footer”: the
    one dark band (Champagne's dark paper since 18, a ground colour, not gold), with the six
    questions people ask first; the rest stay on `/support`.

11. **One bar.** “No i don't want stacked navbars anymore. Needs to be one
    clean bar”: the Mail pages show no site header (it keeps only its skip
    link there); the Mail bar is the one bar, at the top.
12. **The mock-up's bar.** “Need to have cleaner styling like the nav bar in
    the mockup”: white, no glass and no shadow, the Sunrise and the lettering
    at the left, 15px ink links at the right on the page's measure; a hairline
    shows only once the page scrolls under it.
13. **A way back to the Browser.** “Hide the Blanc Browser nav items on the
    Blancmail pages, but give a way for users to get back to the browser
    links”: a Blanc Browser button beside Join opened Blanc Browser home,
    Features, Download, Privacy & Security and Support. Superseded by 13a.
13a. **Three links.** “simplify header nav even more” (December 9, 2026):
    the bar keeps only Compare, Pricing and FAQ and Join the beta; The app,
    Your address, Mac and the Blanc Browser button are gone. The links
    stand in the bar down to 601px and move behind ≡ at 600px.
13c. **Everything in Blancmail.** “the current Blancmail page does a better
    job listing all the features … Should we add a new section that elegantly
    lists all the features in one spot?”, then the card grid (December 9,
    2026): sixteen cards between the Mac section and How it compares, eleven
    in the iPhone beta and five the Mac app adds, marked Mac (and “with the
    Mac app” for screen readers). It brings back what the redesign had
    dropped: Ghost Mode, rules, templates and Send Later, no tracking,
    scripts blocked and image loading. Icons are the apps' Hairline glyphs
    (MIT), in site/src/data/hairline-icons.mjs; four across, three under
    1100px and two under 760px. On phones (560px and narrower; owner, December
    9, 2026: “more mobile-friendly … to reduce scrolling”, then two-column
    tiles) each card folds to its icon and name, two across, and a tap opens
    its line; the section runs about 1,200px on a 390px phone, down from about
    2,300px. Each card is a details element, open on wider screens and
    without script.
13b. **A Blancmail footer.** “is it odd that the page footer is the Browser
    sitemap primarily?”, then “Yes, build it” (December 9, 2026): /mail and
    the pages under it end on MailFooter.astro, with the site footer's band
    and grid but Blancmail first: the Sunrise and lettering with “A better
    place for your mail.”; Blancmail (Join the beta, Reserve your address,
    Compare, Pricing, Mac app); Help (FAQ, Support, Contact); and From Blanc
    (Blanc Browser, About Blanc), now the way back to the Browser. Its legal
    links are Blancmail's own Privacy Policy and Terms (the site footer sent
    Mail readers to the Browser's), it follows Blanc on X, Instagram and
    Threads, and it has no newsletter form, which is the Browser's.
14. **Join the beta.** “The CTA in header can be joining the beta instead of
    waitlist”: the bar's Join opens the TestFlight beta. The Mac waitlist
    stays in the Mac section.
15. **No live chat.** “Remove Live Chat option from website”: the Crisp chat
    button and the Support page's Live chat row are gone site-wide, with
    Crisp's hosts in `_headers` and its flow in
    `security/network-data-inventory.json`. The privacy policy says when it
    ended and how to ask for an earlier conversation's deletion.
16. **Day and night.** “Redesign the hero to include the iOS and macOS
    interfaces”; the owner picked option C from three mock-ups. The headline
    stands beside its lead, then a stone band the width of the window holds
    the dark Mac in the centre, with the light iPhone Inbox in front on the
    left and the dark Mailboxes on the right. This replaces decision 2's sand
    tray. Before the captures, Mira's sample account changed (“Spaces and
    collapsed rail on Mac”, “Same inbox on both”, “Fixed clock times”, “Gmail
    and Proton beside it”, “New, more varied emails”): Blancmail's
    `MiraSampleMail`, and AGENTS.md's demo corpus paragraph there.
17. **No gold in the headline.** A retro contour-line gold for “inbox.day”
    was mocked up and chosen, then dropped (“ditch the gold/retro”); the owner
    then chose “Plain ink, no gold”. The whole headline is one ink. This
    changes decision 5: gold text is now only the first address ending.
18. **Champagne.** “Use champagne theme tokens from the app on website”:
    every Mail page draws its colours from the apps' default theme,
    Champagne (`--champagne-*` in `mail-brand.css`, copied from
    `champagnePalette` in Blancmail's `MailThemeTokens.swift`, which the
    inbox.day webmail mirrors). The page is Champagne paper `#FDFCF9`, the
    band its canvas `#F5EFE1`, text its ink and secondary, the questions band
    and the reserve page its dark set, and gold its accent `#825E16`, which
    replaces the Sunrise `#BD8332` of decision 5. Buttons keep Champagne ink
    rather than the apps' gold primary control, since gold is never a ground
    here (“no gold backgrounds”); the reserve page's gilt became Champagne's
    flat dark accent.

`/mail#download` (the reservation banner's link) is the signed-off close,
which carries the TestFlight button.

| Wording | Source and qualification |
| --- | --- |
| “Blancmail — Rise and shine. It’s inbox.day.” | Page title. Decision 3. |
| “Join the Blancmail iPhone beta on TestFlight for a free @inbox.day address, see Stories, Spaces and privacy up close, and compare Blancmail side by side.” | Meta description, reworded for what the page now shows. |
| “Rise and shine. It’s inbox.day.” | Headline. Decision 3; “inbox.day” is the default ending in `mail-reservations.json`. |
| “The app” / “Your address” / “Mac” / “Compare” / “Pricing” / “FAQ” | The Mail bar's links. |
| “Join the beta” / “Blanc Browser” / “Blanc Browser home” / “Features” / “Download” / “Privacy & Security” / “Support” | The Mail bar's call to action (decision 14) and its way back to the Browser (decision 13). |
| “Look closer.” / “The Inbox as it looks in the iPhone beta today.” | The capture is mira@inbox.day's sample Inbox in a Debug build (December 7 record above), unedited. |
| “Spaces” / “Work in one Space, home in another. A Space is a saved set of your accounts and Collections; switch to see just the mail that belongs there.” | The December 4 Spaces lines in one note. The capture's Space switcher shows the Studio Space. |
| “Sign-in codes, ready to copy” / “When an email carries a sign-in code, it’s one tap away in your Inbox and the reader.” | Unchanged from December 4 (`PhoneSignInCode.swift`). |
| “Attachments in the row” / “The PDF someone sent sits right under their message.” | The Inbox row's attachment chip, as the capture shows (“Print proofs”). |
| “Newsletters as Stories” / “Pick a cover above your Inbox, tap through the latest issues, and swipe up to read the email.” | The December 7 Stories line, placed for this capture: the shelf sits above the Inbox. |
| “Write from anywhere” / “The compose button floats over your Inbox, and Undo Send takes a message back in the moment.” | The floating compose button in the capture; Undo Send as recorded December 4 (`ComposeView.swift`, `PhoneOutbox.swift`). |
| “Encrypted mailbox storage” / “Your iPhone creates the key that protects stored message bodies and attachments. Blanc’s server can read mail when it receives or sends it.” | The December 4 line for the iPhone the page offers today; the headers sentence stays in the FAQ answer below. |
| “Your password stays on your device” / “It unlocks your mail key on your iPhone. Blanc gets a separate sign-in credential.” | The November 17 line, shortened. |
| “15 GB, with spam checks” / “Room for messages and attachments, with spam and phishing checks before mail reaches your inbox.” | The 15 GB and spam-check lines, joined. |
| “Photos without their location” / “Attached photos lose their GPS details before they’re sent.” | The November 12 geotag line, shortened (`MailAttachmentPipeline`). |
| “Snooze that keeps its word” / “Snoozed mail returns on schedule even while your iPhone is off.” | The December 4 Snooze line; the server wakes the conversation. |
| “Then Blancmail comes to your Mac.” / “When the Mac app arrives, for macOS 15 or later, read Gmail and Proton beside your Blanc address in one inbox—without touching the originals.” / “Join the Mac waitlist” | Decision 7 of December 4; macOS 15 minimum as in the FAQ and terms. The waitlist form is unchanged. |
| “Gmail and Proton Mail” / “Each in its own color, in one calm inbox.” | The December 8 line, shortened. “Move from Proton” and “One Collection across accounts” keep their December 8 wording. |
| “How it compares.” / “Blancmail beside four services that also give you a mailbox. Apps that bring none of their own, like Mimestream, Spark and Superhuman, are in the full comparison.” / “See all eight, with every source” | Decision 7. The full comparison is `/mail/compare`. |
| “Price” / “Ads” / “Stored mail locked with your own key” / “Your own domain” / “Hide-my-email aliases” / “Built-in AI” | Row names, shortened from `mail-compare.json`'s rows `price`, `ads-outgoing`, `encryption`, `custom-domain`, `aliases` and `ai`. |
| “$49.99 a year, planned; free in the beta” / “$47.88 a year” / “Free; your own domain needs Workspace” / “From $0.99 a month” / “$99 a year” / “None” / “On free Gmail” / “None stated” / “Yes, a key made on your iPhone” / “Yes, zero-access storage” / “Only on some Workspace plans” / “No, Apple holds the keys” / “No, HEY holds the keys” / “1 included” / “1 on Mail Plus” / “Workspace only” / “Up to 5” / “Separate plan” / “10 included” / “10 on Mail Plus” / “Not stated” / “Included” / “None, by choice” / “Scribe, optional” / “Gemini” / “Apple Intelligence” / “AI agents” | Each shortens the same cell of `mail-compare.json`, sources there (checked December 8, 2026). “Not stated” is its `notStated`. |
| “Checked {date}. Blancmail’s prices are planned and purchases aren’t open yet. Blanc’s server can read mail when it receives or sends it.” | The date is `mail-compare.json`'s `checked`. |
| “Now, in the iPhone beta” / “Free” / “Everything below, while the beta runs.” / “At least 30 days’ notice” / “After the beta” / “a year” / “or $5.99 a month · reserved an address? $34.99 the first year” | Decision 8. The One plan record of December 7; prices from `mail-commerce.mjs`. |
| “15 GB” / “for your Blanc address, with spam checks” / “1 domain” / “of your own, with up to 10 addresses on it” / “10 aliases” / “hide-my-email addresses, included” / “Planned pricing; purchases aren’t open yet.” | What the plan includes (December 7), shortened. |
| “Questions, answered.” / “More on accounts, updates and uninstalling on the Support page, or write to support@blanc.day.” | Decision 10. The Support page's Mail tab holds every question and the accounts, uninstalling and updates topics (`mail-questions.mjs`). |
| “Yours,” / “Join the beta on TestFlight” / “Reserve your address” / “Privacy” / “Terms” | The signed-off close and its links. |

## Everything in Blancmail, December 9, 2026

Decision 13c. Each card's line shortens a sentence an earlier ledger already
holds; the source column names it.

| Text | Source |
| --- | --- |
| “The whole app in one place. Cards marked Mac arrive with the Mac app; the rest are in the iPhone beta today.” / “Tap one to read more.” | The section's aside; the hint shows only on phones once the cards fold into tiles. |
| “Newsletters as Stories” / “Pick a cover above your Inbox and tap through the latest issues.” | The December 7 Stories line, its last clause dropped. |
| “Spaces” / “Work in one Space, home in another, each with its own accounts and Collections.” | The Spaces chapter (decision 5), with what each Space holds. |
| “Collections” / “A place for mail that can wait, right beside your Inbox.” | The Collections chapter line. |
| “Sign-in codes, ready to copy” / “One tap away in your Inbox and the reader.” | The December 4 line, shortened (`PhoneSignInCode.swift`). |
| “Snooze” / “Mail comes back on time, even while your iPhone is off.” | The Snooze line: the server wakes the conversation (`native/iPhone/README.md`). |
| “Undo Send” / “Take a message back in the moment after you send it.” | The Undo Send line, its question dropped (`PhoneOutbox.swift`). |
| “Encrypted mailbox storage” / “Your iPhone makes the key that protects stored message bodies and attachments.” | The December 4 line; the server-reading sentence stays in How it compares and the FAQ. |
| “Read with scripts blocked” / “Opening a message can’t run the sender’s JavaScript.” | The details line on sender JavaScript (`MailHTMLSanitizer`, JavaScript off in the reader). |
| “Blanc adds no tracking” / “No tracking pixels, counted links or read-receipt requests on the mail you send.” | The November 12 sending line, shortened (`PhoneMIME.swift`). |
| “Choose when images load” / “Turn off remote images in Settings, so a sender can’t see when you opened their mail.” | The remote-images line: they load by default and Settings turns them off (`PrivacySettingsPane.swift`). |
| “Photos without geotags” / “Attached photos lose their GPS location and camera details before they go out.” | The November 12 photo line (`MailImageMetadataScrubber`). |
| “Gmail and Proton Mail” / “Each in its own color, beside your Blanc address in one inbox.” / “, with the Mac app” | The accounts line (decision 3, Mac only). The suffix follows each Mac card's title for screen readers, in place of the visible Mac tag. |
| “Move from Proton” / “Copy your messages, folders and labels from a paid Proton plan, and pause anytime.” | The December 8 switcher line, without “Preview what fits”. Mac only. |
| “Rules that read like sentences” / “When a message is from northwind.example, label it receipts.” | The rule example recorded in Mail `AGENTS.md`. Mac only. |
| “Ghost Mode” / “Hide a conversation, then unlock it with Touch ID or your password.” | The November 12 line, shortened. Mac only. |
| “Templates and Send Later” / “Save the replies you send often, add a signature, and write now to send later.” | The templates line (`5e9777d1`, #19). Mac only. |

## Private email and the Mac, December 9, 2026

Owner, December 9, 2026: “redesign encryption and Mac sections. we're also not
using the "private email" keywords or custom domain language yet on site”, then
the message path diagram for encryption and the accounts merge drawing for the
Mac. End-to-end encryption has shipped (iPhone 1.1 and later, the beta's
builds; webmail), so the page now says so, which bnfy/blanc-mail `AGENTS.md`
(“until end-to-end encryption between Blanc users ships, no page says or
implies it, and "private" alone counts as implying it”) allows from here on.
Sources: bnfy/blanc-mail `docs/superpowers/specs/2026-12-05-end-to-end-encryption-design.md`
(OpenPGP, automatic, real subject inside and `...` outside between Blanc
users, outside keys found through WKD by `services/mail-worker/src/key-directory.js`);
`AGENTS.md` › Hide-my-email aliases and custom domains (aliases on
`blncmail.com`, up to 10, on or off, no end-to-end encryption from an alias;
a custom domain is for paid plans only, enforced by `paid()` in
`services/mail-worker/src/custom-domains.js`, with up to 10 addresses); the
iPhone's Settings › Addresses (`PhoneAddressesSettings.swift`). The beta
mailbox's 1 GB is in the Mail terms.

| Text | Source |
| --- | --- |
| “Blancmail: Private Email — Rise and shine. It’s inbox.day.” / “Private email with end-to-end encryption, a free @inbox.day address in the iPhone beta, hide-my-email aliases and, with the plan, your own custom domain. Compare Blancmail side by side.” | Page title and description. “Blancmail: Private Email” is the App Store name. |
| “Private email, end-to-end encrypted.” / “Mail between Blanc addresses is encrypted on your iPhone or in your browser before it leaves, and opened only by the people you write to. There’s no switch to turn on.” | The design's decisions 1 and 3; the iPhone and webmail encrypt. |
| “One message from Mira, to three people.” / “From ” / “To ” | The diagram's caption and its screen-reader words. |
| “One email sent” / “Replay” | Under Mira's letter (owner, December 9, 2026: email, not letter), and the button that draws the paths again (bnfy/blanc#1916: the owner kept the ink-and-wash drawings in place of the diagram, December 9, 2026). The drawings carry no claim and have empty alt text; the rows say it all. |
| “mira@inbox.day” / “mira@blnc.day and mira@blancmail.me reach you too.” | The address card (owner, December 9, 2026: nobody picks an ending, so it names one). Sign-up makes the address at inbox.day only (bnfy/blanc-mail `native/iPhone/PhoneSignupFlow.swift`, `services/mail-worker/src/ios-beta.js`), and every mailbox answers to its name on the other endings (`services/mail-worker/src/mailbox-aliases.js`, spec 2026-11-23-hosted-address-aliases). Replaces the three endings set large with @inbox.day in gold. |
| “End-to-end encrypted” / “Sam’s message body is encrypted. The subject stays visible because the message also goes outside Blanc.” | The outer subject is `...` only when everyone on the message uses Blanc (`plan.allBlanc` in bnfy/blanc-mail `native/JMAPMailKit/EndToEndCopies.swift`, webmail's `e2e-plan.ts`); this message also goes to Lee and Ana, so every copy keeps its subject. |
| “With the key Proton publishes for Lee, found automatically.” | The key directory fetches outside keys through WKD. |
| “Standard email” / “No published key, so it goes the usual way, readable by the servers it passes through.” | No key, no end-to-end encryption. |
| “Your address” / “Free in the iPhone beta, and in any browser at inbox.day.” | The beta and the webmail. |
| “Hide-my-email aliases” / “Up to 10, each on or off, so a store never learns your real address. Mail you send from an alias isn’t end-to-end encrypted.” | `AGENTS.md`, aliases. The example `maple.harbor.4821@blncmail.com` has the `word.word.NNNN` form. |
| “Your own domain” / “With the plan” / “Bring a custom domain with up to 10 addresses on it, when purchases open.” | Paid plans only. The example is `mira@yourname.com`. |
| “Everything in your mailbox is also stored encrypted with a key made on your iPhone, and your password never leaves your device. Blanc’s server can read mail without end-to-end encryption as it arrives or is sent.” | The December 4 storage and password lines, joined. |
| “Three accounts, mira@inbox.day, Gmail and Proton Mail, each in its own color, flowing into one inbox” / “Inbox” / “The Public Domain Review” / “Talking gloves” / “Northwind Hotels” / “Your booking” / “Lee” / “Flight details” | The Mac drawing, in the apps' first three account colours (`MailAccountPalette`); the rows echo the hero's newsletter and the Trip Collection example. |
| “End-to-end encryption” / “Automatic between Blanc addresses and to anyone who publishes a key. The subject line too, when everyone on the message uses Blanc.” | Everything card, from the design, with the subject scoped as in the diagram. |
| “Hide-my-email aliases” / “Up to 10 addresses that keep your real one private, each on or off.” | Everything card. |
| “Webmail at inbox.day” / “Read and write from any browser, end-to-end encryption included.” | Everything card; webmail encryption shipped as #650. |
| “Your own domain” / “A custom domain with up to 10 addresses on it.” / “Plan” / “, with the plan” | Everything card, tagged Plan. |
| “The whole app in one place. Cards marked Mac arrive with the Mac app and Plan with the paid plan; the rest are in the beta today.” | The section's aside, with the Plan tag. |
| “Your address and aliases, with 1 GB, while the beta runs.” | Replaces “Everything below, while the beta runs.”, which promised the domain and 15 GB to the beta. |
| “Checked {date}. Blancmail’s prices are planned and purchases aren’t open yet. Blanc’s server can read mail without end-to-end encryption when it receives or sends it.” | The comparison's foot, narrowed to mail without end-to-end encryption. |

The two FAQ answers on encryption, the /mail/compare encryption note and
platform line, and `mail-compare.json`'s Blancmail encryption and alias cells
now say the same: end to end between Blanc addresses and to published keys,
storage encryption for everything, and the server reading only mail without
end-to-end encryption; subjects are no longer listed among what stays visible.

| Text | Source |
| --- | --- |
| “End-to-end encryption” / “Between Blanc addresses, and to published keys” / “Between Proton users” / “Only on some Workspace plans” / “No” | A row of the short comparison, shortened from `mail-compare.json`'s `encryption` cells (Proton: automatic between Proton users; Gmail: S/MIME and Client-Side Encryption on select Workspace plans; iCloud+ and HEY: not end-to-end encrypted, by their own statements). |

Code review, December 9, 2026: the Proton FAQ answer and the /mail/compare note
now claim only Blancmail's direction (it encrypts to Proton addresses with the
keys Proton publishes); nothing cited shows Proton looking up Blanc's keys.

Correction, December 9, 2026 (bnfy/blanc#1910): Sam's caption said the
subject was hidden, but the diagram's message also goes to Proton and Gmail,
and the apps and webmail hide the subject only when everyone on a message uses
Blanc. Sam's caption, the Everything card, the encryption FAQ answer, the
/mail/compare note and `mail-compare.json`'s Blancmail encryption cell now give
that rule.

### The address cards, December 9, 2026

The owner asked the three address cards for “refinement and more pop”. The
free address now leads on a dark Champagne-ink card across both rows, its
three endings set large with @inbox.day in the dark theme's gold (large text
only, never a ground). The aliases card shows an alias list as the apps draw
it, one switch on and one off, and the domain card shows the address in a
field with a caret that blinks four times and then holds (steady under Reduce Motion). The fine print gains
the file-lock icon. No sentence changed.

| Text | Source |
| --- | --- |
| “maple.harbor.4821@blncmail.com” (on) / “quiet.fern.1207@blncmail.com” (off) | Example aliases in the apps' word.word.number@blncmail.com form; the second is from the iPhone app's Addresses sample data. |
| “mira@yourname.com” | Unchanged; now in a field. |

### The waitlist label, December 9, 2026

| Text | Source |
| --- | --- |
| “Get an email when Blancmail for Mac is ready” | Owner, December 9, 2026: the waitlist sits in the Mac section and is for the Mac app; replaces “Get an email when Blancmail is ready”. |
| “Your Blancmail address” | Owner, December 9, 2026: the free address card's heading; replaces “Your address”. |

### Feature card hover, December 9, 2026

The owner asked for hover microinteractions in Everything in Blancmail. With
a mouse, a card lifts onto white with a soft shadow and its icon acts out the
feature (the alarm rings, Undo turns back, the key turns, the eye blinks, the
pin drops, the ghost fades; other icons tip). Reduce Motion keeps only the
colour change, and touch screens keep the tap-to-open tiles. No text changed.

### Comparison table hover, December 9, 2026

The owner asked for hover microinteractions in the short comparison, then
turned down the first take (row and column tints, an ink bar and an outlined
cell) for a soft row only. With a mouse, the row under the pointer takes a
faint warm tint and its words go to full ink; Blancmail's cell in that row
deepens its own tint. Colour only, so nothing moves under Reduce Motion. No
text changed.

### iPhone beta feedback, December 14, 2026

“Already in the beta? Take the two-minute survey.” appears under the
TestFlight details. “Beta survey” also appears in the signoff. Both links go
to /mail/beta-survey, served by the dedicated Worker in bnfy/blancmail.
The survey asks four to eight questions depending on the answers. It is
separate from the closed feature survey at /mail/survey.

### Proton accounts are a preview, December 15, 2026

The owner put live Proton accounts into customer Mac builds, labelled a preview
in the app's Add an Account sheet ("Preview · Through Proton Mail Bridge",
macOS 15 and later; bnfy/blancmail#836). The two Mac lines about Gmail and
Proton Mail say so.

| Sentence | Source |
| --- | --- |
| “Each in its own color, in one calm inbox. Proton Mail is a preview and connects through Proton Mail Bridge on a paid Proton plan.” | The Mac point, with the preview and Bridge's paid-plan requirement. |
| “Each in its own color, beside your Blanc address in one inbox. Proton Mail is a preview, through Proton Mail Bridge.” | The Everything in Blancmail card, with the preview. |

### Public checkout, December 16, 2026

The owner opened subscriptions to everyone. The pricing section links the
Polar checkout links for Blancmail — Annual and Blancmail — Monthly (discount
codes allowed, so reservers can enter the code they were emailed). The Mac validator accepts
any license key carrying the Blancmail benefit, so keys from these links unlock
the app.

| Sentence | Source |
| --- | --- |
| “Polar, the merchant of record, handles payment, tax and invoices, and emails your license key. Reserved a name? Enter the code we emailed you at checkout.” | The pricing fine print once checkout is open; Polar is the merchant of record and emails the key. |
| “$49.99 a year; free in the beta” | The short comparison's Blancmail price, no longer planned. |

### The Mac download, December 17, 2026

The owner opened the Mac download to everyone. /mail links the notarized
archive of the current release (`site/src/data/mail-mac-release.json`, the same
file Sparkle's appcast serves) in the hero, the Mac section and the signoff.
The Mac section's waitlist form gives way to the download. People already on
the waitlist were promised an email when the Mac app is ready; that email is
still to be sent.

| Sentence | Source |
| --- | --- |
| “free in the iPhone beta—and bring Gmail and Proton Mail beside it in Blancmail for Mac.” | The hero lead, now that the Mac app is out. |
| “Download for Mac” | The download link in the hero, the Mac section and the signoff. |
| “Blancmail on your Mac.” | The Mac section heading, no longer a promise. |
| “On macOS 15 or later, read Gmail and Proton beside your Blanc address in one inbox—without touching the originals.” | The Mac section lead; macOS 15 is the release's minimum system version. |
| “Version 1.0.12, for macOS 15 or later. A 14-day trial, no card needed; then a Blancmail license.” | The note under the download; the trial is `MailLicense.trialDuration`. |
| “The Mac app starts with a 14-day trial.” | The hero note. |
| “Cards marked Mac are in the Mac app and Plan come with the subscription; the rest are in the iPhone beta today.” | The Everything aside. |

Two FAQ answers still promised the Mac app; they now describe it:

| Sentence | Source |
| --- | --- |
| “In the Mac app, Move from Proton copies mail into your Blanc mailbox through Proton Mail Bridge on your Mac.” | The `mail-proton-switch` answer. |
| “In the Mac app, you can connect a Gmail account, or a Proton Mail account through Proton Mail Bridge on a paid Proton plan (a preview), or keep using a Blanc address on its own.” | The `mail-new-address` answer. |


## December 17, 2026 · Postage

The owner selected the postage concept with Mac download first on desktop
and the free iPhone beta first on phones. The owner chose “Look forward to the mail.”
for the headline and kept the introduction from the supplied reference.
The same tagline appears in the shared Mail footer, the roadmap and the
share card. The card says “In beta on Mac and iPhone” and the roadmap says
“Look forward to the mail. Try the beta on Mac or iPhone with your own Blanc address.”

| Copy | Basis |
| --- | --- |
| Look forward to the mail. Beautiful email for Mac and iPhone. A private address of your own, and a little more room for the messages that matter. | Editorial introduction. The address is optional for the Mac app. |
| An inbox that fits your day. Keep work in one Space and home in another. Switch between them, or bring your accounts together to file a flight and a hotel booking in the same Trip Collection. | Spaces and Collections from the overview above. Trip is an example. |
| Something worth opening. Pick a cover above your inbox to read a newsletter as a Story. When you’re in a hurry, copy a sign-in code or open a PDF right from the message list. | The iPhone shelf capture shows Stories, a code and a PDF attachment. |
| An address of your own. Choose a name at inbox.day and read your mail on Mac, iPhone or the web. Share a different alias with each shop and turn it off when you’re done. Open webmail at mail.inbox.day | Hosted address, webmail and alias rows of the comparison ledger. Webmail moved to mail.inbox.day on December 19, 2026. The root domain still points to the website. |
| A key made on your device protects stored message bodies and attachments. Block remote images or load them through the Blanc image proxy. Mail between Blanc addresses is end-to-end encrypted. Messages sent from an alias use standard email. | Privacy sections on Blancmail addresses and remote images, with the alias exception stated beside the address action. |
| Connect Gmail or try the Proton Mail preview with Proton Mail Bridge on a paid Proton plan. Each in its own color, beside your Blanc address in one inbox. Proton Mail is a preview through Bridge on a paid Proton plan. Copy your messages, folders and labels from a paid Proton plan, and pause anytime. | The Mac section and provider entries above. The Proton preview needs Bridge. |
| Your address included. Start with 14 days on Mac, no card required. The iPhone beta includes a free 1 GB mailbox. You’ll get at least 30 days’ notice before the beta ends. The iPhone beta uses your Blanc address. | Trial and beta answers in mail-questions.mjs, OS minimums from the iPhone beta and Mac manifests. |
| 15 GB of mail storage, 1 custom domain with up to 10 addresses and 10 aliases to keep your address private. | Existing paid-plan allowances in the December one-plan update. Prices and reservation discount use mail-commerce.mjs. |
| Already testing on iPhone? | Invitation to the beta survey. |

Local development only, where the price actions stay on the page.
“Annual plan selected. Checkout is disabled in this preview.”
“Monthly plan selected. Checkout is disabled in this preview.”

## December 17, 2026 · Mac beta

The owner confirmed that both apps are in beta. Use “Download Mac beta”
without a separate badge. The trial note and Mac version line identify the beta.
The link still uses the signed Mac download in `mail-mac-release.json`. The trial terms
in `mail-questions.mjs` and the iPhone TestFlight offer remain distinct.

> Try the Mac beta free for 14 days. No credit card required. The iPhone beta includes a free 1 GB mailbox. You’ll get at least 30 days’ notice before the iPhone beta ends.

## December 17, 2026 · Pricing stamps

Both stamps offer the same Blancmail subscription. The swallow links to annual billing and the lighthouse to monthly billing. The links use the existing checkout switch and stay local in development.

| Pricing copy | Evidence and scope |
| --- | --- |
| One plan. All of Blancmail. Your own email address on Mac, iPhone and the web. | Verified against the shared Mail and Address benefits in `mail-commerce.mjs` and the hosted address row of the December 17 comparison. |
| 15 GB of mail storage. 10 aliases to hide your address. 1 custom domain for up to 10 addresses. | Verified paid allowances from the one-plan update and the storage, aliases and domain rows in `mail-compare.json`. |
| $49.99 per year. $5.99 per month. Save 30% compared with 12 monthly payments. | Verified using regular prices in `mail-commerce.mjs`. Twelve monthly payments total $71.88. The stamp rounds the percentage down. |
| Reserved a name? Use your emailed code to pay $34.99 for the first year. | Qualified by the once-only $15 annual discount in `reserverFirstYearPrice()`. |
| Try the Mac beta free for 14 days. No credit card required. The free iPhone beta includes a 1 GB mailbox. We’ll give you at least 30 days’ notice before it ends. | Verified in the Mac beta record above and the iPhone beta section of `site/src/pages/mail/terms.astro`. |
| Polar handles payment, taxes and invoices. Your license key arrives by email. | Verified in the December 16 checkout record above. |

## December 18, 2026 · Vacation Mode

Keep “Feature preview · Mac and iPhone” visible in every state. The Mac beta
offered on this page, 1.0.14 (bnfy/blanc-mail `d2efea01`), predates Vacation
Mode (`e2dbebf0`). The preview describes the native design at `79141c62`. It
makes no availability claim for the downloads or the webmail.

| Preview copy | Evidence and scope in bnfy/blanc-mail |
| --- | --- |
| **Vacation Mode** · Put work mail away and keep your boarding pass within reach. | Illustrative scenario. The booking is in a personal account outside the selected work accounts. See `docs/VACATION_MODE.md`. |
| Before you go. Choose accounts or a whole Space. Set one schedule for Mac and iPhone, with optional automatic replies for Gmail and Blancmail. | Qualified preview. `native/SharedUI/VacationMode.swift` copies current Space members and offers replies. `native/EverythingMailCore/Services/MailVacation.swift` coordinates schedules for supported accounts. Each device must have the account connected. Provider permissions and successful saves are required. |
| While away. Work mail stays hidden, with no alerts or badges. You can peek on one device. The peek ends when you leave the app. | Qualified preview. The selected accounts quiet down for the confirmed interval. Peek is local. See `native/MailMVPTests/MailVacationTests.swift`, `native/iPhoneTests/PhoneVacationTests.swift` and the rollout notes in `docs/VACATION_MODE.md`. |
| Back home. Before your inbox opens, see what arrived while you were away. Unread conversations from people come first, with the rest below. | Qualified preview. `VacationCatchUp` in `native/SharedUI/VacationMode.swift` groups Inbox conversations. Sender classification is approximate. |

“Explore Vacation Mode”, “See an automatic reply”, “Peek at Work”, “See what you missed”,
“Close Peek” and “Close example” operate only on the preview.
The return date, automatic reply and work messages are fictional examples.
The December 26 revision uses the shared Blanc 2 photographs from
`/blanc-2/` and the return date in the trip’s time zone. The sample correspondents and subjects come from
`docs/mockups/vacation-mode/trip.js`. No account or mail service is contacted.

> Vacation Mode · Dec 26 – Jan 6 · Back Jan 6 · 9:00 AM EST · Welcome back · 2 unread
>
> Automatic reply · Thanks for writing! I’m away from the studio until January 6. I’ll get back to you when I return. · Mira
>
> Priya Shah · January print run · Would 500 copies work for the first edition? We can keep the existing paper stock if we confirm this week.
>
> While you were away · From people · Priya Shah · January print run · Jenny Park · A new studio in Lisbon · Everything else · Paperline · Order confirmation

## Blanc 2 and private mail · December 26, 2026

The overview pairs the current Mac All Inboxes, iPhone Spaces and Stories
captures with the Blanc 2 photography. The sample account count is three.
The five-account limit is for customer builds, including a connected
Blancmail mailbox. The web signs in to one hosted address at a time.
The free iPhone beta uses Blanc addresses while enrollment is open.

Reviewed against bnfy/blancmail at d7d0e1ea, AGENTS.md (November 20 and
November 23), native/EverythingMailCore/Services/MailStore.swift,
native/EverythingMailCore/Models/MailEndToEndWording.swift,
services/mail-worker/src/reservations-api.js and docs/BETA_END.md.
See also the plan and release data under site/src/data/mail-*.
Availability checks are explicit and confer no hold. The server checks
again when starting a request, then confirms the emailed code. The
address examples illustrate one mailbox. Storage protection applies to
bodies and attachments. External delivery depends on the recipient key.

### Overview and pricing

- Private email for Mac and iPhone.
- Connect up to five accounts on Mac.
- Get your own encrypted inbox.day mailbox with web access.
- Explore the app
- Explore private mail
- Up to five accounts.
- See all your mail in All Inboxes, or give work and home their own Spaces. Connect up to five accounts in total, including your Blancmail mailbox.
- Your own encrypted mailbox.
- Pick a name like mira@inbox.day. Blancmail hosts your mail and encrypts stored message bodies and attachments with a key made on your device.
- Mail between Blanc addresses is encrypted end to end. Standard email can be read by mail servers during delivery.
- Try your own address
- A little time to read.
- Automatic between Blanc addresses, including the subject when everyone uses Blanc. Mail sent from aliases uses standard delivery.
- An encrypted inbox.day address on Mac, iPhone and the web.
- One 15 GB mailbox hosted by Blancmail
- Up to five accounts in total on Mac, including your Blancmail mailbox

### /mail/address

- Get a private, encrypted mailbox from Blancmail. Read and send mail on Mac, iPhone and the web.
- Ready to start? Try the free iPhone beta
- Your name works at all three. Give friends the short version and put the long one on your business card. Every message arrives in the same mailbox.
- What stays private.
- In your mailbox
- Blancmail encrypts stored message bodies and attachments with a key made on your device.
- Messages are encrypted end to end. When everyone uses a Blanc address, that includes the subject line.
- With other providers
- An outside recipient with a verified key can receive an encrypted copy. If anyone is outside Blanc, the subject stays visible on every copy. Mail servers can read standard email during delivery.
- Senders, recipients and dates stay visible. Read the Privacy Policy.
- The paid plan
- Connect it alongside four other accounts in the Mac app. Aliases and addresses at your own domain go to the same inbox.
- Up to 10 hide-my-email aliases
- Give each shop a different address. Turn an alias off when you’re done. Messages sent from an alias use standard email.
- Use up to 10 addresses at your own domain. You can read mail to hello@yourstudio.example and orders@yourstudio.example together.
- Start on iPhone.
- While enrollment is open, join the free beta on iOS 26 or later. Choose Create an Address in the app for a 1 GB mailbox.
- A reservation holds your name. To claim it in the beta, use the email you reserved with as your backup email.
- Join on TestFlight

### Current captures and mark · December 26

The Mac screen is from the signed website-inbox-light demo at 2200 × 1270, with the Blanc palette from bnfy/blancmail #1060 and the reply contrast fix in #1061. The stamp proof uses the Ping master. Keep the screenshot intact, with no replacement art over the reader.

The iPhone 17 simulator used the website fixture, Blanc, Ink, 9:41 and local sample accounts. PhoneWebsiteCaptures exports the Inbox, Stories, Spaces, Mailboxes and welcome. The new three-tab Ink bar runs across the screen wherever tabs are visible. The share card uses the light Inbox. Both appearances of the lockup take Ping directly from IconPing.icon and preserve the December 3 lettering. The Browser promotion uses the same stacked SVGs and the #ping view of each for its minimized state.

### Ghost Mode and Vacation Mode

The Ghost Mode image is from the Real Life native campaign in bnfy/blanc-mail,
docs/app-store/launch/real-life/captures/party.png, based on 997e48c6.
Vacation Mode was captured on December 26 with the native iPhone 17 simulator
using --fixture-vacation and the new Blanc 2 return date. Both screenshots
are lossless WebP conversions of local sample mail. The overview opens with a silent film of an exchange between a ferry passenger
and a printmaker. HeyGen generated the scenes. The phone and Mac use native
captures with sample mail. The poster stands alone with reduced motion or
data saving until the visitor chooses Play.
The heading, page title, footer and share card now describe the product
and platforms in place of the December 19 tagline.

- Planning a surprise? Hide the conversation until you’re ready to bring it back.
- Put work mail on hold. Peek at it on one device without bringing back alerts.

The December 18 interactive demo was removed on December 26. The dark pairing is the only Vacation Mode feature on the page. The original #vacation-mode link leads here.

### Address lookup and availability

- About the free iPhone beta
- One 15 GB mailbox.
- Up to 10 aliases to hide your address
- The free iPhone beta is full. Existing testers can keep using their mailbox.
- New iPhone beta signups are paused. Existing testers can keep using their mailbox.

The enrollment labels reflect the separate status endpoint in
services/mail-worker/src/ios-beta.js. It accepts no name or contact data.

### iPhone captures · December 29

These stills replace the December 26 iPhone set. The iPhone 17 Pro simulator
ran the [Blancmail 1.1.25 Inbox redesign](https://github.com/bnfy/blancmail/pull/1079)
with the Blanc theme, a 9:41 status bar and local sample accounts. The source
matches the native code in `77ec86fd`. No connected mailboxes were used.

- The iPhone chapter and the Blanc 1 tour show the Stories shelf above the
  Inbox. The switcher shows Unread only, Show Cards, accounts and Spaces.
  The tour also shows Mailboxes in dark mode.
- The share card uses the light Inbox. Its floating rail and separate Calendar
  and Create buttons replace the full-width bar. The dark Inbox and both
  welcome screens come from the same simulator run.
- The new iPhone chapter reads “Pick a cover above your inbox to read a newsletter as a Story. Tap the Inbox title to see just unread mail or switch from the list to Cards.” The title opens these controls in `PhoneSpacesSwitcher.swift`.
  Ordinary files now have a paperclip in the Inbox. The earlier PDF shortcut
  description no longer applies.
- Ghost Mode uses the campaign’s “Surprise party for Sam” sample and the
  real More Actions menu in dark mode. Vacation Mode uses the local trip
  fixture with its sample time set to the simulator status bar. Only the
  demo data and capture steps changed for these two scenes.
- All nine stills have a 1206 × 2622 WebP and a 640 × 1391 copy from
  `site/scripts/build-display-images.mjs`. Regenerate the share card with
  `node site/scripts/render-mail-og-card.mjs` after updating the light Inbox.
  The existing film and its poster are separate from this still-image set.
