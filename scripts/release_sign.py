"""Release signing (gate 6): ed25519 over the release manifest. Dev/test key only until PWL provides its own (+ Apple/Windows certs).
  python scripts/release_sign.py keygen  KEYFILE             → private key hex in KEYFILE, prints public key hex (add to backend/release_keys.json)
  python scripts/release_sign.py manifest DIST VERSION CHANNEL → DIST/manifest.json (+ sha256 of every file)
  python scripts/release_sign.py sign KEYFILE FILE           → FILE.sig (base64)
  python scripts/release_sign.py plugin KEYFILE PLUGIN_DIR   → writes the signature into PLUGIN_DIR/manifest.json
Key from env RELEASE_SIGNING_KEY (hex) when KEYFILE is '-'."""
import base64
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def key(path):
    hx = os.environ["RELEASE_SIGNING_KEY"] if path == "-" else Path(path).read_text().strip()
    return Ed25519PrivateKey.from_private_bytes(bytes.fromhex(hx))


def pub_hex(k):
    return k.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw).hex()


cmd = sys.argv[1]
if cmd == "keygen":
    k = Ed25519PrivateKey.generate()
    Path(sys.argv[2]).write_text(k.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption()).hex())
    print(pub_hex(k))
elif cmd == "manifest":
    dist, version, channel = Path(sys.argv[2]), sys.argv[3], sys.argv[4]
    files = [{"name": f.name, "sha256": hashlib.sha256(f.read_bytes()).hexdigest(), "size": f.stat().st_size}
             for f in sorted(dist.iterdir()) if f.is_file() and f.name not in ("manifest.json", "manifest.json.sig")]
    m = {"version": version, "channel": channel, "files": files, "min_schema": 6, "max_from_schema": 6, "created": datetime.now(timezone.utc).isoformat()}
    (dist / "manifest.json").write_text(json.dumps(m, indent=1))
elif cmd == "sign":
    f = Path(sys.argv[3])
    Path(f"{f}.sig").write_text(base64.b64encode(key(sys.argv[2]).sign(f.read_bytes())).decode())
elif cmd == "plugin":
    d = Path(sys.argv[3])
    m = json.loads((d / "manifest.json").read_text())
    code = (d / m.get("entry", "plugin.py")).read_bytes()
    body = json.dumps({"name": m["name"], "version": m["version"], "sha256": hashlib.sha256(code).hexdigest()}, sort_keys=True).encode()
    m["signature"] = base64.b64encode(key(sys.argv[2]).sign(body)).decode()
    (d / "manifest.json").write_text(json.dumps(m, indent=1))
