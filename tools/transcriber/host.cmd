@echo off
rem Chrome launches this file as the native messaging host.
rem Keep stdout clean: host.py writes the protocol to it directly.
python "%~dp0host.py"
