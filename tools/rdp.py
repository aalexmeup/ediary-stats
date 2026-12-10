#!/usr/bin/env python3
"""Minimal Firefox Remote Debugging Protocol client: evaluate JS in the diary tab (and list addons)."""
import json, socket, sys

PORT = 6111
s = socket.create_connection(('127.0.0.1', PORT), timeout=60)
buf = b''

def recv():
    global buf
    while True:
        if b':' in buf:
            n, rest = buf.split(b':', 1)
            n = int(n)
            if len(rest) >= n:
                buf = rest[n:]
                return json.loads(rest[:n])
        chunk = s.recv(65536)
        if not chunk:
            raise SystemExit('connection closed')
        buf += chunk

def send(p):
    d = json.dumps(p).encode()
    s.sendall(str(len(d)).encode() + b':' + d)

def req(p, want=None):
    send(p)
    while True:
        r = recv()
        if r.get('from') == p['to'] and (want is None or want in r or 'error' in r):
            return r

recv()  # greeting
mode = sys.argv[1]
if mode == 'addons':
    r = req({'to': 'root', 'type': 'listAddons'}, 'addons')
    for a in r.get('addons', []):
        print(a.get('name'), '|', a.get('id'), '|', a.get('actor'))
    raise SystemExit
tabs = req({'to': 'root', 'type': 'listTabs'}, 'tabs')['tabs']
for t in tabs:
    print('TAB', t.get('url'), file=sys.stderr)
tab = next((t for t in reversed(tabs) if '#/diary' in (t.get('url') or '')), None)
if not tab:
    raise SystemExit('diary tab not found')
tgt = req({'to': tab['actor'], 'type': 'getTarget'}, 'frame')['frame']
console = tgt['consoleActor']
code = sys.argv[2]
r = req({'to': console, 'type': 'evaluateJSAsync', 'text': code}, 'resultID')
rid = r['resultID']
while True:
    m = recv()
    if m.get('type') == 'evaluationResult' and m.get('resultID') == rid:
        res = m.get('result')
        if isinstance(res, dict):
            res = res.get('preview') or res.get('class') or res
        print(json.dumps({'result': res, 'exception': m.get('exceptionMessage')}, ensure_ascii=False))
        break
