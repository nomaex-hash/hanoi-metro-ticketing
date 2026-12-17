@echo off
setlocal
cd /d "%~dp0"
title MetroGo Ha Noi - May chu (backend)
where node >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js 22.13 tro len. Tai tai https://nodejs.org
  pause
  exit /b 1
)
start "" http://localhost:3000
node server\index.js
pause
endlocal
