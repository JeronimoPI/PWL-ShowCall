# Helper: create TEST_ user, membership with role key, and one-time pairing code (prints JSON)
import json, sys, requests
API = "https://pwl-scripts--7ns6fdl4.preview.emergentagent.com/api"
pid, rolekey, name = sys.argv[1], sys.argv[2], sys.argv[3]
roles = requests.get(f"{API}/productions/{pid}/roles").json()
rid = next(r["id"] for r in roles if r.get("key") == rolekey)
u = requests.post(f"{API}/users", json={"name": name}).json()
requests.put(f"{API}/productions/{pid}/members/{u['id']}", json={"role_id": rid}).raise_for_status()
c = requests.post(f"{API}/productions/{pid}/pairings", json={"user_id": u["id"]}).json()
print(json.dumps({"user_id": u["id"], "code": c["code"]}))
