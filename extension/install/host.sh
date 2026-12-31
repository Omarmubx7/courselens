#!/bin/sh
# Thin wrapper so Chrome can exec the Python host on macOS/Linux.
# The installer keeps the packages in venv/; older installs have none.
VENV_PY="$(dirname -- "$0")/venv/bin/python"
if [ -x "$VENV_PY" ] && [ -f "$(dirname -- "$0")/venv/.ready" ]; then
  exec "$VENV_PY" "$(dirname -- "$0")/host.py" "$@"
fi
if command -v python3 >/dev/null 2>&1; then
  exec python3 "$(dirname -- "$0")/host.py" "$@"
fi
exec python "$(dirname -- "$0")/host.py" "$@"
