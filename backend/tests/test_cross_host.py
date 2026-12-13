# Offline cross-host smoke: machine A (SQLite) exports a package, machine B (fresh SQLite data dir) reopens it.
# Simulates macOS → Windows transfer: package content is OS-independent (POSIX zip paths, SHA-256 blobs, UTF-8 JSON).
from tests._paths import ROOT
import hashlib
import io
import os
import socket
import subprocess
import sys
import time
import zipfile
from pathlib import Path
import pytest
import requests

BACKEND = Path(__file__).resolve().parents[1]


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


@pytest.fixture(scope="module")
def hosts(tmp_path_factory):
    procs, urls = [], []
    for name in ("machine_a", "machine_b"):
        port = free_port()
        env = {k: v for k, v in os.environ.items() if k not in ("MONGO_URL", "DB_NAME")}
        env.update(STORE="sqlite", OWNER_ACCESS="loopback", DATA_DIR=str(tmp_path_factory.mktemp(name)), CORS_ORIGINS="null")
        procs.append(subprocess.Popen([sys.executable, str(BACKEND / "server.py"), "--port", str(port)], cwd=str(BACKEND), env=env,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        urls.append(f"http://127.0.0.1:{port}/api")
    for u in urls:
        for _ in range(60):
            try:
                if requests.get(f"{u}/", timeout=1).json()["store"] == "sqlite":
                    break
            except Exception:
                time.sleep(0.5)
    yield urls
    for p in procs:
        p.terminate()


def test_offline_cross_host_package_roundtrip(hosts):
    a, b = hosts
    sample = next(p for p in requests.get(f"{a}/productions").json() if p["sample"])
    pdf = open(ROOT + "/tests/fixtures/sample_script.pdf", "rb").read()
    requests.post(f"{a}/productions/{sample['id']}/scripts", files={"file": ("ü-script — v2.pdf", pdf, "application/pdf")})
    pkg = requests.get(f"{a}/productions/{sample['id']}/export", params={"fmt": "package", "password": "geheim"}).content
    assert pkg.startswith(b"PWLSSMENC1")
    r = requests.post(f"{b}/packages/import", files={"file": ("x.ssmx", pkg)}, data={"password": "geheim"})
    assert r.status_code == 200, r.text
    pb = r.json()
    ca, cb = requests.get(f"{a}/productions/{sample['id']}").json()["counts"], requests.get(f"{b}/productions/{pb['id']}").json()["counts"]
    assert ca == cb
    sa = {s["sha256"] for s in requests.get(f"{a}/productions/{sample['id']}/scripts").json()}
    for s in requests.get(f"{b}/productions/{pb['id']}/scripts").json():
        assert s["sha256"] in sa
        assert requests.get(f"{b}/scripts/{s['id']}/verify").json()["unchanged"]
        assert hashlib.sha256(requests.get(f"{b}/scripts/{s['id']}/file").content).hexdigest() == s["sha256"]
    plain = requests.get(f"{b}/productions/{pb['id']}/export", params={"fmt": "package"}).content
    assert all("\\" not in n and not n.startswith("/") for n in zipfile.ZipFile(io.BytesIO(plain)).namelist())


def _start(data_dir, port):
    env = {k: v for k, v in os.environ.items() if k not in ("MONGO_URL", "DB_NAME")}
    env.update(STORE="sqlite", OWNER_ACCESS="loopback", DATA_DIR=str(data_dir), CORS_ORIGINS="null")
    p = subprocess.Popen([sys.executable, str(BACKEND / "server.py"), "--port", str(port)], cwd=str(BACKEND), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            requests.get(f"http://127.0.0.1:{port}/api/", timeout=1)
            return p
        except Exception:
            time.sleep(0.5)
    raise RuntimeError("host did not start")


def test_restart_keeps_data_wal(tmp_path):
    port = free_port()
    u = f"http://127.0.0.1:{port}/api"
    p = _start(tmp_path, port)
    pid = requests.post(f"{u}/productions", json={"name": "TEST_persist"}).json()["id"]
    p.kill()
    p.wait()
    p = _start(tmp_path, port)
    try:
        got = requests.get(f"{u}/productions/{pid}").json()
        assert got["name"] == "TEST_persist" and got["counts"]["categories"] == 9
        assert (tmp_path / "project.db").exists()
    finally:
        p.terminate()
