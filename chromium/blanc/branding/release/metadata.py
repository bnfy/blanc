#!/usr/bin/env python3
"""Blanc for macOS's outer Info.plist. No framework/helper version rewriting."""
import argparse
import base64
import json
import plistlib
import re


def metadata(info, version, build):
    if not re.fullmatch(r'(?:[2-9]|[1-9][0-9]+)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)', version):
        raise ValueError('invalid release version')
    if not 2000 <= build <= 99999:
        raise ValueError('invalid release build')
    result = dict(info)
    # Electron Blanc's bundle ID, which this replaces in place; its own data
    # folder, so Electron's files stay as they are (F0.3).
    result.update(CFBundleIdentifier='me.bnfy.bowser',
                  CFBundleName='Blanc', CFBundleDisplayName='Blanc',
                  CFBundleExecutable='Blanc', CrProductDirName='Blanc Browser',
                  CFBundleShortVersionString=version, CFBundleVersion=str(build),
                  LSMinimumSystemVersion='13.0')
    # The link types Electron Blanc registers: web pages and the tab handoff.
    urls = []
    for entry in result.get('CFBundleURLTypes', []):
        entry = dict(entry)
        entry['CFBundleURLSchemes'] = [s for s in entry.get('CFBundleURLSchemes', [])
            if s in ('http', 'https', 'file', 'blanc-import')]
        if entry['CFBundleURLSchemes']:
            urls.append(entry)
    if not any('blanc-import' in entry['CFBundleURLSchemes'] for entry in urls):
        urls.append({'CFBundleURLName': 'Blanc Tab Handoff', 'CFBundleURLSchemes': ['blanc-import']})
    result['CFBundleURLTypes'] = urls
    return result


def updater_metadata(info, public_key, arch, local_qualification=False):
    try:
        key = base64.b64decode(public_key, validate=True)
    except Exception:
        raise ValueError('invalid updater public key') from None
    if len(key) != 32 or not any(key) or base64.b64encode(key).decode() != public_key:
        raise ValueError('invalid updater public key')
    if arch != 'arm64':
        raise ValueError('Blanc for macOS is Apple Silicon only')
    if not isinstance(local_qualification, bool):
        raise ValueError('invalid local qualification flag')
    result = dict(info)
    # As Electron Blanc does: check without asking first, download by itself,
    # and install at the next quit or restart.
    result.update(SUFeedURL='https://blanc.day/updates/mac/arm64.xml',
                  SUPublicEDKey=public_key, SUVerifyUpdateBeforeExtraction=True,
                  SUShowReleaseNotes=False, SUEnableAutomaticChecks=True,
                  SUAutomaticallyUpdate=True)
    if local_qualification:
        result.update(SUFeedURL='http://127.0.0.1:49262/mac/arm64.xml',
                      BlancLocalQualification=True,
                      NSAppTransportSecurity={'NSAllowsLocalNetworking': True})
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--version', required=True)
    parser.add_argument('--build', required=True, type=int)
    parser.add_argument('--config', required=True)
    args = parser.parse_args()
    with open(args.config) as stream:
        config = json.load(stream)
    with open(args.input, 'rb') as stream:
        result = updater_metadata(metadata(plistlib.load(stream), args.version, args.build),
                                  config['public_key'], config['arch'],
                                  config.get('local_qualification', False))
    with open(args.output, 'wb') as stream:
        plistlib.dump(result, stream)
