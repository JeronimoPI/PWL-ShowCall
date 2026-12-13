import socket, time
def run(data):
    if data.get("mode") == "net":
        socket.create_connection(("127.0.0.1", 80))
    if data.get("mode") == "loop":
        while True:
            pass
    if data.get("mode") == "crash":
        raise SystemExit(3)
    return {"ok": True}
