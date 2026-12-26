@echo off
cd /d "%~dp0"
python agent.py auto --send >> agent.log 2>&1
