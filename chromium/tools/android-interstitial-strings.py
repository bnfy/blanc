#!/usr/bin/env python3
"""Make Android's warning and error pages name Blanc instead of Chrome or Chromium.

  android-interstitial-strings.py --src <chromium src> [--write]

For each message in android/interstitial-strings.json, takes the variant an
Android build (Chromium branding) uses, swaps Chrome and Chromium for Blanc in
its English text, and carries every language's existing Chromium translation
over with the same swap. A translation that names Chrome some other way
(inflected, in another script, or as Google) is left out, so that language
shows the English text (components strings fall back to English); one that
doesn't name the product carries over as it is. Uses grit from
--src to read the messages and compute their ids, then checks its own output by
parsing the patched files with grit again.

--src must hold Chromium's files as the lane pins them, without the lane's
patches: a build checkout has them applied, so export what the tool reads from
its HEAD first, for example
  git -C SRC archive HEAD tools/grit components/strings $(git -C SRC ls-files \
    'components/*.grd' 'components/*.grdp' 'components/*.gritdeps' \
    'components/**/*.grd' 'components/**/*.grdp') | tar -x -C EXPORT
and pass EXPORT. Review every entry the report lists under
carriedWithoutTheName: those translations carry over unchanged, so none may
name the product, and the test pins the reviewed list.

Without --write it prints what it would write. With --write it writes
patches/android/0130-android-interstitial-wording.patch (the grd, its
.gritdeps list of inputs and the three .grdp files), the pinned copies of
the files the patch changes (upstream-android/, manifest included) and
blanc/android/interstitial_strings/*.xtb. Run it on an unpatched checkout at
the Android lane's pin, then tools/refresh-upstream.py --lane android
--patched-only and tools/refresh-source-map.py.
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
CONFIG = ROOT / 'android' / 'interstitial-strings.json'
PATCH = ROOT / 'patches' / 'android' / '0130-android-interstitial-wording.patch'
XTB_DIR = ROOT / 'blanc' / 'android' / 'interstitial_strings'
# Where the grd finds Blanc's translation files, relative to components/.
XTB_FROM_GRD = '../blanc/android/interstitial_strings'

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
               'CHROMIUM_BUILD': 'chromium', 'ANDROID_JAVA_TAGGED_ONLY': 'true'}

# The product name in Latin letters, not inside a longer word.
BRAND = re.compile(r'(?<![A-Za-z])Chrom(?:ium|e)(?![A-Za-z])')
# The product (or Google) named another way: inflected ("Chromea", "iChrome")
# or in another script. A translation that still has one after the swap is
# left out.
OTHER_NAME = re.compile(r'Chrom|Хром|хром|क्रोम|クローム|크롬|כרום|كروم|کروم|ক্রোম|โครม|குரோம்|Google')
# A placeholder: <ph name="X">$1<ex>…</ex></ph> in a grd, <ph name="X"/> in an xtb.
PLACEHOLDER = re.compile(r'<ph\b[^>]*?(?:/>|>.*?</ph>)', re.S)
MESSAGE = r'<message name="{}"[^>]*>(.*?)</message>'
TRANSLATION = r'<translation id="{}">(.*?)</translation>'


def swap(text):
    """Blanc for every Chrome or Chromium outside placeholders."""
    out, last = [], 0
    for m in PLACEHOLDER.finditer(text):
        out.append(BRAND.sub('Blanc', text[last:m.start()]))
        out.append(m.group(0))
        last = m.end()
    out.append(BRAND.sub('Blanc', text[last:]))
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


def parse(grit, grd):
    grd_reader = grit[0]
    os.environ.update(ENVIRONMENT)
    root = grd_reader.Parse(str(grd), defines=dict(DEFINES), target_platform='android')
    root.SetOutputLanguage('en')
    return root


def active_messages(grit, root, names):
    found = {}
    for node in root.ActiveDescendants():
        if isinstance(node, grit[3].MessageNode) and node.attrs['name'] in names:
            if node.attrs['name'] in found:
                sys.exit(f'{node.attrs["name"]} has more than one Android variant')
            found[node.attrs['name']] = node
    missing = sorted(set(names) - set(found))
    if missing:
        sys.exit('No Android variant of: ' + ', '.join(missing))
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--src', type=Path, required=True)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    src = args.src.resolve()
    config = json.loads(CONFIG.read_text())
    grit = grit_modules(src)
    tclib, node_io = grit[2], grit[4]

    root = parse(grit, src / config['grd'])
    nodes = active_messages(grit, root, config['messages'])
    originals = {name: (src / name).read_text(encoding='utf-8') for name in [config['grd'], *config['files']]}
    edited = dict(originals)
    messages = []
    for name in config['messages']:
        msg = nodes[name].GetCliques()[0].GetMessage()
        content, meaning = msg.GetPresentableContent(), msg.GetMeaning()
        if not BRAND.search(content):
            sys.exit(f'{name} no longer names Chrome or Chromium; take it out of {CONFIG.name}')
        english = BRAND.sub('Blanc', content)
        # The one source occurrence whose text is the Android variant's.
        hits = [(f, m) for f in config['files'] for m in re.finditer(MESSAGE.format(name), edited[f], re.S)
                if presentable(m.group(1)) == content]
        if len(hits) != 1:
            sys.exit(f'{name}: found {len(hits)} source occurrences of its Android text, not 1')
        f, m = hits[0]
        edited[f] = edited[f][:m.start(1)] + swap(m.group(1)) + edited[f][m.end(1):]
        messages.append({'name': name, 'file': f, 'oldId': msg.GetId(),
                         'newId': tclib.GenerateMessageId(english, meaning), 'english': english})

    # Every language's translation, carried over with the name swapped.
    files = [n for n in root.ActiveDescendants() if isinstance(n, node_io.FileNode)]
    grd_dir = (src / config['grd']).parent
    bundles, missing, unnamed, paths = {}, {}, {}, {}
    for file_node in files:
        lang = file_node.GetLang()
        paths[lang] = file_node.attrs['path']
        xtb = (grd_dir / file_node.attrs['path']).read_text(encoding='utf-8')
        for msg in messages:
            m = re.search(TRANSLATION.format(msg['oldId']), xtb, re.S)
            text = swap(m.group(1)) if m else None
            if text is None or OTHER_NAME.search(text):
                # No translation, or one that still names Chrome after the swap
                # (inflected, in another script, or as Google): grit falls back
                # to the English text, which names Blanc.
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
        grd = grd.replace(line, f'{line}\n{indent}<file path="{XTB_FROM_GRD}/interstitial_strings_{lang}.xtb" lang="{lang}" />')
    edited[config['grd']] = grd
    # The grd's list of inputs, which the build checks (grit_info.py --check-grit-deps).
    deps_name = config['grd'] + '.gritdeps'
    originals[deps_name] = edited[deps_name] = (src / deps_name).read_text(encoding='utf-8')
    header = [l for l in originals[deps_name].splitlines() if l.startswith('#')]
    inputs = [l for l in originals[deps_name].splitlines() if l and not l.startswith('#')]
    if inputs != sorted(inputs):
        sys.exit(f'{deps_name} is no longer sorted; update how its new lines are placed')
    inputs = sorted(inputs + [f'blanc/android/interstitial_strings/interstitial_strings_{lang}.xtb' for lang in bundles])
    edited[deps_name] = '\n'.join(header + inputs) + '\n'
    xtbs = {lang: ''.join(['<?xml version="1.0" ?>\n<!DOCTYPE translationbundle>\n',
                           f'<translationbundle lang="{lang}">\n',
                           *[f'<translation id="{msg["newId"]}">{text}</translation>\n' for msg, text in items],
                           '</translationbundle>\n']) for lang, items in bundles.items()}

    verify(grit, src, config, edited, xtbs, messages)

    patch = ''
    for name in edited:
        if edited[name] == originals[name]:
            continue
        diff = difflib.unified_diff(originals[name].splitlines(True), edited[name].splitlines(True),
                                    f'a/{name}', f'b/{name}', n=3)
        patch += f'diff -ruN a/{name} b/{name}\n' + ''.join(diff)
    report = {'messages': [{k: v for k, v in m.items() if k != 'english'} for m in messages],
              'languages': len(bundles), 'leftInEnglish': {k: sorted(v) for k, v in sorted(missing.items())},
              'carriedWithoutTheName': {k: sorted(v) for k, v in sorted(unnamed.items())}}
    print(json.dumps(report, indent=2))
    if not args.write:
        return
    PATCH.write_text(patch, encoding='utf-8')
    if XTB_DIR.exists():
        shutil.rmtree(XTB_DIR)
    XTB_DIR.mkdir(parents=True)
    for lang, text in xtbs.items():
        (XTB_DIR / f'interstitial_strings_{lang}.xtb').write_text(text, encoding='utf-8')
    lane = json.loads((ROOT / 'lanes' / 'android.json').read_text())
    upstream = ROOT / lane['upstreamDir']
    manifest = json.loads((upstream / 'manifest.json').read_text())
    for name in edited:
        if edited[name] == originals[name]:
            # A file the patch no longer changes needs no pin.
            manifest['files'].pop(name, None)
            (upstream / name).unlink(missing_ok=True)
            continue
        (upstream / name).parent.mkdir(parents=True, exist_ok=True)
        (upstream / name).write_bytes((src / name).read_bytes())
        manifest['files'][name] = hashlib.sha256((src / name).read_bytes()).hexdigest()
    manifest['files'] = dict(sorted(manifest['files'].items()))
    (upstream / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    (ROOT / 'lanes' / 'android.json').write_text(json.dumps({**lane, 'fileCount': len(manifest['files'])}, indent=2, ensure_ascii=False) + '\n')
    print(f'wrote {PATCH.relative_to(ROOT)}, {len(xtbs)} translation files and the pinned copies')


def verify(grit, src, config, edited, xtbs, messages):
    """Parse the patched files with grit: each message has its new id, and a
    Blanc translation reaches it in German, French, Spanish, Italian and
    Brazilian Portuguese."""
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
        (work / 'blanc' / 'android' / 'interstitial_strings').mkdir(parents=True)
        for lang, text in xtbs.items():
            (work / 'blanc/android/interstitial_strings' / f'interstitial_strings_{lang}.xtb').write_text(text, encoding='utf-8')
        stamp = work / 'gritdeps.stamp'
        check = subprocess.run([sys.executable, str(src / 'tools/grit/grit_info.py'), '--check-grit-deps',
                                config['grd'] + '.gritdeps', '--stamp', str(stamp), '--source-root', '.', config['grd']],
                               cwd=work, capture_output=True, text=True)
        if check.returncode != 0:
            sys.exit('grit_info.py --check-grit-deps: ' + (check.stdout + check.stderr)[-2000:])
        root = parse(grit, work / config['grd'])
        nodes = active_messages(grit, root, config['messages'])
        for msg in messages:
            got = nodes[msg['name']].GetCliques()[0].GetMessage()
            if got.GetId() != msg['newId'] or got.GetPresentableContent() != msg['english']:
                sys.exit(f'{msg["name"]}: the patched file gives id {got.GetId()}, not {msg["newId"]}')
        from grit.constants import DEFAULT_GENDER  # noqa: E402
        checked = ['de', 'fr', 'es', 'it', 'pt-BR']
        for node in root.ActiveDescendants():
            if isinstance(node, grit[4].FileNode) and node.GetLang() not in checked:
                node.DisableLoading()
        root.SetOutputLanguage('en')
        root.RunGatherers()
        for lang in checked:
            for msg in messages:
                clique = nodes[msg['name']].GetCliques()[0]
                if not clique.HasTranslation(lang, DEFAULT_GENDER):
                    sys.exit(f'{msg["name"]} has no {lang} translation')
                text = clique.MessageForLanguageAndGender(lang, DEFAULT_GENDER).GetRealContent()
                if BRAND.search(text):
                    sys.exit(f'{msg["name"]} in {lang} reads "{text}"')


if __name__ == '__main__':
    main()
