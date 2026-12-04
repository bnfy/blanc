# Blanc Mail page redesign, December 4, 2026

The /mail page rebuilt in the Blancmail brand: an Apple-style product page on
warm paper, set in Allo, that leads with the Blanc address and then gives each
feature a chapter with a Mac | iPhone switch where both apps have it. This
ledger records every new or reworded sentence on the page under
`docs/marketing-claims.md`. Sentences carried over unchanged keep their earlier
record (`website-mail-claims-2026-11-12.md`, `-11-17.md`,
`website-mail-offers-2026-11-20.md`, `website-mail-hero-2026-11-24.md`).
Evidence names commits and pull requests on bnfy/blanc-mail `main` at
`4769d82` (December 4, 2026).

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

Gold stays in the wordmark's Sunrise and in small text only.

## Page text

| Wording | Source and qualification |
| --- | --- |
| “Blancmail” | Wordmark alt text, as the approved SVG's own `<title>` (`docs/brand/wordmark/blancmail-wordmark-light.svg`, December 3, 2026). Prose keeps “Blanc Mail”. |
| “Blanc Mail — A better place for your mail” | Page title. “A better place for your mail.” is the approved tagline (December 3, 2026). |
| “Blanc Mail for Mac and iPhone, coming soon. A private Blanc address of your own, with Gmail and Proton Mail on the Mac. Planned at $4.99 a month or $49.99 a year.” | Meta description. Prices from `site/src/data/mail-commerce.mjs`. Proton per decision 3. |
| “Mac and iPhone · Coming soon” | Eyebrow. Neither app is released. The iPhone app's minimum is iOS 26 (`native/project-iphone.yml`). |
| “A better place for your mail.” | Headline, the approved tagline. |
| “Get a private address of your own, like mira@inbox.day. On the Mac, bring your Gmail and Proton Mail too.” | The example address uses the default ending from `mail-reservations.json`. Gmail on the Mac: Google Sign-In (`GoogleSignInAuthenticator.swift`). Proton: decision 3, Mac only. |
| “Reserving a name is free. The address and its 15 GB mailbox come with a paid plan at launch.” | Reworded from the November 24 hero note, which named the address inline. Same facts. |
| “Just want the app? Join the waitlist” | Waitlist link, replacing “Keeping your Gmail? Join the waitlist”. |
| “The address and its 15 GB mailbox come with a paid plan at launch.” | Shown while reservations are closed. Same facts as above. |
| “Blanc addresses” | Eyebrow. |
| “Choose a name at inbox.day, blnc.day or blancmail.me. Use it in Blanc Mail on your Mac and iPhone, or in any browser at inbox.day.” | Endings from `mail-reservations.json`. The webmail at inbox.day admits every active hosted address (`0e8cb36d`, #366; opened by `2c5aa808`, #367, November 23, 2026). iPhone: hosted accounts in the iPhone app. |
| “Encrypted mailbox storage” / “Your Mac creates the key …” | Unchanged from the November 17 record. |
| “Your password stays on your Mac” / “When you sign in to your Blanc mailbox, the Mac app uses your password …” | Unchanged from the November 17 record. |
| “15 GB for your mail” / “Each address includes 15 GB of storage for messages and attachments.” | Unchanged. |
| “Spam and phishing checks” / “Blanc checks incoming mail for spam and phishing before it reaches your inbox.” | Unchanged. |
| “Choose when images load” / “Remote images can reveal your IP address …” | Unchanged. |
| “$20 more a year” / “Add a Blanc address to an annual Blanc Mail plan. Reserving a name before launch is free.” | The difference between the Blanc Mail + Address and annual Blanc Mail products in `mail-commerce.mjs`. |
| “All Inboxes” / “Every account, one inbox.” | Chapter. |
| “Your Blanc address, Gmail and Proton Mail together, each with its own color. One search covers all of them.” | All Inboxes and account colors (`3d03a6aa`, #520; `58acc7ae`, #501). One search across accounts carries the November 12 “Every account together” line. Proton per decision 3. |
| “Gmail and Proton Mail accounts are on the Mac. Proton Mail connects through Proton Mail Bridge.” | Qualification. iPhone Release builds have no Gmail client yet (`project-iphone.yml`), and Proton is Mac-only through Bridge (#152). |
| “Collections” / “A place for mail that can wait.” | Chapter. Collections is the current name (`9c5a9160`, #540, renamed from Groups; the frozen RC2 still says Groups). |
| “Move conversations into a named Collection, like “Read on the flight”, and they leave your Inbox to wait there until you’re ready. Give each one a color.” | The November 17 Groups line, renamed. Collection colours: `fe6ff1bc`. iPhone: #545, #546, #547. |
| “Spaces” / “Work in one Space, home in another.” | Chapter. Decision 5. |
| “A Space is a saved set of your accounts and Collections. Switch Spaces to see just the mail that belongs there. On the Mac, ⌃⌘1 to ⌃⌘9 jump between them.” | Spaces hold accounts and Collections (Mail `AGENTS.md`, the `spaces` Blanc State field). Shortcuts: `MailMenuShortcuts.swift`, `spaceJumps` on ⌃⌘ + digit. iPhone: #548, #550. |
| “Rules” / “Rules that read like sentences.” | Chapter. Mac. |
| “Say what should happen, like “When a message is from northwind.example, label it receipts.” Before you save, see the past conversations it matches.” | Mail `AGENTS.md`, “Rules replace Filters and read as sentences”: the example is the one recorded there, and the builder previews past matches before saving. |
| “Rules for Gmail are Gmail filters, so they keep working while your Mac sleeps.” | Same section: “Rules are Gmail filters: they run in Gmail on new mail, so they work while the Mac sleeps.” |
| “Ask Blanc” / “Ask Blanc. It runs on your Mac.” | Chapter. Never “Blanc AI”. |
| “Catch up on a long thread, start a reply, or ask a question about the email in front of you. Ask Blanc uses the model built into your Mac.” | Catch-up and reply rows (`87e35372`); questions about the open email (`9b3c5905`, #447; #448, #449). Apple's on-device foundation model. |
| “Ask Blanc needs macOS 26 on a Mac with Apple Intelligence turned on.” | Qualification: the on-device model requires both. |
| “Stories” / “Newsletters, as a shelf of covers.” | Chapter. iPhone. |
| “On iPhone, Stories gathers your newsletters into covers you can flip through when you have a moment.” | `a5e33434`, #549 (visual Inbox Stories for newsletters and frequent senders on iPhone); on for every account (`662f8038`). |
| “On Mac” / “On iPhone” | Device labels where a chapter has one app. |
| “Mac” / “iPhone” | The device switch. |
| “And the details” / “Small things, done with care.” | Section heading. |
| “Read with scripts blocked” / “Blanc Mail removes scripts and embedded forms before displaying an email. Opening a message can’t run the sender’s JavaScript on your Mac.” | Unchanged from the November 12 record. |
| “Blanc adds no tracking” / “Blanc Mail sends your message without adding tracking pixels …” | Unchanged. |
| “Share photos without geotags” / “When you attach a JPEG or HEIC photo, Blanc Mail removes its GPS location and camera details on your Mac. Forwarded attachments keep their original metadata.” | Unchanged. |
| “Ghost Mode” / “Hide a conversation from view, then unlock it with Touch ID or your password. It locks again on a timer. Ghost Mode keeps things off your screen; it isn’t encryption.” | The November 12 line, shortened (“or a whole Gmail label” dropped). Not encryption, as before. |
| “Sign-in codes, ready to copy” / “When an email carries a sign-in code, it’s one click away in the list and the reader.” | `4e71ac93`, #287 (Mac); #443 (iPhone). |
| “Later, on your terms” / “Snooze a conversation until you need it, or write now and send later.” | The November 12 line without its scheduling detail, which the FAQ keeps. |
| “Undo Send” / “Changed your mind? Take a message back in the moment after you send it.” | `b50fc634`, #334 (Undo Send toast). |
| “Templates and signatures” / “Save the replies you send often as templates, and add a signature to what you send.” | Templates `5e9777d1`, #19; templates and signatures synced with the webmail, `da234457`, #384. |
| “Drafts that keep up” / “If anything interrupts you, your draft picks up right where you left off.” | The November 12 line, its first sentence (moving drafts between accounts) dropped. |
| “Pricing” / “One plan, with an address if you want one.” | Section heading. One plan with an add-on, as decided November 24. |
| “Use your Gmail and Proton Mail accounts in Blanc Mail on your Mac.” | Plan description. Decision 3. |
| “Get Blanc Mail at launch.” | Unchanged. |
| “For macOS 14 or later on an Apple Silicon or Intel Mac, and for iPhone with iOS 26 or later. Join the waitlist for an email when it’s ready to download.” | Mac minimum unchanged; iPhone minimum from `native/project-iphone.yml` (`IPHONEOS_DEPLOYMENT_TARGET: "26.0"`). |

## Carried over

These lines keep the wording an earlier ledger records (some there in
shortened form). They are listed in full so the page's text can be checked
against this file.

| Wording | Earlier record |
| --- | --- |
| “Your Mac creates the key that protects stored message bodies and attachments. Blanc’s server can read mail when it receives or sends it. Senders, recipients, subjects and dates remain visible.” | November 17 |
| “When you sign in to your Blanc mailbox, the Mac app uses your password to unlock your mail key. It sends Blanc a separate sign-in credential.” | November 17 |
| “Remote images can reveal your IP address and when you opened an email. They load automatically by default. Turn that off in Settings › Privacy to choose which messages can load them.” | November 17 |
| “Blanc Mail sends your message without adding tracking pixels, rewriting links to count clicks, or asking the recipient for a read receipt.” | November 12 |
| “Preview address setup” | November 20 (the design previews, labelled “Design preview”) |
| “Planned pricing at launch. Purchases are not open yet.” | November 20 |
| “14-day trial on your Mac. No payment card needed.” | November 20 |
| “$69.99/year total for Blanc Mail + Address” | November 24; price from `mail-commerce.mjs` |
| “Choose Blanc Mail + Address — annual” | November 24, shown only when checkout is open |
| “Browser Patrons can upgrade to Blanc Bundle for $79.99/year or $7.99/month. It adds Blanc Mail, a Blanc address and Nodding Off, bedtime stories for iPhone.” | November 24; prices from `mail-commerce.mjs` |
| “Questions about Mail” | October 22 |
| “For help, email support@blanc.day.” | October 22 |

## FAQ (also on /support)

| Wording | Source and qualification |
| --- | --- |
| “You can keep your current address. On your Mac, connect a Gmail or Proton Mail account. You can also use a Blanc address on its own.” | Replaces the November 24 answer. Decision 3. |
| “Bring up to five Gmail accounts and your Proton Mail into one inbox on your Mac. Snooze a conversation, reuse a reply template, or schedule a message to go out when Blanc Mail is running and online on your Mac.” | Proton added to the November 24 answer. Decision 3. |

## Captures

The hero shows the owner-approved light Mac window (`hero-light`, November 29,
2026). Every other capture is pending, an empty frame labelled with what it
will show, until the recapture:

| Capture | Device |
| --- | --- |
| iPhone Inbox, light mode, with a Blanc address | iPhone (hero) |
| All Inboxes with a Blanc address, Gmail and Proton Mail | Mac |
| All Inboxes | iPhone |
| A Collection open in the sidebar | Mac |
| Collections | iPhone |
| Switching Spaces | Mac |
| The Space switcher | iPhone |
| A rule as a sentence, with its past matches | Mac |
| Ask Blanc answering a question about an email | Mac (macOS 26, Apple Intelligence) |
| Stories | iPhone |

Each new capture is recorded here with its alt text when it replaces a frame.
