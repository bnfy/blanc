#!/usr/bin/env python3
"""Make warning and error pages name Blanc instead of Chrome or Chromium.

  android-interstitial-strings.py [--lane android|desktop] --src <chromium src> [--write]

Android (default) uses android/interstitial-strings.json and patch 0130.
Desktop uses blanc/interstitial-strings.json and patch 0138. For each active
Chromium-branded variant, replace the product name in English and carry over
each translation with the same swap. Leave inflections, other scripts and
Google used as the browser name out so grit falls back to English. Keep
references to Google Safe Browsing. Verify the patched inputs with grit,
including the resource header (unchanged) and translation ids (new).

--src must hold Chromium's files as the lane pins them, without the lane's
patches: a build checkout has them applied, so export what the tool reads from
its HEAD first, for example
  git -C SRC archive HEAD tools/grit components/strings $(git -C SRC ls-files \
    'components/*.grd' 'components/*.grdp' 'components/*.gritdeps' \
    'components/**/*.grd' 'components/**/*.grdp') | tar -x -C EXPORT
and pass EXPORT. Review every entry the report lists under
carriedWithoutTheName: those translations carry over unchanged, so none may
name the product, and the test pins the reviewed list.

Without --write it prints the report. With --write it writes the lane's
patch, upstream pins, manifest, file count and translations (under
blanc/android/interstitial_strings/ or blanc/interstitial_strings/). Then run
tools/refresh-upstream.py --lane <lane> --patched-only and tools/refresh-source-map.py.
"""
import argparse
import difflib
import hashlib
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PATCHES = {
    'android': 'patches/android/0130-android-interstitial-wording.patch',
    'desktop': 'patches/0138-blanc-interstitial-wording.patch',
}
# Windows includes both Windows-only connection help strings. Check the other
# two targets independently so new platform-specific variants cannot slip by.
PLATFORMS = {'android': ('android',), 'desktop': ('win32', 'darwin', 'linux')}

# The Android release build's grit settings (out/AndroidRelease, components_strings).
DEFINES = {
    'DEVTOOLS_GRD_PATH': 'gen/third_party/devtools-frontend/src/front_end/devtools_resources',
    'SHARED_INTERMEDIATE_DIR': 'gen', '_google_chrome': False, '_is_chrome_for_testing_branded': False,
    'reven': False, 'toolkit_views': False, 'use_aura': False, 'use_ozone': False, 'use_titlecase': False,
    'is_desktop_android': False, 'enable_arcore': True, 'enable_cardboard': True, 'enable_pdf': False,
    'enable_pdf_ink2': False, 'enable_pdf_save_to_drive': False, 'enable_plugins': False,
    'enable_print_preview': False, 'enable_screen_ai_service': False, 'enable_smart_card': False,
    'enable_vr': True, 'use_blink': True,
}
ENVIRONMENT = {'branding_path_component': 'chromium', 'root_gen_dir': 'gen', 'root_src_dir': '../../',
               'CHROMIUM_BUILD': 'chromium'}

# Keep Android's original matching rule. Desktop also has "Google Chrome"
# in the Brazilian Portuguese Windows help title.
BRAND = re.compile(r'(?<![A-Za-z])Chrom(?:ium|e)(?![A-Za-z])')
DESKTOP_BRAND = re.compile(r'(?<![A-Za-z])(?:Google\s+Chrome|Chromium|Chrome)(?![A-Za-z])')
# The product named another way: inflected ("Chromea", "iChrome")
# or in another script. A translation that still has one after the swap is
# left out.
OTHER_NAME = re.compile(r'Chrom|Хром|хром|क्रोम|クローム|크롬|כרום|كروم|کروم|ক্রোম|โครม|குரோம்')
# A placeholder: <ph name="X">$1<ex>…</ex></ph> in a grd, <ph name="X"/> in an xtb.
PLACEHOLDER = re.compile(r'<ph\b[^>]*?(?:/>|>.*?</ph>)', re.S)
MESSAGE = r'<message name="{}"[^>]*>(.*?)</message>'
TRANSLATION = r'<translation id="{}">(.*?)</translation>'


def swap(text, brand):
    """Blanc for every Chrome or Chromium outside placeholders."""
    out, last = [], 0
    for m in PLACEHOLDER.finditer(text):
        out.append(brand.sub('Blanc', text[last:m.start()]))
        out.append(m.group(0))
        last = m.end()
    out.append(brand.sub('Blanc', text[last:]))
    return ''.join(out)


