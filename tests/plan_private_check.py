# Check: private note invisible to paired devices (viewer + admin) and absent from the Tasks export
import json, subprocess, sys, requests
API = "https://pwl-scripts--7ns6fdl4.preview.emergentagent.com/api"
pid = sys.argv[1]
out = {}
for role in ("viewer", "admin"):
    r = json.loads(subprocess.check_output(["python3", "/app/tests/collab_helper.py", pid, role, f"TEST_it5_{role}"]))
    tok = requests.post(f"{API}/pairing/redeem", json={"code": r["code"]}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    tasks = requests.get(f"{API}/productions/{pid}/tasks", headers=h)
    arch = requests.get(f"{API}/productions/{pid}/tasks", params={"archived": True}, headers=h)
    titles = [t["title"] for t in tasks.json()] if tasks.ok else tasks.text
    print(role, "tasks:", tasks.status_code, titles, "| archived:", [t["title"] for t in arch.json()] if arch.ok else arch.text)
    exp = requests.get(f"{API}/productions/{pid}/plan-export", params={"what": "tasks", "fmt": "csv"}, headers=h)
    print(role, "export:", exp.status_code, "private in export:", "Prive" in exp.text)
    dash = requests.get(f"{API}/productions/{pid}/task-dashboard", headers=h)
    print(role, "dashboard:", dash.status_code, dash.text[:200])
    out[role] = {"user_id": r["user_id"], "token": tok}
own = requests.get(f"{API}/productions/{pid}/plan-export", params={"what": "tasks", "fmt": "csv"})
print("owner export:", own.status_code, "| private in owner export:", "Prive" in own.text)
print(own.text[:600])
json.dump(out, open("/tmp/it5_devices.json", "w"))
