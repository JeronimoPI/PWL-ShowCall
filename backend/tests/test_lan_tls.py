# Gate-2 LAN validation: TLS with local CA, explicit interface binding, no internet, pairing + WebSocket over TLS (T15/T21).
import asyncio
import json
import os
import socket
import ssl
import subprocess
import sys
import time
from pathlib import Path
import pytest
import requests
import websockets
from cryptography import x509

BACKEND = Path(__file__).resolve().parents[1]


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    finally:
        s.close()


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def env_for(tmp):
    env = {k: v for k, v in os.environ.items() if k not in ("MONGO_URL", "DB_NAME", "OWNER_ACCESS")}
    env.update(STORE="sqlite", DATA_DIR=str(tmp), CORS_ORIGINS="null", UI_DIR=str(BACKEND.parent / "desktop" / "ui"))
    return env


@pytest.fixture(scope="module")
def lan(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("lanhost")
    ip, port, lport = lan_ip(), free_port(), free_port()
    p = subprocess.Popen([sys.executable, "lan_tls.py", "--bind", ip, "--port", str(port), "--local-port", str(lport)], cwd=str(BACKEND),
                         env=env_for(tmp), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    ca = tmp / "tls" / "ca.crt"
    for _ in range(80):
        try:
            if requests.get(f"http://127.0.0.1:{lport}/api/", timeout=1).ok:
                break
        except Exception:
            time.sleep(0.25)
    yield {"ip": ip, "url": f"https://{ip}:{port}", "local": f"http://127.0.0.1:{lport}", "ca": str(ca), "tmp": tmp}
    p.terminate()
    try:
        p.wait(5)
    except subprocess.TimeoutExpired:
        p.kill()


def test_refuses_unspecified_bind(tmp_path):
    r = subprocess.run([sys.executable, "lan_tls.py", "--bind", "0.0.0.0", "--port", str(free_port())], cwd=str(BACKEND), env=env_for(tmp_path),
                       capture_output=True, text=True, timeout=60)
    assert r.returncode != 0 and "ERR_0x1016" in (r.stderr + r.stdout)


def test_tls_trusted_only_with_local_ca(lan):
    r = requests.get(f"{lan['url']}/api/lan/info", verify=lan["ca"], timeout=5)
    info = r.json()
    assert r.ok and info["mode"] == "lan" and info["tls"] and info["bind"] == lan["ip"] and info["owner_access"] == "loopback"
    with pytest.raises(requests.exceptions.SSLError):
        requests.get(f"{lan['url']}/api/", timeout=5)
    with pytest.raises(requests.exceptions.ConnectionError):
        requests.get(f"{lan['url'].replace('https', 'http')}/api/productions", timeout=5).json()
    cert = x509.load_pem_x509_certificate(open(next(Path(lan["tmp"], "tls").glob("server-*.crt")), "rb").read())
    sans = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    assert lan["ip"] in [str(i) for i in sans.get_values_for_type(x509.IPAddress)]
    ca_dl = requests.get(f"{lan['url']}/api/lan/ca.crt", verify=lan["ca"], timeout=5).content
    assert ca_dl == open(lan["ca"], "rb").read()
    assert "BEGIN PRIVATE KEY" not in ca_dl.decode()


def test_lan_requires_pairing_and_serves_pwa(lan):
    r = requests.get(f"{lan['url']}/api/productions", verify=lan["ca"], timeout=5)
    assert r.status_code == 401 and r.json()["detail"]["code"] == "ERR_0x1011"
    page = requests.get(f"{lan['url']}/m/p/x", verify=lan["ca"], timeout=5)
    assert page.ok and 'name="ssm-api" content="same-origin"' in page.text
    assert requests.get(f"{lan['url']}/../../etc/passwd", verify=lan["ca"], timeout=5).text.startswith("<!doctype html>")


def test_pair_over_tls_and_live_events(lan):
    L, R = lan["local"] + "/api", lan["url"] + "/api"
    prod = requests.get(f"{L}/productions").json()[0]
    cats = {c["prefix"]: c for c in requests.get(f"{L}/productions/{prod['id']}/categories").json()}
    roles = {r["key"]: r for r in requests.get(f"{L}/productions/{prod['id']}/roles").json()}
    u = requests.post(f"{L}/users", json={"name": "Tablet LX"}).json()
    requests.put(f"{L}/productions/{prod['id']}/members/{u['id']}", json={"role_id": roles["editor_lx"]["id"]})
    code = requests.post(f"{L}/productions/{prod['id']}/pairings", json={"user_id": u["id"]}).json()["code"]
    tok = requests.post(f"{R}/pairing/redeem", json={"code": code, "device_name": "iPad"}, verify=lan["ca"]).json()["token"]
    marks = requests.get(f"{R}/productions/{prod['id']}/marks", headers={"Authorization": f"Bearer {tok}"}, verify=lan["ca"])
    assert marks.ok and marks.json()
    ctx = ssl.create_default_context(cafile=lan["ca"])

    async def run():
        async with websockets.connect(f"wss://{lan['ip']}:{lan['url'].rsplit(':', 1)[1]}/api/productions/{prod['id']}/ws?token={tok}&after=999999",
                                      ssl=ctx, open_timeout=10) as ws:
            while json.loads(await ws.recv())["action"] != "ready":
                pass
            await asyncio.to_thread(requests.post, f"{L}/marks", json={"production_id": prod["id"], "category_id": cats["LX"]["id"], "title": "LAN"})
            return json.loads(await asyncio.wait_for(ws.recv(), 10))
    ev = asyncio.run(run())
    assert ev["entity"] == "mark" and ev["action"] == "create"
