#!/usr/bin/env python3
"""Phase 2 spike — ACS + command submit + go-daml eval."""
import os, json, urllib.request, urllib.parse, urllib.error, subprocess, uuid

repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env = {}
for line in open(os.path.join(repo, '.env')):
    line = line.strip()
    if line and not line.startswith('#'):
        k, v = line.split('=', 1)
        env[k] = v

# Token
token_url = 'https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token'
data = urllib.parse.urlencode({
    'grant_type': 'password', 'client_id': 'web-app-ui-hackcanton-01-devnet',
    'username': env['DEVNET_USERNAME'], 'password': env['DEVNET_PASSWORD'],
    'scope': 'openid daml_ledger_api offline_access'
}).encode()
req = urllib.request.Request(token_url, data=data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
tok = json.loads(urllib.request.urlopen(req).read())
AT = tok['access_token']

JSON_API = 'https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services'
WP = '4bd0d569-91b4-40b5-a0c8-0f9f2ba40631::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668'

# ACS with filter+verbose
print("=== ACS (filter + verbose) ===")
req = urllib.request.Request(
    f'{JSON_API}/v2/state/active-contracts',
    data=json.dumps({"filterByParty": WP, "filter": {"filtersByParty": {WP: {}}}, "verbose": True}).encode(),
    headers={'Authorization': f'Bearer {AT}', 'Content-Type': 'application/json'}, method='POST')
acs = json.loads(urllib.request.urlopen(req).read())
print(f"Wallet party contracts: {len(acs)}")
for c in acs[:5]:
    cid = c.get('contractId', c.get('id', '?'))
    tid = c.get('templateId', c.get('template_id', '?'))
    print(f"  {cid}  template: {tid}")

# Command submit with empty commands (test path only)
print("\n=== Command Submit Path ===")
cid = str(uuid.uuid4())
sid = str(uuid.uuid4())
req = urllib.request.Request(
    f'{JSON_API}/v2/commands/submit-and-wait',
    data=json.dumps({"commands": [], "commandId": cid, "actAs": [WP], "readAs": [], "submissionId": sid}).encode(),
    headers={'Authorization': f'Bearer {AT}', 'Content-Type': 'application/json'}, method='POST')
try:
    resp = urllib.request.urlopen(req)
    print(f"submit-and-wait: {resp.status}")
    print(json.dumps(json.loads(resp.read()), indent=2)[:500])
except urllib.error.HTTPError as e:
    body = e.read().decode()
    print(f"submit-and-wait error: {e.code}")
    print(body[:500])

# go-daml evaluation
print("\n=== go-daml Evaluation ===")
# Create a temp module to test
import tempfile
with tempfile.TemporaryDirectory() as tmp:
    os.chdir(tmp)
    subprocess.run(['go', 'mod', 'init', 'test'], capture_output=True)
    r = subprocess.run(['go', 'get', 'github.com/noders-team/go-daml@latest'], 
                       capture_output=True, text=True, timeout=60)
    print(f"go get: {'OK' if r.returncode == 0 else 'FAILED'}")
    print(r.stdout[:300] if r.stdout else r.stderr[:300])
    
    # Check if it compiles
    with open('main.go', 'w') as f:
        f.write('''package main
import (
    "context"
    "fmt"
    daml "github.com/noders-team/go-daml"
)
func main() {
    fmt.Println("go-daml imports OK")
}
''')
    r2 = subprocess.run(['go', 'build', '.'], capture_output=True, text=True)
    print(f"build: {'OK' if r2.returncode == 0 else 'FAILED'}")
    if r2.stderr:
        print(r2.stderr[:500])
    if r2.returncode == 0:
        print("VERDICT: go-daml compiles against latest version")
        print("Would need to verify gRPC connectivity in Phase 3")
    else:
        print("VERDICT: go-daml build failed — fallback to JSON API v2 for everything")

os.chdir(repo)
