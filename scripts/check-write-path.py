#!/usr/bin/env python3
"""Quick DevNet checks that don't need party allocation."""
import os, json, urllib.request, urllib.error, subprocess, sys

repo = os.environ.get('REPO_ROOT', os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
env_file = os.path.join(repo, '.env')
for line in open(env_file):
    line = line.strip()
    if line and not line.startswith('#'):
        k, v = line.split('=', 1)
        os.environ[k] = v

# Get token
token_url = 'https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token'
data = urllib.parse.urlencode({
    'grant_type': 'password',
    'client_id': 'web-app-ui-hackcanton-01-devnet',
    'username': os.environ['DEVNET_USERNAME'],
    'password': os.environ['DEVNET_PASSWORD'],
    'scope': 'openid daml_ledger_api offline_access'
}).encode()
req = urllib.request.Request(token_url, data=data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
tok = json.loads(urllib.request.urlopen(req).read())
ACCESS_TOKEN = tok['access_token']
print(f"Token TTL: {tok['expires_in']}s  refresh_expires_in: {tok.get('refresh_expires_in', 'N/A')}")

AUTH = f'Bearer {ACCESS_TOKEN}'
JSON_API = 'https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services'
WP = '4bd0d569-91b4-40b5-a0c8-0f9f2ba40631::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668'

def get(path):
    req = urllib.request.Request(f'{JSON_API}{path}', headers={'Authorization': AUTH})
    return json.loads(urllib.request.urlopen(req).read())

def post(path, body=None, content_type='application/json'):
    b = json.dumps(body).encode() if body else None
    req = urllib.request.Request(f'{JSON_API}{path}', data=b, headers={'Authorization': AUTH, 'Content-Type': content_type}, method='POST')
    return json.loads(urllib.request.urlopen(req).read())

# 1. Package list
print("\n=== Packages ===")
pkgs = get('/v2/packages')
pids = pkgs.get('packageIds', pkgs.get('packages', []))
print(f"Total: {len(pids)}")
for p in pids:
    if 'solum' in p.lower():
        print(f"  solum: {p}")

# 2. Try DAR upload  
print("\n=== DAR Upload ===")
dar_path = os.path.join(repo, '.daml', 'dist', 'solum-canton-0.1.0.dar')
if os.path.exists(dar_path):
    try:
        with open(dar_path, 'rb') as f:
            data = f.read()
        result = post('/v2/dars?vetAllPackages=true', body=None, content_type='application/octet-stream')
        # Actually we need raw bytes not JSON
        req = urllib.request.Request(
            f'{JSON_API}/v2/dars?vetAllPackages=true',
            data=data,
            headers={'Authorization': AUTH, 'Content-Type': 'application/octet-stream'},
            method='POST'
        )
        resp = urllib.request.urlopen(req)
        print(f"Upload OK: {resp.status}")
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        print(f"Upload failed: {e.code} — {body[:300]}")
else:
    print(f"DAR not found at {dar_path}")

# 3. ACS read for wallet party
print("\n=== Wallet Party ACS ===")
acs = post('/v2/state/active-contracts', body={'filterByParty': WP})
contracts = acs.get('activeContracts', [])
print(f"Active contracts: {len(contracts)}")
for c in contracts[:3]:
    print(f"  {c.get('contractId','?')[:40]}... {c.get('templateId','?')}")

# 4. Token refresh
print("\n=== Token Refresh ===")
refresh_data = urllib.parse.urlencode({
    'grant_type': 'refresh_token',
    'client_id': 'web-app-ui-hackcanton-01-devnet',
    'refresh_token': tok['refresh_token']
}).encode()
req = urllib.request.Request(token_url, data=refresh_data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
try:
    new_tok = json.loads(urllib.request.urlopen(req).read())
    print(f"Refresh OK, new TTL: {new_tok['expires_in']}s")
except urllib.error.HTTPError as e:
    body = e.read().decode()
    print(f"Refresh failed: {e.code} — {body[:200]}")

# 5. Evaluation: go-daml dependency availability
print("\n=== go-daml availability ===")
try:
    result = subprocess.run(['go', 'list', '-m', 'github.com/noders-team/go-daml@latest'], 
                          capture_output=True, text=True, timeout=15)
    if result.returncode == 0:
        print(f"go-daml available: {result.stdout.strip()}")
    else:
        # Try without @latest
        result2 = subprocess.run(['go', 'list', 'github.com/noders-team/go-daml@latest'],
                               capture_output=True, text=True, timeout=15)
        if result2.returncode == 0:
            print(f"go-daml: {result2.stdout.strip()}")
        else:
            print(f"go-daml not fetchable: {result2.stderr[:200] if result2.stderr else result.stdout[:200]}")
except FileNotFoundError:
    print("Go not installed")
except Exception as e:
    print(f"go-daml check failed: {e}")

# 6. Validator API
print("\n=== Validator API ===")
validator = 'https://validator-api-http.validator.hackcanton-01.devnet.naas.noders.services'
req = urllib.request.Request(f'{validator}/api/validator/v0/register', headers={'Authorization': AUTH})
try:
    resp = urllib.request.urlopen(req)
    print(f"Validator OK: {resp.status}")
except urllib.error.HTTPError as e:
    print(f"Validator: {e.code} — {e.read().decode()[:200]}")

# 7. Check if we can query packages by name (for token-standard later)
print("\n=== Package Name Query ===")
try:
    pkg_q = post('/v2/interactive-submission/preferred-package-version', body={
        'packageName': 'splice-api-token-allocation-v1',
        'parties': [WP]
    })
    print(f"Token allocation package: {pkg_q}")
except urllib.error.HTTPError as e:
    print(f"Package query: {e.code} — {e.read().decode()[:200]}")
