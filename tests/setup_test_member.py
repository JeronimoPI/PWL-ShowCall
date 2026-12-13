# Creates a TEST_ editor_lx member, pairs it, prints ids/token/pairing code (cleanup: DELETE member + user by id).
import os, json, requests, sys
B = os.environ["BASE"].rstrip("/") + "/api"
P = "c157581b-f1d4-46de-b8e6-e40999a80719"
u = requests.post(f"{B}/users", json={"name": "TEST_Lichttech"}).json()
roles = requests.get(f"{B}/productions/{P}/roles").json()
rid = next(r["id"] for r in roles if r.get("key") == "editor_lx")
print("member", requests.put(f"{B}/productions/{P}/members/{u['id']}", json={"role_id": rid}).status_code)
c1 = requests.post(f"{B}/productions/{P}/pairings", json={"user_id": u["id"]}).json()["code"]
tok = requests.post(f"{B}/pairing/redeem", json={"code": c1}).json()["token"]
c2 = requests.post(f"{B}/productions/{P}/pairings", json={"user_id": u["id"]}).json()["code"]
chs = requests.get(f"{B}/productions/{P}/channels").json()
print(json.dumps({"user_id": u["id"], "token": tok, "mobile_code": c2, "channels": [(c["id"], c["name"], c["kind"]) for c in chs]}))