def presentable(body):
    """grit's presentable content of a grd message body: placeholders by name, text unescaped."""
    text = re.sub(r'<ph\s+name="([^"]+)"[^>]*?(?:/>|>.*?</ph>)', lambda m: m.group(1), body, flags=re.S)
    return html.unescape(text).strip()


def grit_modules(src):
    sys.path.insert(0, str(src / 'tools' / 'grit'))
    from grit import grd_reader, util  # noqa: E402
    from grit.extern import tclib  # noqa: E402
    from grit.node import message, node_io  # noqa: E402
    return grd_reader, util, tclib, message, node_io


def parse(grit, grd, platform):
    os.environ.update(ENVIRONMENT)
    defines = dict(DEFINES)
    if platform == 'android':
        os.environ['ANDROID_JAVA_TAGGED_ONLY'] = 'true'
    else:
        os.environ.pop('ANDROID_JAVA_TAGGED_ONLY', None)
        # tools/grit/grit_args.gni, with Chromium branding and desktop features.
        defines.update(toolkit_views=True, use_aura=platform != 'darwin', use_ozone=platform != 'darwin',
                       use_titlecase=platform == 'darwin', scale_factors='2x', enable_arcore=False,
                       enable_cardboard=False, enable_pdf=True, enable_plugins=True, enable_print_preview=True)
    root = grit[0].Parse(str(grd), defines=defines, target_platform=platform)
    root.SetOutputLanguage('en')
    return root


def active_messages(grit, root, config, base):
    files = {base / name for name in config['files']}
    found = {}
    for node in root.ActiveDescendants():
        if not isinstance(node, grit[3].MessageNode) or Path(node.source) not in files:
            continue
        name = node.attrs['name']
        if name in config['messages']:
            if name in found:
                sys.exit(f'{name} has more than one active variant')
            found[name] = node
        elif name not in config['notChanged'] and BRAND.search(node.GetCliques()[0].GetMessage().GetPresentableContent()):
            sys.exit(f'{name} names the browser but is missing from interstitial-strings.json')
    return found


