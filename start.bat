@echo off
setlocal
cd /d "%~dp0"
title MetroGo Ha Noi - Dat ve tau dien

if not exist "index.html" (
  if exist "out\index.html" (
    set "PAGE=out\index.html"
  ) else (
    echo Khong tim thay index.html. Hay giai nen Ma nguon va demo.zip roi dat file .bat cung thu muc voi index.html.
    pause
    exit /b 1
  )
) else (
  set "PAGE=index.html"
)

echo Dang mo trang: %PAGE%
start "" "%PAGE%"

echo.
choice /c YN /n /m "Chay kiem thu tu dong (can Node.js 20+)? [Y/N] "
if errorlevel 2 goto :end

where node >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js, bo qua kiem thu. Tai tai https://nodejs.org
  goto :end
)
node --test test\core.test.js test\features.test.js test\flow.test.js
echo.

:end
pause
endlocal
