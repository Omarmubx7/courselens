#!/bin/sh
# Chrome launches this file as the native messaging host for MCP on macOS/Linux.
if command -v python3 >/dev/null 2>&1; then
  exec python3 "$(dirname "$0")/host.py" "$@"
fi
exec python "$(dirname "$0")/host.py" "$@"