def resource_header(root):
    from grit.format import rc_header
    root.InitializeIds()
    return ''.join(rc_header.Format(root))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--lane', choices=PATCHES, default='android')
    parser.add_argument('--src', type=Path, required=True)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    src = args.src.resolve()
    android = args.lane == 'android'
    config = json.loads((ROOT / ('android' if android else 'blanc') / 'interstitial-strings.json').read_text())
    patch_path = ROOT / PATCHES[args.lane]
    xtb_dir = Path('blanc/android' if android else 'blanc') / 'interstitial_strings'
    platforms = PLATFORMS[args.lane]
    lane_path = ROOT / 'lanes' / f'{args.lane}.json'
    lane = json.loads(lane_path.read_text())
    upstream = ROOT / lane['upstreamDir']
    manifest = json.loads((upstream / 'manifest.json').read_text())
    for name in [config['grd'], config['grd'] + '.gritdeps', *config['files']]:
        digest = manifest['files'].get(name)
        if digest and hashlib.sha256((src / name).read_bytes()).hexdigest() != digest:
            sys.exit(f'{name} differs from the pristine {args.lane} pin ({lane["version"]})')
    grit = grit_modules(src)
    tclib, node_io = grit[2], grit[4]

    root = parse(grit, src / config['grd'], platforms[0])
    nodes = active_messages(grit, root, config, src)
    absent = sorted(set(config['messages']) - nodes.keys())
    if absent:
        sys.exit(f'No {platforms[0]} variant of: ' + ', '.join(absent))
    paths = {n.GetLang(): n.attrs['path'] for n in root.ActiveDescendants() if isinstance(n, node_io.FileNode)}
    brand = BRAND if android else DESKTOP_BRAND
    messages = []
    for name in config['messages']:
        msg = nodes[name].GetCliques()[0].GetMessage()
        content = msg.GetPresentableContent()
        if not brand.search(content):
            sys.exit(f'{name} no longer names Chrome or Chromium; take it out of interstitial-strings.json')
        english = brand.sub('Blanc', content)
        messages.append({'name': name, 'before': content, 'oldId': msg.GetId(),
                         'newId': tclib.GenerateMessageId(english, msg.GetMeaning()), 'english': english})

    originals, edited, xtbs, missing, unnamed = render(src, config, messages, paths, xtb_dir, brand)
    headers = verify(grit, src, config, edited, xtb_dir, xtbs, messages, platforms, missing)
    report = {'messages': messages, 'languages': len(xtbs),
              'leftInEnglish': {k: sorted(v) for k, v in sorted(missing.items())},
              'carriedWithoutTheName': {k: sorted(v) for k, v in sorted(unnamed.items())}}
    if android:
        report['messages'] = [{k: m[k] for k in ('name', 'file', 'oldId', 'newId')} for m in messages]
    else:
        report['unchangedHeaderSha256'] = headers
    print(json.dumps(report, indent=2))
    if not args.write:
        return
    patch_path.write_text(make_patch(originals, edited), encoding='utf-8')
    if (ROOT / xtb_dir).exists():
        shutil.rmtree(ROOT / xtb_dir)
    write_xtbs(ROOT / xtb_dir, xtbs)
    for name in edited:
        if edited[name] == originals[name]:
            # A scanned file may already be pinned by a different patch.
            continue
        (upstream / name).parent.mkdir(parents=True, exist_ok=True)
        (upstream / name).write_bytes((src / name).read_bytes())
        manifest['files'][name] = hashlib.sha256((src / name).read_bytes()).hexdigest()
    manifest['files'] = dict(sorted(manifest['files'].items()))
    (upstream / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    lane_path.write_text(json.dumps({**lane, 'fileCount': len(manifest['files'])}, indent=2, ensure_ascii=False) + '\n')
    print(f'wrote {patch_path.relative_to(ROOT)}, {len(xtbs)} translation files and the pinned copies')


def render(src, config, messages, paths, xtb_dir, brand):
    """Rewrite just the selected English bodies and emit the matching translation bundles."""
    originals = {name: (src / name).read_text(encoding='utf-8') for name in [config['grd'], *config['files']]}
    edited = dict(originals)
    for msg in messages:
        name = msg['name']
        # The one source occurrence whose text is the active variant's.
        hits = [(f, m) for f in config['files'] for m in re.finditer(MESSAGE.format(name), edited[f], re.S)
                if presentable(m.group(1)) == msg['before']]
        if len(hits) != 1:
            sys.exit(f'{name}: found {len(hits)} source occurrences of its active text, not 1')
        f, m = hits[0]
        edited[f] = edited[f][:m.start(1)] + swap(m.group(1), brand) + edited[f][m.end(1):]
        msg['file'] = f

    grd_dir = (src / config['grd']).parent
    bundles, missing, unnamed = {}, {}, {}
    for lang, path in paths.items():
        xtb = (grd_dir / path).read_text(encoding='utf-8')
        for msg in messages:
            m = re.search(TRANSLATION.format(msg['oldId']), xtb, re.S)
            text = swap(m.group(1), brand) if m else None
            # Google is the service provider in the three Safe Browsing
            # explanations. Elsewhere (e.g. Welsh SSL) it can mean the browser.
            if (text is None or OTHER_NAME.search(text)
                    or ('Google' in text and 'Google Safe Browsing' not in msg['english'])):
                missing.setdefault(lang, []).append(msg['name'])
                continue
            if 'Blanc' not in text:
                # The translation doesn't name the product at all: it carries
                # over as it is, listed for review.
                unnamed.setdefault(lang, []).append(msg['name'])
            bundles.setdefault(lang, []).append((msg, text))
    grd = edited[config['grd']]
    for lang in sorted(bundles):
        line = f'<file path="{paths[lang]}" lang="{lang}" />'
        if grd.count(line) != 1:
            sys.exit(f'{config["grd"]} lists {lang} differently than expected')
        indent = re.search(r'([ \t]*)' + re.escape(line), grd).group(1)
        path = f'{xtb_dir.as_posix()}/interstitial_strings_{lang}.xtb'
        grd = grd.replace(line, f'{line}\n{indent}<file path="../{path}" lang="{lang}" />')
    edited[config['grd']] = grd
    # The grd's list of inputs, which the build checks (grit_info.py --check-grit-deps).
    deps_name = config['grd'] + '.gritdeps'
    originals[deps_name] = edited[deps_name] = (src / deps_name).read_text(encoding='utf-8')
    header = [l for l in originals[deps_name].splitlines() if l.startswith('#')]
    inputs = [l for l in originals[deps_name].splitlines() if l and not l.startswith('#')]
    if inputs != sorted(inputs):
        sys.exit(f'{deps_name} is no longer sorted; update how its new lines are placed')
    inputs = sorted(inputs + [f'{xtb_dir.as_posix()}/interstitial_strings_{lang}.xtb' for lang in bundles])
    edited[deps_name] = '\n'.join(header + inputs) + '\n'
    xtbs = {lang: ''.join(['<?xml version="1.0" ?>\n<!DOCTYPE translationbundle>\n',
                           f'<translationbundle lang="{lang}">\n',
                           *[f'<translation id="{msg["newId"]}">{text}</translation>\n' for msg, text in items],
                           '</translationbundle>\n']) for lang, items in bundles.items()}

    return originals, edited, xtbs, missing, unnamed


def make_patch(originals, edited):
    patch = ''
    for name in edited:
        if edited[name] == originals[name]:
            continue
        diff = difflib.unified_diff(originals[name].splitlines(True), edited[name].splitlines(True),
                                    f'a/{name}', f'b/{name}', n=3)
        patch += f'diff -ruN a/{name} b/{name}\n' + ''.join(diff)
    return patch


def write_xtbs(directory, xtbs):
    directory.mkdir(parents=True)
    for lang, text in xtbs.items():
        (directory / f'interstitial_strings_{lang}.xtb').write_text(text, encoding='utf-8')


def verify(grit, src, config, edited, xtb_dir, xtbs, messages, platforms, missing):
    """Check dependencies, stable resource ids, new translation ids and English fallbacks."""
    with tempfile.TemporaryDirectory(prefix='blanc-interstitial-') as temp:
        work = Path(temp)
        components = src / 'components'
        for p in components.rglob('*.grd*'):
            q = work / p.relative_to(src)
            q.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, q)
        shutil.copytree(components / 'strings', work / 'components' / 'strings', dirs_exist_ok=True)
        for name, text in edited.items():
            (work / name).write_text(text, encoding='utf-8')
        write_xtbs(work / xtb_dir, xtbs)
        stamp = work / 'gritdeps.stamp'
        check = subprocess.run([sys.executable, str(src / 'tools/grit/grit_info.py'), '--check-grit-deps',
                                config['grd'] + '.gritdeps', '--stamp', str(stamp), '--source-root', '.', config['grd']],
                               cwd=work, capture_output=True, text=True)
        if check.returncode != 0:
            sys.exit('grit_info.py --check-grit-deps: ' + (check.stdout + check.stderr)[-2000:])
        headers = {}
        for platform in platforms:
            before = parse(grit, src / config['grd'], platform)
            root = parse(grit, work / config['grd'], platform)
            original = resource_header(before)
            if original != resource_header(root):
                sys.exit(f'{platform}: components_strings.h changed')
            headers[platform] = hashlib.sha256(original.encode()).hexdigest()
            nodes = active_messages(grit, root, config, work)
            for msg in messages:
                if msg['name'] not in nodes and platform != platforms[0]:
                    continue  # Windows-only help on Mac and Linux.
                got = nodes[msg['name']].GetCliques()[0].GetMessage()
                if got.GetId() != msg['newId'] or got.GetPresentableContent() != msg['english']:
                    sys.exit(f'{platform}: {msg["name"]} does not match the expected text and translation id')
            verify_translations(root, nodes, xtbs.keys() | missing.keys(), missing)
        return headers


def verify_translations(root, nodes, languages, missing):
    from grit.constants import DEFAULT_GENDER
    root.RunGatherers()
    for lang in languages:
        for name, node in nodes.items():
            fallback = name in missing.get(lang, ())
            translated = node.GetCliques()[0].HasTranslation(lang, DEFAULT_GENDER)
            if translated != (not fallback):
                sys.exit(f'{name}: unexpected translation coverage in {lang}')
            text = node.Translate(lang, DEFAULT_GENDER)
            if BRAND.search(text) or (fallback and text != node.Translate('en', DEFAULT_GENDER)):
                sys.exit(f'{name} in {lang} reads "{text}"')


if __name__ == '__main__':
    main()
