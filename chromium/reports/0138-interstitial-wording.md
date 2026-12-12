# Desktop warning and error page wording

Patch 0138 applies to Chromium 160.0.8195.19 at `5a8465c2f0d8a642643ed08b19b7070c354b5cad`.
Grit selected 18 messages on macOS and Linux and 20 on Windows. The two extra
Windows messages are the connection help title and details for interfering
software. The patch changes only the browser name. Links, placeholders and
references to Google Safe Browsing stay intact. In the Brazilian Portuguese
Windows title, “Google Chrome” becomes “Blanc”.

Three candidates stay unchanged.

- `IDS_ERRORPAGES_CANCEL_SAVE_PAGE_BUTTON` is inside `is_android`. The scan found no desktop edit in `components/error_page_strings.grdp`.
- `IDS_CERT_ERROR_AUTHORITY_INVALID_DETAILS` says “your computer's operating system” on desktop. Only the V2 desktop message names Chromium.
- `IDS_SAFE_BROWSING_HATS_CUSTOM_INVITATION` invites people to a Google survey that Blanc never shows.

## English and fallback by message

Of 1,620 message and locale pairs in the full Windows set, 1,569 use the
upstream translation. Of those, 18 omit the browser name and carry over
unchanged. The [desktop test](../tools/desktop-interstitial-strings.test.mjs)
records each reviewed omission.

The remaining 51 use English. Each fallback below pairs a locale with the
upstream spelling that prevented a literal swap. Hindi and Nepali use another
script. Welsh names the browser “Google”. The other spellings attach letters
to the name, including `lChrome` in Marathi. A single such occurrence rules
out the whole translation, even if another occurrence could be replaced.

The minus and plus lines show the English before and after. The comparison
hides markup, keeps link labels and shows variable text in braces. See the
[patch](../patches/0138-blanc-interstitial-wording.patch) for the exact XML.

### `IDS_ABH_PROMPT_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH`

English fallback for `zu` (iChrome).

```diff
- You usually connect to this site securely, but Chrome couldn’t use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. {LEARN_MORE}
+ You usually connect to this site securely, but Blanc couldn’t use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. {LEARN_MORE}
```

### `IDS_ABH_PROMPT_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH`

English fallback for `zu` (iChrome).

```diff
- You usually connect to sites securely, but Chrome couldn’t use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. {LEARN_MORE}
+ You usually connect to sites securely, but Blanc couldn’t use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. {LEARN_MORE}
```

### `IDS_CERT_ERROR_AUTHORITY_INVALID_DETAILS_V2`

English fallback for `zu` (yiChromium).

```diff
- This server could not prove that it is {DOMAIN} because it is using a security certificate that is not trusted by Chromium or your system configuration for web traffic encryption. This may be caused by a misconfiguration, or an attacker intercepting your connection. View Certificate
+ This server could not prove that it is {DOMAIN} because it is using a security certificate that is not trusted by Blanc or your system configuration for web traffic encryption. This may be caused by a misconfiguration, or an attacker intercepting your connection. View Certificate
```

### `IDS_CLOCK_ERROR_EXPLANATION`

English fallback for `hi` (क्रोमियम), `ne` (क्रोमियमले).

```diff
- To establish a secure connection, your clock needs to be set correctly. This is because the certificates that websites use to identify themselves are only valid for specific periods of time. Since your device's clock is incorrect, Chromium cannot verify these certificates.
+ To establish a secure connection, your clock needs to be set correctly. This is because the certificates that websites use to identify themselves are only valid for specific periods of time. Since your device's clock is incorrect, Blanc cannot verify these certificates.
```

### `IDS_CONNECTION_HELP_CONNECTION_NOT_PRIVATE_DETAILS`

English fallback for `cs` (Chromu), `fi` (Chromen), `hr` (Chromeovo, Chromeu), `mr` (lChrome), `sk` (Chromu), `sl` (Chromu), `sv` (Chromes).

