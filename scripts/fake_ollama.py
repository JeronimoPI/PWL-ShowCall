"""Test stand-in for a local Ollama model (NOT an AI): answers /api/chat with deterministic suggestions so the UI can be tested offline.
Run: python scripts/fake_ollama.py 11434"""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        p = body["messages"][-1]["content"]
        task = p.split("\n", 1)[0]
        blocks = re.findall(r"^\[([\w-]+)\] (.+)$", p.split("Marks:")[0], re.M)
        marks = re.findall(r"^\[([\w-]+)\] (\S+) (\S+) ?(.*)$", p.split("Marks:", 1)[1], re.M) if "Marks:" in p else []
        if "Find places" in task:
            sug = [{"block_id": b, "quote": " ".join(t.split()[:3]), "category": "LX", "title": f"Licht: {' '.join(t.split()[:2])}", "reason": "stemmingswissel"} for b, t in blocks[:3]]
            sug.append({"block_id": "nope", "quote": "x", "category": "LX", "title": "invalid example", "action": "go"})
        elif "Translate" in task:
            lang = re.search(r"Target language: (\w+)", p).group(1)
            sug = [{"mark_id": m[0], "title": f"[{lang}] {m[3] or m[1]}"} for m in marks[:5]]
        elif "category" in task:
            sug = [{"mark_id": m[0], "category": "SND" if m[2] != "SND" else "LX", "reason": "test"} for m in marks[:3]]
        elif "conflict" in task:
            sug = [{"mark_ids": [m[0] for m in marks[:2]], "text": "Twee cues op hetzelfde moment."}] if len(marks) > 1 else []
        else:
            sug = [{"title": "Samenvatting scène", "text": "Korte samenvatting van de selectie.", "priority": "normal"}]
        out = json.dumps({"message": {"role": "assistant", "content": json.dumps({"suggestions": sug}, ensure_ascii=False)}, "prompt_eval_count": len(p) // 4, "eval_count": 60}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def log_message(self, *a):
        pass


HTTPServer(("127.0.0.1", int(sys.argv[1] if len(sys.argv) > 1 else 11434)), H).serve_forever()
