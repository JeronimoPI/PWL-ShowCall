# Helper: dump planning data of a production (marks, timings, groups, deps, checklists)
import json, sys, requests
API = "https://pwl-scripts--7ns6fdl4.preview.emergentagent.com/api"
pid = sys.argv[1]
g = lambda u: requests.get(f"{API}{u}").json()
cats = {c["id"]: c["prefix"] for c in g(f"/productions/{pid}/categories")}
print("CATS", cats)
for m in g(f"/productions/{pid}/marks"):
    print("MARK", m["id"], m["display"], cats.get(m["category_id"]), m.get("title"), m.get("anchor") or m.get("script_id"), m.get("external_cue") or m.get("cue"))
for t in g(f"/productions/{pid}/timings"):
    print("TIMING", t["mark_id"], t.get("section_id"), t["mode"], t["start_ms"], t.get("end_ms"), t.get("planned_ms"), "rev", t["revision"])
for s in g(f"/productions/{pid}/sections"):
    print("SEC", s["id"], s["name"], s["kind"], s.get("parent_id"), s.get("planned_ms"))
for gr in g(f"/productions/{pid}/groups"):
    print("GROUP", gr["id"], gr["name"], gr["mode"], [x["mark_id"] for x in gr["members"]])
for d in g(f"/productions/{pid}/dependencies"):
    print("DEP", d["id"], d["from_mark_id"], d["to_mark_id"], d["kind"], len(d.get("overrides") or []))
for c in g(f"/productions/{pid}/checklists"):
    print("CL", c["id"], c["name"], [(i["id"], i["text"], i["required"]) for i in c["items"]])
for r in g(f"/productions/{pid}/checklist-runs"):
    print("RUN", r["id"], r["checklist_id"], r["session"], r.get("completed_at"))
print("TASKS", len(g(f"/productions/{pid}/tasks")))
print("VARIANTS", [(v["id"], v["name"]) for v in g(f"/productions/{pid}/variants")])
