# Setup: place 4 text-anchored marks on the TEST_versions_prod v1 script
import json, requests
API = "https://pwl-scripts--7ns6fdl4.preview.emergentagent.com/api"
PR, S = "09739042-6fe7-440a-a858-d2060b47599b", "ce6fb24e-c6f7-48c2-b353-9b282b4eaf61"
LX, SND, VID = "1c7997a5-1f73-4066-b88e-8938eb09b8b4", "f7071302-c4ad-4517-8f35-2a9356bb9471", "f4bfa3a9-8a8c-442b-9ec7-15ac76da3e81"
blocks = {b["id"]: b["text"] for b in requests.get(f"{API}/scripts/{S}").json()["blocks"]}
specs = [(LX, "p1-b2", "lantaarnpaal brandt zacht", "TEST_lantaarn"), (SND, "p1-b5", "verdwijnt", "TEST_maan"),
         (VID, "p1-b3", "Opa, waarom is het", "TEST_opa"), (LX, "p1-b6", "Daar beweegt iets", "TEST_beweegt")]
for cid, bid, q, title in specs:
    st = blocks[bid].index(q)
    r = requests.post(f"{API}/marks", json={"production_id": PR, "script_id": S, "category_id": cid, "title": title,
                      "anchor": {"type": "text", "block_id": bid, "start": st, "end": st + len(q), "quote": q, "page": 1}})
    r.raise_for_status(); m = r.json(); print(m["id"], m["display"], title, json.dumps(m["anchor"])[:120])
