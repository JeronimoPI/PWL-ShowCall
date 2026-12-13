"""Isolated plugin runner (gate 6): stdin JSON → plugin.run(data) → stdout JSON. Runs in a separate process with no network,
no host API, CPU/memory limits and a 5 s timeout enforced by the host. Crashes stay inside this process."""
import json
import os
import runpy
import socket
import sys


def _no_net(*a, **k):
    raise PermissionError("network is not available to plugins")


def main():
    try:  # POSIX limits; on Windows the host-enforced 5 s timeout and process boundary still apply
        import resource
        resource.setrlimit(resource.RLIMIT_CPU, (3, 3))
        resource.setrlimit(resource.RLIMIT_AS, (512 * 2**20, 512 * 2**20))
    except (ImportError, ValueError, OSError):
        pass
    socket.socket = _no_net
    socket.create_connection = _no_net
    data = json.loads(sys.stdin.read() or "{}")
    ns = runpy.run_path(os.environ["SSM_PLUGIN"])
    out = ns["run"](data)
    sys.stdout.write(json.dumps(out))


if __name__ == "__main__":
    main()
