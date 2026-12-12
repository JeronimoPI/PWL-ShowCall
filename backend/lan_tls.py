"""LAN host with TLS (ADR-0009): local CA + server certificate for the chosen interface, explicit bind, no 0.0.0.0."""
import argparse
import hashlib
import ipaddress
import os
import socket
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID


def fingerprint(pem: bytes) -> str:
    der = x509.load_pem_x509_certificate(pem).public_bytes(serialization.Encoding.DER)
    h = hashlib.sha256(der).hexdigest().upper()
    return ":".join(h[i:i + 2] for i in range(0, len(h), 2))


def _key():
    return ec.generate_private_key(ec.SECP256R1())


def _pem_key(k):
    return k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())


def ensure_certs(folder: Path, bind_ip: str, hostname: str = None):
    """Create (once) a local CA and (per bind address) a server certificate signed by it. Returns (cert, key, ca) paths."""
    folder.mkdir(parents=True, exist_ok=True)
    ca_crt, ca_key = folder / "ca.crt", folder / "ca.key"
    t0 = datetime.now(timezone.utc) - timedelta(minutes=5)
    if not ca_crt.exists():
        k = _key()
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "PWL Show Script Manager local CA"),
                          x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Painting with Light")])
        cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(k.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(t0).not_valid_after(t0 + timedelta(days=825))
                .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
                .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False), critical=True)
                .sign(k, hashes.SHA256()))
        ca_key.write_bytes(_pem_key(k))
        os.chmod(ca_key, 0o600)
        ca_crt.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    ca = x509.load_pem_x509_certificate(ca_crt.read_bytes())
    ca_k = serialization.load_pem_private_key(ca_key.read_bytes(), None)
    srv_crt, srv_key = folder / f"server-{bind_ip}.crt", folder / f"server-{bind_ip}.key"
    if not srv_crt.exists():
        k = _key()
        sans = [x509.IPAddress(ipaddress.ip_address(bind_ip)), x509.DNSName(hostname or socket.gethostname()), x509.DNSName("localhost")]
        cert = (x509.CertificateBuilder().subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, bind_ip)])).issuer_name(ca.subject)
                .public_key(k.public_key()).serial_number(x509.random_serial_number()).not_valid_before(t0).not_valid_after(t0 + timedelta(days=397))
                .add_extension(x509.SubjectAlternativeName(sans), critical=False)
                .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
                .add_extension(x509.ExtendedKeyUsage([x509.oid.ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
                .sign(ca_k, hashes.SHA256()))
        srv_key.write_bytes(_pem_key(k))
        os.chmod(srv_key, 0o600)
        srv_crt.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    return srv_crt, srv_key, ca_crt


def check_bind(ip: str):
    addr = ipaddress.ip_address(ip)
    if addr.is_unspecified:
        raise SystemExit("ERR_0x1026 refuse to bind 0.0.0.0/:: — choose one LAN interface address (spec 02)")
    return ip


def main():
    ap = argparse.ArgumentParser(description="PWL SSM LAN host (TLS)")
    ap.add_argument("--bind", required=True, help="LAN interface IP, e.g. 192.168.1.20")
    ap.add_argument("--port", type=int, default=8443)
    ap.add_argument("--local-port", type=int, default=8765, help="loopback HTTP port for the desktop UI on this machine")
    ap.add_argument("--hostname", default=None)
    a = ap.parse_args()
    ip = check_bind(a.bind)
    os.environ.update({"SSM_MODE": "lan", "SSM_BIND": ip, "SSM_TLS": "1", "OWNER_ACCESS": "loopback", "SSM_PUBLIC_URL": f"https://{ip}:{a.port}"})
    from core import DATA_DIR
    crt, key, ca = ensure_certs(DATA_DIR / "tls", ip, a.hostname)
    print(f"LAN host https://{ip}:{a.port}  CA fingerprint {fingerprint(ca.read_bytes())}", flush=True)
    import asyncio
    import uvicorn
    app = sys.modules["__main__"].app if hasattr(sys.modules["__main__"], "app") else __import__("server").app
    lan = uvicorn.Server(uvicorn.Config(app, host=ip, port=a.port, ssl_certfile=str(crt), ssl_keyfile=str(key), log_level="warning"))
    local = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=a.local_port, log_level="warning"))

    async def both():
        import signal
        for s in (lan, local):
            s.install_signal_handlers = lambda: None
        def stop(*_):
            for s in (lan, local):
                s.should_exit = True
        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        await asyncio.gather(lan.serve(), local.serve())
    asyncio.run(both())


if __name__ == "__main__":
    main()
