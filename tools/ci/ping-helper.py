"""CI only: talk to the installed helper the way the browser does."""
import json
import struct
import subprocess
import sys

host, wanted = sys.argv[1], int(sys.argv[2])
body = json.dumps({"id": 1, "cmd": "ping"}).encode()
out = subprocess.run([host], input=struct.pack("=I", len(body)) + body, capture_output=True, timeout=300).stdout
reply = json.loads(out[4:4 + struct.unpack("=I", out[:4])[0]])
print(reply)
assert reply["ok"] and reply["ytdlp"] and reply["whisper"] and reply["version"] == wanted, "helper is not usable"
