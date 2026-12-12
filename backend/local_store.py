import hashlib
import os
import tempfile
from core import FILES_DIR


def atomic_write(path, data: bytes):
    # Write via temp file + fsync + atomic rename (spec 02: never leave half-written files).
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


# Content-addressed local store (ADR-0003: offline-first desktop keeps source files on the device).
def put(data: bytes) -> str:
    sha = hashlib.sha256(data).hexdigest()
    path = FILES_DIR / sha
    if not path.exists():
        atomic_write(path, data)
    return sha