```diff
  Step 1: Sign in to the portal
  Wi-Fi networks at places like cafes or airports need you to sign in. To see the sign-in page, visit a page that uses http://.
  Go to any website starting with http://, like http://example.com.
  On the sign-in page that opens, sign in to use the internet.
  Step 2: Open the page in Incognito mode (computer only)
  Open the page you were visiting in an Incognito window.
- If the page opens, a Chrome extension isn't working right. To fix the error, turn off the extension.
+ If the page opens, a Blanc extension isn't working right. To fix the error, turn off the extension.
  Step 3: Update your operating system
  Make sure your device is up-to-date.
  Step 4: Temporarily turn off your antivirus
- You'll see this error if you have antivirus software that provides "HTTPS protection" or "HTTPS scanning." The antivirus is preventing Chrome from providing security.
+ You'll see this error if you have antivirus software that provides "HTTPS protection" or "HTTPS scanning." The antivirus is preventing Blanc from providing security.
  To fix the problem, turn off your antivirus software. If the page works after turning off the software, turn off this software when you use secure sites.
  Remember to turn your antivirus program back on when you're done.
  Step 5: Get extra help
  If you still see the error, contact the website owner.
```

### `IDS_CONNECTION_HELP_MITM_SOFTWARE_DETAILS`

English fallback for `sk` (Chromu).

```diff
  You'll see this error if you have Superfish software on your Windows computer.
  Follow these steps to temporarily disable the software so you can get on the web. You'll need administrator privileges.
  Click Start, then search for and select "View local services"
  Select VisualDiscovery
  Under Startup type, select Disabled
  Under Service status, click Stop
  Click Apply, then click OK
- Visit the Chrome help center to learn how to permanently remove the software from your computer
+ Visit the Blanc help center to learn how to permanently remove the software from your computer
```

### `IDS_CONNECTION_HELP_MITM_SOFTWARE_TITLE`

English fallback for `cs` (Chromu), `fi` (Chromea), `hr` (Chromea), `sk` (Chromu), `sl` (Chromu).

```diff
- "Software on your computer is stopping Chrome from safely connecting to the web" (Windows computers only)
+ "Software on your computer is stopping Blanc from safely connecting to the web" (Windows computers only)
```

### `IDS_HARMFUL_V3_EXPLANATION_PARAGRAPH`

English fallback for `cs` (Chromu), `fi` (Chromessa), `zu` (IChrome).

```diff
- Chrome has built-in safety features to protect you while you browse —  like Google Safe Browsing, which recently found harmful software on the site you tried visiting.
+ Blanc has built-in safety features to protect you while you browse —  like Google Safe Browsing, which recently found harmful software on the site you tried visiting.
```

### `IDS_HARMFUL_V3_PRIMARY_PARAGRAPH`

English fallback for `zu` (IChrome).

```diff
- Attackers on the site you tried visiting might trick you into installing harmful software that affects the way you browse — for example, by changing your homepage or showing you extra ads on sites you visit. Chrome strongly recommends going back to safety to avoid harm. Learn more about this warning
+ Attackers on the site you tried visiting might trick you into installing harmful software that affects the way you browse — for example, by changing your homepage or showing you extra ads on sites you visit. Blanc strongly recommends going back to safety to avoid harm. Learn more about this warning
```

### `IDS_HTTPS_ONLY_MODE_FOR_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH`

All 81 locales carry over.

```diff
- You usually connect to sites securely, but Chrome couldn't use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. Learn more about this warning
+ You usually connect to sites securely, but Blanc couldn't use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. Learn more about this warning
```

### `IDS_HTTPS_ONLY_MODE_WITH_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH`

All 81 locales carry over.

```diff
- You usually connect to this site securely, but Chrome couldn't use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. Learn more about this warning
+ You usually connect to this site securely, but Blanc couldn't use a secure connection this time. An attacker might be trying to eavesdrop or modify your network connection. Learn more about this warning
```

### `IDS_KNOWN_INTERCEPTION_BODY2`

All 81 locales carry over.

