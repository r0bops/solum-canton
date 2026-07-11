#!/usr/bin/env python3
"""Phase 2 DevNet spike — API exploration and findings."""
import os, json, urllib.request, urllib.parse, urllib.error, time, uuid

repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Load env
env = {}
for line in open(os.path.join(repo, '.env')):
    line = line.strip()
    if line and not line.startswith('#'):
        k, v = line.split('=', 1)
        env[k] = v

# Get token
token_url = 'https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token'
data = urllib.parse.urlencode({
    'grant_type': 'password',
    'client_id': 'web-app-ui-hackcanton-01-devnet',
    'username': env['DEVNET_USERNAME'],
    'password': env['DEVNET_PASSWORD'],
    'scope': 'openid daml_ledger_api offline_access'
}).encode()
req = urllib.request.Request(token_url, data=data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
tok = json.loads(urllib.request.urlopen(req).read())
AT = tok['access_token']
RT = tok['refresh_token']

JSON_API = 'https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services'
WP = '4bd0d569-91b4-40b5-a0c8-0f9f2ba40631::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668'

RESULTS = {}

def get(path):
    req = urllib.request.Request(f'{JSON_API}{path}', headers={'Authorization': f'Bearer {AT}'})
    return json.loads(urllib.request.urlopen(req).read())

# Step 1: Token TTL
print("=== 1. Token ===")
RESULTS['token_ttl_s'] = tok['expires_in']
RESULTS['refresh_expires_in'] = tok.get('refresh_expires_in', 0)
print(f"  TTL: {tok['expires_in']}s  refresh_expires_in: {tok.get('refresh_expires_in',0)}")

# Step 2: Authenticated user + rights
print("\n=== 2. User ===")
user = get('/v2/authenticated-user')
uid = user['user']['id']
RESULTS['user_id'] = uid
print(f"  userId: {uid}")
print(f"  primaryParty: {user['user']['primaryParty']}")

rights = get(f'/v2/users/{uid}/rights')
RESULTS['user_rights'] = [r['kind'] for r in rights.get('rights', [])]
print(f"  rights: {RESULTS['user_rights']}")

# Step 3: Party allocation
print("\n=== 3. Party Allocation ===")
try:
    resp = urllib.request.Request(
        f'{JSON_API}/v2/parties',
        data=json.dumps({"partyIdHint":"solum-spike-test","userId":uid,"identityProviderId":""}).encode(),
        headers={'Authorization': f'Bearer {AT}', 'Content-Type': 'application/json'},
        method='POST'
    )
    result = json.loads(urllib.request.urlopen(resp).read())
    RESULTS['party_allocation'] = 'OK'
    RESULTS['spike_party'] = result.get('party')
    print(f"  OK: {RESULTS['spike_party']}")
except urllib.error.HTTPError as e:
    body = e.read().decode()
    RESULTS['party_allocation'] = f'DENIED ({e.code})'
    print(f"  DENIED: {e.code} — {body[:200]}")

# Step 4: DAR upload
print("\n=== 4. DAR Upload ===")
dar_path = os.path.join(repo, '.daml', 'dist', 'solum-canton-0.1.0.dar')
if os.path.exists(dar_path):
    with open(dar_path, 'rb') as f:
        dar_bytes = f.read()
    try:
        req = urllib.request.Request(
            f'{JSON_API}/v2/dars?vetAllPackages=true',
            data=dar_bytes,
            headers={'Authorization': f'Bearer {AT}', 'Content-Type': 'application/octet-stream'},
            method='POST'
        )
        resp = urllib.request.urlopen(req)
        RESULTS['dar_upload'] = f'OK ({resp.status})'
        print(f"  OK: {resp.status}")
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        RESULTS['dar_upload'] = f'DENIED ({e.code})'
        print(f"  DENIED: {e.code}")
else:
    RESULTS['dar_upload'] = 'DAR_NOT_FOUND'
    print(f"  DAR not at {dar_path}")

# Step 5: Packages
print("\n=== 5. Packages ===")
pkgs = get('/v2/packages')
RESULTS['package_count'] = len(pkgs.get('packageIds', pkgs.get('packages', [])))
print(f"  Count: {RESULTS['package_count']}")

# Step 6: ACS read
print("\n=== 6. ACS Read ===")
try:
    req = urllib.request.Request(
        f'{JSON_API}/v2/state/active-contracts',
        data=json.dumps({"filterByParty": WP, "verbose": True}).encode(),
        headers={'Authorization': f'Bearer {AT}', 'Content-Type': 'application/json'},
        method='POST'
    )
    acs = json.loads(urllib.request.urlopen(req).read())
    RESULTS['acs_read'] = 'OK'
    RESULTS['wallet_contracts'] = len(acs) if isinstance(acs, list) else len(acs.get('activeContracts', []))
    print(f"  OK, {RESULTS['wallet_contracts']} contracts for wallet party")
except urllib.error.HTTPError as e:
    body = e.read().decode()
    RESULTS['acs_read'] = f'ERROR ({e.code}): {body[:200]}'
    print(f"  ERROR: {e.code}")

# Step 7: Command submission (read-only, to validate the path)
print("\n=== 7. Command Submit ===")
# Just test the endpoint accepts our token, even without packages
try:
    req = urllib.request.Request(
        f'{JSON_API}/v2/commands/submit-and-wait',
        data=json.dumps({
            "commands": [],
            "commandId": str(uuid.uuid4()),
            "actAs": [WP],
            "readAs": [],
            "submissionId": str(uuid.uuid4())
        }).encode(),
        headers={'Authorization': f'Bearer {AT}', 'Content-Type': 'application/json'},
        method='POST'
    )
    resp = urllib.request.urlopen(req)
    RESULTS['command_submit'] = f'OK ({resp.status})'
    print(f"  OK: {resp.status}")
except urllib.error.HTTPError as e:
    body = e.read().decode()
    RESULTS['command_submit'] = f'ERROR ({e.code})'
    print(f"  ERROR: {e.code} — {body[:200]}")

# Step 8: Token refresh
print("\n=== 8. Token Refresh ===")
time.sleep(1)
refresh_data = urllib.parse.urlencode({
    'grant_type': 'refresh_token',
    'client_id': 'web-app-ui-hackcanton-01-devnet',
    'refresh_token': RT
}).encode()
req = urllib.request.Request(token_url, data=refresh_data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
try:
    new_tok = json.loads(urllib.request.urlopen(req).read())
    RESULTS['token_refresh'] = f'OK (new TTL={new_tok["expires_in"]}s)'
    print(f"  OK: new TTL={new_tok['expires_in']}s")
except urllib.error.HTTPError as e:
    body = e.read().decode()
    RESULTS['token_refresh'] = f'FAIL ({e.code}): {body[:200]}'
    print(f"  FAIL: {e.code} — {body[:200]}")

# Step 9: Check go availability
print("\n=== 9. Go + go-daml ===")
import subprocess, shutil
go_path = shutil.which('go')
RESULTS['go_installed'] = go_path
print(f"  Go: {go_path or 'NOT FOUND'}")
if go_path:
    # Fetch go-daml
    r = subprocess.run(['go', 'list', '-m', '-json', 'github.com/noders-team/go-daml@latest'],
                       capture_output=True, text=True, timeout=30)
    if r.returncode == 0:
        info = json.loads(r.stdout)
        RESULTS['go_daml'] = info.get('Version', 'available')
        print(f"  go-daml: {RESULTS['go_daml']}")
    else:
        RESULTS['go_daml'] = f'no (go list error: {r.stderr[:100]})'
        print(f"  go-daml: {RESULTS['go_daml']}")

print("\n=== Findings Summary ===")
print(json.dumps(RESULTS, indent=2))
