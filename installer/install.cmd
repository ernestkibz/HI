@echo off
rem Installs HI for the current user. No administrator rights required.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
if errorlevel 1 (
  echo.
  echo HI installation failed. See the message above.
) else (
  echo.
  echo HI installation finished.
)
pause
