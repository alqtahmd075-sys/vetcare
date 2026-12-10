#!/usr/bin/env python3
"""Deploy the current tree to the Vercel project 'vetcare' (production).

Usage:
    export VERCEL_TOKEN=...        # required
    python3 build-assets.js        # regenerate api/assets.js first (node)
    python3 deploy.py

The token is the Vercel deploy token kept in the vault; on this machine it is
readable as a file, e.g.
    export VERCEL_TOKEN=$(cat /home/sandbox/.vault/vercel-deploy-token-alhady-10-dec-0bb356/password)
(list /home/sandbox/.vault and look for the entry whose name mentions vercel).

The Turso database URL and auth token are already set as project env vars in
Vercel, so this script does not need them.
"""
import json, os, pathlib, sys, time, urllib.error, urllib.request

TOKEN = os.environ.get('VERCEL_TOKEN', '').strip()
PROJ = os.environ.get('VERCEL_PROJECT', 'vetcare')
ROOT = pathlib.Path(__file__).resolve().parent
SKIP_DIRS = {'node_modules', '.git'}
SKIP_EXT = {'.jpg', '.jpeg', '.png', '.gif', '.ico', '.webp', '.woff', '.woff2', '.ttf'}

if not TOKEN:
    sys.exit('VERCEL_TOKEN is not set')


def api(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request('https://api.vercel.com' + path, data=data, method=method,
                                 headers={'Authorization': 'Bearer ' + TOKEN,
                                          'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or '{}')


files = []
for p in sorted(ROOT.rglob('*')):
    rel = p.relative_to(ROOT)
    if not p.is_file() or any(part in SKIP_DIRS for part in rel.parts):
        continue
    if p.suffix.lower() in SKIP_EXT:
        continue  # binary assets are embedded in api/assets.js by build-assets.js
    files.append({'file': str(rel), 'data': p.read_text()})

print('uploading', len(files), 'files')
s, r = api('POST', '/v13/deployments', {
    'name': PROJ, 'files': files, 'target': 'production',
    'projectSettings': {'framework': None, 'buildCommand': None,
                        'installCommand': None, 'outputDirectory': None}})
print('deploy', s, r.get('error') or r.get('id'))
did = r.get('id')
if not did:
    sys.exit(1)
for i in range(40):
    time.sleep(6)
    s2, d = api('GET', '/v13/deployments/' + did)
    st = d.get('readyState') or d.get('status')
    print('poll', i, st)
    if st in ('READY', 'ERROR', 'CANCELED'):
        print('url', d.get('url'), 'alias', d.get('alias'))
        if st == 'ERROR':
            print('errorMessage', d.get('errorMessage'))
        break
