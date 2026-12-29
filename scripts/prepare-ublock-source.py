#!/usr/bin/env python3
"""Rebuild a bundled uBO source archive without the one upstream file recorded
for it in ublock/preferred-sources.json (`sourcePreparation`).

Reads the original archive from the component's upstream `url`, never runs
anything in it, and writes nothing unless the result is the pinned archive.
Python 3.13 made the pinned bytes; another version can compress differently.

    python3.13 scripts/prepare-ublock-source.py hsluv-0.1.0 upstream.tar.gz out.tar.gz
"""
import gzip
import hashlib
import io
import json
import pathlib
import sys
import tarfile

RECORD = pathlib.Path(__file__).resolve().parents[1] / 'ublock/preferred-sources.json'


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def prepare(data, preparation):
    """Copy every other member unchanged: name, bytes, mode, type and time."""
    if sha256(data) != preparation['upstreamSha256']:
        raise ValueError('not the recorded upstream archive')
    omitted = preparation['omittedPath']
    output = io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as source:
        if sha256(source.extractfile(omitted).read()) != preparation['omittedSha256']:
            raise ValueError('the omitted file is not the recorded one')
        with tarfile.open(fileobj=output, mode='w', format=tarfile.PAX_FORMAT) as result:
            for member in source.getmembers():
                if member.name != omitted:
                    result.addfile(member, source.extractfile(member) if member.isfile() else None)
    return gzip.compress(output.getvalue(), mtime=0)


def main(name, upstream, destination):
    component = next(entry for entry in json.loads(RECORD.read_text())['components'] if entry['name'] == name)
    prepared = prepare(pathlib.Path(upstream).read_bytes(), component['sourcePreparation'])
    if sha256(prepared) != component['sha256']:
        raise ValueError(f'result {sha256(prepared)} is not the pinned archive')
    pathlib.Path(destination).write_bytes(prepared)
    print(sha256(prepared), destination)


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