```diff
- This problem happens because of a certificate you or someone else installed on your device. The certificate is known to be used to monitor and intercept networks, and is not trusted by Chromium. While some legitimate cases for monitoring do exist, like on a school or company network, Chromium wants to make sure you're aware it's happening, even if you can't stop it. Monitoring may happen in any browser or application that accesses the web.
+ This problem happens because of a certificate you or someone else installed on your device. The certificate is known to be used to monitor and intercept networks, and is not trusted by Blanc. While some legitimate cases for monitoring do exist, like on a school or company network, Blanc wants to make sure you're aware it's happening, even if you can't stop it. Monitoring may happen in any browser or application that accesses the web.
```

### `IDS_MALWARE_V3_EXPLANATION_PARAGRAPH`

English fallback for `cs` (Chromu), `fi` (Chromessa), `zu` (IChrome).

```diff
- Chrome has built-in safety features to protect you while you browse — like Google Safe Browsing, which recently found malware on the site you tried visiting.
+ Blanc has built-in safety features to protect you while you browse — like Google Safe Browsing, which recently found malware on the site you tried visiting.
```

### `IDS_MALWARE_V3_PRIMARY_PARAGRAPH`

English fallback for `zu` (IChrome).

```diff
- Attackers on the site you tried visiting might install harmful software that steals or deletes things like your passwords, photos, messages, or credit card numbers. Chrome strongly recommends going back to safety. Learn more about this warning
+ Attackers on the site you tried visiting might install harmful software that steals or deletes things like your passwords, photos, messages, or credit card numbers. Blanc strongly recommends going back to safety. Learn more about this warning
```

### `IDS_MITM_SOFTWARE_HEADING`

English fallback for `bs` (Chromea), `cs` (Chromu), `fi` (Chromea), `hr` (Chromea), `sk` (Chromu), `sl` (Chromu), `uz` (Chromening).

```diff
- An application is stopping Chrome from safely connecting to this site
+ An application is stopping Blanc from safely connecting to this site
```

### `IDS_PHISHING_V4_EXPLANATION_PARAGRAPH`

English fallback for `cs` (Chromu), `fi` (Chromessa), `zu` (IChrome).

```diff
- Chrome has built-in safety features to protect you while you browse — like Google Safe Browsing, which recently found phishing on the site you tried visiting. Phishing sites pretend to be other sites to trick you.
+ Blanc has built-in safety features to protect you while you browse — like Google Safe Browsing, which recently found phishing on the site you tried visiting. Phishing sites pretend to be other sites to trick you.
  Even sites that are normally safe are sometimes compromised by attackers. Let us know if you think there's been a mistake and that this site doesn't pose a danger.
```

### `IDS_PHISHING_V4_PRIMARY_PARAGRAPH`

English fallback for `zu` (IChrome).

```diff
- Attackers on the site you tried visiting might trick you into installing software or revealing things like your passwords, phone, or credit card numbers. Chrome strongly recommends going back to safety. Learn more about this warning
+ Attackers on the site you tried visiting might trick you into installing software or revealing things like your passwords, phone, or credit card numbers. Blanc strongly recommends going back to safety. Learn more about this warning
```

### `IDS_SAFE_BROWSING_ENHANCED_PROTECTION_MESSAGE`

English fallback for `bs` (Chromeov), `cs` (Chromu), `da` (Chromes), `fi` (Chromen), `hr` (Chromeovu), `sk` (Chromu), `sl` (Chromovo), `sv` (Chromes), `uz` (Chromeda).

```diff
- Turn on enhanced protection to get Chrome's highest level of security
+ Turn on enhanced protection to get Blanc's highest level of security
```

### `IDS_SSL_NONOVERRIDABLE_INVALID`

English fallback for `cy` (Google), `hi` (क्रोमियम), `ne` (क्रोमियमले).

```diff
- You cannot visit {SITE} right now because the website sent scrambled credentials that Chromium cannot process. Network errors and attacks are usually temporary, so this page will probably work later.
+ You cannot visit {SITE} right now because the website sent scrambled credentials that Blanc cannot process. Network errors and attacks are usually temporary, so this page will probably work later.
```

### `IDS_SSL_NONOVERRIDABLE_MORE`

English fallback for `hi` (क्रोमियम), `hr` (Chromiuma).

