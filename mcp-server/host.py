#!/usr/bin/env python3
"""Native messaging host for the CourseLens MCP server.

Chrome launches this process when the extension calls
chrome.runtime.connectNative("com.htu.bridge.mcp"). This host is a local-only
bridge:

  MCP client (Claude Desktop/Code/OpenCode)
      -> stdio MCP JSON-RPC -> mcp-server/server.js
      -> TCP 127.0.0.1:18765 (length-prefixed JSON) -> this host
      -> Chrome native messaging (stdin/stdout) -> CourseLens extension

The extension answers read-only tool requests (list/search/get) from crawled
course data already stored locally. No cookies, no credentials, no network
beyond localhost.
"""
import json
import socket
import struct
import sys
import threading

HOST = "127.0.0.1"
PORT = 18765
MAX_PAYLOAD = 900_000

PROTO = sys.stdout.buffer
WRITE_LOCK = threading.Lock()
try:
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
sys.stdout = sys.stderr  # never write MCP/native protocol bytes to stdout


def log(*args):
    print("[htu-mcp]", *args, file=sys.stderr, flush=True)


def read_native_message():
    head = sys.stdin.buffer.read(4)
    if len(head) < 4:
        return None
    (size,) = struct.unpack("<I", head)
    body = sys.stdin.buffer.read(size)
    if len(body) < size:
        return None
    return json.loads(body.decode("utf-8"))


def send_native(msg):
    data = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    if len(data) > MAX_PAYLOAD:
        msg = dict(msg)
        # Keep the error/result shape but cap oversized payloads.
        if isinstance(msg.get("result"), dict) and isinstance(msg["result"].get("page"), dict):
            page = dict(msg["result"]["page"])
            page["markdown"] = (page.get("markdown") or "")[: MAX_PAYLOAD // 4] + "\n\n[truncated]"
            msg["result"] = dict(msg["result"])
            msg["result"]["page"] = page
        data = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    with WRITE_LOCK:
        PROTO.write(struct.pack("<I", len(data)) + data)
        PROTO.flush()


def recv_exact(sock, n):
    data = b""
    while len(data) < n:
        chunk = sock.recv(n - len(data))
        if not chunk:
            return None
        data += chunk
    return data


def read_tcp_message(sock):
    head = recv_exact(sock, 4)
    if head is None:
        return None
    (size,) = struct.unpack(">I", head)
    body = recv_exact(sock, size)
    if body is None:
        return None
    return json.loads(body.decode("utf-8"))


def send_tcp(sock, msg):
    data = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    sock.sendall(struct.pack(">I", len(data)) + data)


def proxy_extension_to_server(conn, stop):
    try:
        while not stop.is_set():
            msg = read_native_message()
            if msg is None:
                break
            send_tcp(conn, msg)
    except Exception as e:
        if not stop.is_set():
            log("extension->server error:", e)
    finally:
        stop.set()
        try:
            conn.shutdown(socket.SHUT_RDWR)
        except Exception:
            pass


def proxy_server_to_extension(conn, stop):
    try:
        while not stop.is_set():
            msg = read_tcp_message(conn)
            if msg is None:
                break
            send_native(msg)
    except Exception as e:
        if not stop.is_set():
            log("server->extension error:", e)
    finally:
        stop.set()


def main():
    log("MCP bridge starting")
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, PORT))
    srv.listen(1)
    log("MCP bridge listening on", HOST, PORT)
    conn, _ = srv.accept()
    srv.close()
    log("MCP server connected")

    stop = threading.Event()
    t = threading.Thread(target=proxy_extension_to_server, args=(conn, stop), daemon=True)
    t.start()
    try:
        proxy_server_to_extension(conn, stop)
    finally:
        stop.set()
        try:
            conn.close()
        except Exception:
            pass
        log("MCP bridge stopped")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        log("fatal:", e)
        sys.exit(1)