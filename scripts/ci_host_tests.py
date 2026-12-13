"""CI / local: start the desktop host from source on SQLite (offline, no MongoDB, no cloud keys) and run all host test suites.
Cross-platform (Windows, macOS, Linux). Exit code = pytest exit code. Usage: python scripts/ci_host_tests.py"""
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
UNIT = ["tests/test_core.py", "tests/test_store_sqlite.py", "tests/test_cross_host.py", "tests/test_reliability.py", "tests/test_standalone_build.py"]
API = ["tests/test_acceptance.py", "tests/test_collab.py", "tests/test_production.py", "tests/test_live.py", "tests/test_advanced.py", "tests/test_ssm_api.py", "tests/test_signoff.py"]

s = socket.socket()
s.bind(("127.0.0.1", 0))
port = s.getsockname()[1]
s.close()
data = tempfile.mkdtemp(prefix="ssm-ci-")
base_env = {k: v for k, v in os.environ.items() if k not in ("MONGO_URL", "DB_NAME", "EMERGENT_LLM_KEY")}
env = {**base_env, "STORE": "sqlite", "OWNER_ACCESS": "loopback", "DATA_DIR": data, "CORS_ORIGINS": "*", "SSM_TEST_HOOKS": "1"}
host = subprocess.Popen([sys.executable, "server.py", "--port", str(port)], cwd=BACKEND, env=env)
try:
    for _ in range(60):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/api/productions", timeout=1)
            break
        except OSError:
            time.sleep(0.5)
    else:
        sys.exit("host did not start")
    test_env = {**env, "SSM_API_BASE": f"http://127.0.0.1:{port}", "DATA_DIR": tempfile.mkdtemp(prefix="ssm-ci-unit-")}
    rc = subprocess.call([sys.executable, "-m", "pytest", *UNIT, *API, "-n", "0", "-q", "-p", "no:cacheprovider"], cwd=BACKEND, env=test_env)
finally:
    host.terminate()
sys.exit(rc)
