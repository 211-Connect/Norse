#!/usr/bin/env python3
"""Mask secret values in Playwright report folders before they are published.

usage: scrub-report-secrets.py <report folder>...

The secrets are the values of the environment variables whose names end in PASSWORD, TOKEN or SECRET.
Each file is searched and masked, also inside zip files (traces) and the base64 zip inside the HTML
report. A second pass then reads the result again. When a value is still there, or an HTML report holds
no zip that the script can open, the folders are deleted and the script fails, so nothing is published.
"""
import base64
import html
import io
import json
import os
import re
import shutil
import sys
import urllib.parse
import zipfile
from pathlib import Path

SECRET_NAME = re.compile(r'(PASSWORD|TOKEN|SECRET)$')
SHORTEST_SECRET = 6
MASK = b'***'
BASE64_ZIP = re.compile(rb'(data:application/zip;base64,)([A-Za-z0-9+/]+={0,2})')
ZIP_START = b'PK\x03\x04'


def written_forms(value):
    percent = urllib.parse.quote(value, safe='')
    form = urllib.parse.quote_plus(value, safe='*').replace('~', '%7E')
    return {value, percent, urllib.parse.quote(value, safe="!*'()"), form,
            json.dumps(value)[1:-1], json.dumps(value, ensure_ascii=False)[1:-1], html.escape(value)}


def secret_forms(environment):
    forms = set()
    for name, value in environment.items():
        value = value.strip()
        if SECRET_NAME.search(name) and len(value) >= SHORTEST_SECRET:
            forms |= written_forms(value)
    return sorted((form.encode() for form in forms), key=len, reverse=True)


def rewrite(data, change):
    """`data` with `change` applied to every plain byte string in it, zips opened."""
    if data.startswith(ZIP_START):
        target = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(data)) as source, zipfile.ZipFile(target, 'w') as copy:
            for member in source.infolist():
                copy.writestr(member, rewrite(source.read(member), change))
        return target.getvalue()

    def inner(match):
        return match[1] + base64.b64encode(rewrite(base64.b64decode(match[2]), change))

    return change(BASE64_ZIP.sub(inner, data))


def report_files(folders):
    return [path for folder in folders for path in sorted(folder.rglob('*')) if path.is_file()]


def mask(path, forms):
    found = []

    def change(data):
        for form in forms:
            if form in data:
                found.append(form)
                data = data.replace(form, MASK)
        return data

    masked = rewrite(path.read_bytes(), change)
    if found:
        path.write_bytes(masked)
    return bool(found)


def holds_secret(path, forms):
    found = []

    def look(data):
        found.extend(form for form in forms if form in data)
        return data

    rewrite(path.read_bytes(), look)
    return bool(found)


def is_closed_page(path):
    return path.is_file() and not BASE64_ZIP.search(path.read_bytes())


def scrub(folders, forms):
    masked = sum(mask(path, forms) for path in report_files(folders))
    left = [path for path in report_files(folders) if holds_secret(path, forms)]
    left += [folder / 'index.html' for folder in folders if is_closed_page(folder / 'index.html')]
    return masked, left


def main(argv):
    if not argv:
        sys.exit(__doc__)
    folders = [Path(name) for name in argv if Path(name).is_dir()]
    forms = secret_forms(os.environ)
    try:
        masked, left = scrub(folders, forms)
    except Exception as error:
        masked, left = 0, [f'a file that cannot be read ({type(error).__name__})']
    if left:
        for folder in folders:
            shutil.rmtree(folder, ignore_errors=True)
        sys.exit(f'secrets may still be in: {", ".join(map(str, left))}. The report folders are deleted.')
    print(f'masked secrets in {masked} report file(s)')


if __name__ == '__main__':
    main(sys.argv[1:])
