#!/usr/bin/env python3
"""Manual smoke test for the native host (does not need Chrome).

    python selftest.py ping
    python selftest.py transcript 1098115072 [unlisted-hash]

Prints stage messages, then the first characters of the transcript.
"""
import json
import os
import struct
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def send(proc, msg):
    data = json.dumps(msg).encode("utf-8")
    proc.stdin.write(struct.pack("<I", len(data)) + data)
    proc.stdin.flush()


def read(proc):
    head = proc.stdout.read(4)
    if len(head) < 4:
        raise SystemExit("host closed the pipe (see stderr above)")
    (size,) = struct.unpack("<I", head)
    return json.loads(proc.stdout.read(size).decode("utf-8"))


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    # Transcripts can be Arabic; the console code page must not crash the print.
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    cmd = sys.argv[1]
    proc = subprocess.Popen([sys.executable, os.path.join(HERE, "host.py")], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    if cmd == "ping":
        send(proc, {"id": 1, "cmd": "ping"})
        print(read(proc))
        return

    video = {"id": sys.argv[2]}
    if len(sys.argv) > 3:
        video["hash"] = sys.argv[3]
    send(proc, {"id": 2, "cmd": "transcript", "video": video})
    while True:
        msg = read(proc)
        if msg.get("type") == "stage":
            print("stage:", msg.get("stage"))
            continue
        print("ok:", msg.get("ok"), "source:", msg.get("source"), "chars:", len(msg.get("text") or ""))
        print((msg.get("text") or msg.get("error") or "")[:500])
        break
    proc.stdin.close()
    proc.wait(timeout=10)


if __name__ == "__main__":
    main()