```diff
- {SITE} normally uses encryption to protect your information. When Chromium tried to connect to {SITE} this time, the website sent back unusual and incorrect credentials. This may happen when an attacker is trying to pretend to be {SITE}, or a Wi-Fi sign-in screen has interrupted the connection. Your information is still secure because Chromium stopped the connection before any data was exchanged.
+ {SITE} normally uses encryption to protect your information. When Blanc tried to connect to {SITE} this time, the website sent back unusual and incorrect credentials. This may happen when an attacker is trying to pretend to be {SITE}, or a Wi-Fi sign-in screen has interrupted the connection. Your information is still secure because Blanc stopped the connection before any data was exchanged.
```

## Resource IDs and verification

Grit generated the same `components_strings.h` bytes before and after on
each target. The checks used the export's standalone ID allocation. An
integrated build can supply its own starting IDs. All `IDS_*` names and
numeric assignments remain stable. The 20 English content fingerprints used
as XTB translation IDs change by design. Grit checked the new fingerprints,
the dependency list and every translation or English fallback on each target.

| Target | SHA-256 of both headers |
| --- | --- |
| win32 | `4e1b853d8d349d7be16035121df607adcf5c3a0d2804096428e272eb60c7c770` |
| darwin | `65d19ec6753bd27d79942a53da57924e3385c28605b0c80995a9ecdd561a5414` |
| linux | `238612d55107c6f10a8da651167c07a35b6e6c40e27e5ef1d6c29c15c2d746e3` |

Run the generator on the unpatched desktop export with
`python3 chromium/tools/android-interstitial-strings.py --lane desktop --src "$SRC" --write`.
Repeated generation produced the same patch and translation files. Both lane
reconstructions passed, with 429 reconstructed files for desktop and 71 for
Android. The source map, progress and 242 Island assets checked out. All 15
tests in the two wording suites and `check-patches.test.mjs` passed.

Android remains the default lane. An offline round trip used Android's own
pinned English files and the translation bodies already saved for patch 0130.
Replaying those bodies under their original English keys through the shared
renderer reproduced patch 0130 and all 81 bundles byte for byte
(`git diff --no-index` exited 0 for both). No Android files changed.
The original Android 159.0.8154.80 translation and grit export was unavailable,
so this check cannot independently verify the original translation selection.

## Build Mac inputs

Paths are relative to Chromium's `src/`. The first four are patched upstream
inputs. The remaining 81 are new files from the Blanc overlay. The expected
build work is string generation and repacking. No compilation or runtime
check was performed.

