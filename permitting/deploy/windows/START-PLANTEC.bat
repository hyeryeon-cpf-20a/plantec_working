@echo off
chcp 65001 >nul
title PLANTEC Permitting System
rem ============================================================
rem  PLANTEC 실행 (더블클릭)
rem  이 창이 열려 있는 동안 프로그램이 동작합니다. 닫으면 종료됩니다.
rem ============================================================
cd /d "%~dp0"
if exist "%~dp0node\node.exe" set "PATH=%~dp0node;%PATH%"
where node >nul 2>&1
if errorlevel 1 (
  echo [오류] Node.js 를 찾을 수 없습니다. 압축을 모두 푼 폴더에서 실행했는지 확인하세요.
  pause & exit /b 1
)
if not exist config.env copy config.env.example config.env >nul
set PORT=8080
for /f "usebackq tokens=1,* delims==" %%a in ("config.env") do (
  if /i "%%a"=="PORT" if not "%%b"=="" set PORT=%%b
)
echo.
echo  PLANTEC Permitting System 을 시작합니다...
echo  잠시 후 브라우저가 열립니다. (첫 로그인: admin / admin)
echo  이 창을 닫으면 프로그램이 종료됩니다.
echo.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start "" http://localhost:%PORT%"
node server\index.js
echo.
echo 프로그램이 종료되었습니다.
pause
