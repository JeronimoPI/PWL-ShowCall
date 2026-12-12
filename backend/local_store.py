import hashlib
from core import FILES_DIR


# Content-addressed local store (ADR-0003: offline-first desktop keeps source files on the device).
def put(data: bytes) -> str:
    sha = hashlib.sha256(data).hexdigest()
    path = FILES_DIR / sha
    if not path.exists():
        path.write_bytes(data)
    return sha