```text
components/components_strings.grd
components/security_interstitials_strings.grdp
components/ssl_errors_strings.grdp
components/components_strings.grd.gritdeps
blanc/interstitial_strings/interstitial_strings_af.xtb
blanc/interstitial_strings/interstitial_strings_am.xtb
blanc/interstitial_strings/interstitial_strings_ar.xtb
blanc/interstitial_strings/interstitial_strings_as.xtb
blanc/interstitial_strings/interstitial_strings_az.xtb
blanc/interstitial_strings/interstitial_strings_be.xtb
blanc/interstitial_strings/interstitial_strings_bg.xtb
blanc/interstitial_strings/interstitial_strings_bn.xtb
blanc/interstitial_strings/interstitial_strings_bs.xtb
blanc/interstitial_strings/interstitial_strings_ca.xtb
blanc/interstitial_strings/interstitial_strings_cs.xtb
blanc/interstitial_strings/interstitial_strings_cy.xtb
blanc/interstitial_strings/interstitial_strings_da.xtb
blanc/interstitial_strings/interstitial_strings_de.xtb
blanc/interstitial_strings/interstitial_strings_el.xtb
blanc/interstitial_strings/interstitial_strings_en-GB.xtb
blanc/interstitial_strings/interstitial_strings_es-419.xtb
blanc/interstitial_strings/interstitial_strings_es.xtb
blanc/interstitial_strings/interstitial_strings_et.xtb
blanc/interstitial_strings/interstitial_strings_eu.xtb
blanc/interstitial_strings/interstitial_strings_fa.xtb
blanc/interstitial_strings/interstitial_strings_fi.xtb
blanc/interstitial_strings/interstitial_strings_fil.xtb
blanc/interstitial_strings/interstitial_strings_fr-CA.xtb
blanc/interstitial_strings/interstitial_strings_fr.xtb
blanc/interstitial_strings/interstitial_strings_gl.xtb
blanc/interstitial_strings/interstitial_strings_gu.xtb
blanc/interstitial_strings/interstitial_strings_he.xtb
blanc/interstitial_strings/interstitial_strings_hi.xtb
blanc/interstitial_strings/interstitial_strings_hr.xtb
blanc/interstitial_strings/interstitial_strings_hu.xtb
blanc/interstitial_strings/interstitial_strings_hy.xtb
blanc/interstitial_strings/interstitial_strings_id.xtb
blanc/interstitial_strings/interstitial_strings_is.xtb
blanc/interstitial_strings/interstitial_strings_it.xtb
blanc/interstitial_strings/interstitial_strings_ja.xtb
blanc/interstitial_strings/interstitial_strings_ka.xtb
blanc/interstitial_strings/interstitial_strings_kk.xtb
blanc/interstitial_strings/interstitial_strings_km.xtb
blanc/interstitial_strings/interstitial_strings_kn.xtb
blanc/interstitial_strings/interstitial_strings_ko.xtb
blanc/interstitial_strings/interstitial_strings_ky.xtb
blanc/interstitial_strings/interstitial_strings_lo.xtb
blanc/interstitial_strings/interstitial_strings_lt.xtb
blanc/interstitial_strings/interstitial_strings_lv.xtb
blanc/interstitial_strings/interstitial_strings_mk.xtb
blanc/interstitial_strings/interstitial_strings_ml.xtb
blanc/interstitial_strings/interstitial_strings_mn.xtb
blanc/interstitial_strings/interstitial_strings_mr.xtb
blanc/interstitial_strings/interstitial_strings_ms.xtb
blanc/interstitial_strings/interstitial_strings_my.xtb
blanc/interstitial_strings/interstitial_strings_ne.xtb
blanc/interstitial_strings/interstitial_strings_nl.xtb
blanc/interstitial_strings/interstitial_strings_no.xtb
blanc/interstitial_strings/interstitial_strings_or.xtb
blanc/interstitial_strings/interstitial_strings_pa.xtb
blanc/interstitial_strings/interstitial_strings_pl.xtb
blanc/interstitial_strings/interstitial_strings_pt-BR.xtb
blanc/interstitial_strings/interstitial_strings_pt-PT.xtb
blanc/interstitial_strings/interstitial_strings_ro.xtb
blanc/interstitial_strings/interstitial_strings_ru.xtb
blanc/interstitial_strings/interstitial_strings_si.xtb
blanc/interstitial_strings/interstitial_strings_sk.xtb
blanc/interstitial_strings/interstitial_strings_sl.xtb
blanc/interstitial_strings/interstitial_strings_sq.xtb
blanc/interstitial_strings/interstitial_strings_sr-Latn.xtb
blanc/interstitial_strings/interstitial_strings_sr.xtb
blanc/interstitial_strings/interstitial_strings_sv.xtb
blanc/interstitial_strings/interstitial_strings_sw.xtb
blanc/interstitial_strings/interstitial_strings_ta.xtb
blanc/interstitial_strings/interstitial_strings_te.xtb
blanc/interstitial_strings/interstitial_strings_th.xtb
blanc/interstitial_strings/interstitial_strings_tr.xtb
blanc/interstitial_strings/interstitial_strings_uk.xtb
blanc/interstitial_strings/interstitial_strings_ur.xtb
blanc/interstitial_strings/interstitial_strings_uz.xtb
blanc/interstitial_strings/interstitial_strings_vi.xtb
blanc/interstitial_strings/interstitial_strings_zh-CN.xtb
blanc/interstitial_strings/interstitial_strings_zh-HK.xtb
blanc/interstitial_strings/interstitial_strings_zh-TW.xtb
blanc/interstitial_strings/interstitial_strings_zu.xtb
```
