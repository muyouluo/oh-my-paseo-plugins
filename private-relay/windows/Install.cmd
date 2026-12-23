@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0Install.ps1"
if errorlevel 1 echo Installation did not complete. See the message above.
pause
