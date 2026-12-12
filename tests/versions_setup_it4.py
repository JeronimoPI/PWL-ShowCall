# Setup for iteration 4: TEST_ production, upload v1, place a VID mark on 'Opa, waarom is het' (prints ids)
import json, requests
API = "https://pwl-scripts--7ns6fdl4.preview.emergentagent.com/api"
p = requests.post(f"{API}/productions", json={"name": "TEST_it4_versions"}).json()
PR = p["id"]
with open("/app/tests/fixtures/version_v1.txt", "rb") as f:
    s = requests.post(f"{API}/productions/{PR}/scripts", files={"file": ("version_v1.txt", f, "text/plain")}).json()
S = s.get("id") or s.get("script", {}).get("id")
cats = requests.get(f"{API}/productions/{PR}/categories").json()
cid = next(c["id"] for c in cats if c["prefix"] == "VID")
blocks = {b["id"]: b["text"] for b in requests.get(f"{API}/scripts/{S}").json()["blocks"]}
q = "Opa, waarom is het"; bid = next(k for k, v in blocks.items() if q in v); st = blocks[bid].index(q)
m = requests.post(f"{API}/marks", json={"production_id": PR, "script_id": S, "category_id": cid, "title": "TEST_opa",
     "anchor": {"type": "text", "block_id": bid, "start": st, "end": st + len(q), "quote": q, "page": 1}}).json()
print(json.dumps({"pid": PR, "sid": S, "mid": m["id"], "display": m["display"]}))
