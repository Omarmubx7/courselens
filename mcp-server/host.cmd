@echo off
rem Chrome launches this file as the native messaging host for MCP.
rem Keep stdout clean: host.py writes the protocol to it directly.
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 "%~dp0host.py"
) else (
  python "%~dp0host.py"
)