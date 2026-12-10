#!/usr/bin/env python3
"""Turn a HAR capture of diary.e-schools.by into tools/fixtures.js for the offline test page.
Usage: python3 -I tools/har-to-fixtures.py ~/Downloads/diary.e-schools.by.har
fixtures.js contains the child's real marks; it's gitignored, so keep it local."""
import json, os, sys
from urllib.parse import urlparse

har = json.load(open(sys.argv[1]))
fx, base = {}, None
for e in har['log']['entries']:
    u = urlparse(e['request']['url'])
    t = e['response']['content'].get('text')
    if '/api/v1/' in u.path and t and e['response']['status'] == 200:
        fx[u.path + ('?' + u.query if u.query else '')] = json.loads(t)
        if '/students/' in u.path and '/classes/' in u.path and not base:
            base = u.path
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures.js')
open(out, 'w').write('window.FX=' + json.dumps(fx, ensure_ascii=False) + ';window.APPURL=' + json.dumps(base) + ';')
print(f'{len(fx)} responses -> {out}')
