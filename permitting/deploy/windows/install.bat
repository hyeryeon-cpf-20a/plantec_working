@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
title PLANTEC Permitting System 설치
rem ============================================================
rem  PLANTEC Permitting System - Windows 서버 설치
rem  (마우스 오른쪽 클릭 > 관리자 권한으로 실행)
rem  1) 프로그램 준비  2) config.env 생성  3) 방화벽 허용
rem  4) Windows 시작 시 자동 실행 등록  5) 지금 실행
rem ============================================================
cd /d "%~dp0..\.."
set APPDIR=%CD%
set TASK=PLANTEC Permitting System

net session >nul 2>&1
if errorlevel 1 (
  echo [오류] 관리자 권한으로 실행해 주세요. ^(마우스 오른쪽 클릭 ^> 관리자 권한으로 실행^)
  pause & exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [오류] Node.js 가 설치되어 있지 않습니다.
  echo        Node.js 22 LTS ^(22.13 이상^) Windows 설치 파일^(.msi^)을 먼저 설치하세요.
  pause & exit /b 1
)
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODEMAJOR=%%v
if !NODEMAJOR! LSS 22 (
  echo [오류] Node.js 22 이상이 필요합니다. 현재 버전:
  node -v
  pause & exit /b 1
)

echo [1/5] 프로그램 준비
if not exist "%APPDIR%\dist\index.html" (
  echo   화면 빌드 중 ^(인터넷 또는 사내 npm 미러 필요^)...
  call npm ci || (echo [오류] npm ci 실패 & pause & exit /b 1)
  call npm run build || (echo [오류] 빌드 실패 & pause & exit /b 1)
) else if not exist "%APPDIR%\node_modules\express" (
  echo   서버 구성요소 설치 중...
  call npm ci --omit=dev || (echo [오류] npm ci 실패 & pause & exit /b 1)
) else (
  echo   준비 완료 ^(오프라인 패키지^)
)

echo [2/5] 설정 파일
if not exist "%APPDIR%\config.env" (
  copy "%APPDIR%\config.env.example" "%APPDIR%\config.env" >nul
  echo   config.env 생성 ^(기본: 사내망 공유, 포트 8080, 매일 02시 자동 백업^)
) else (
  echo   기존 config.env 유지
)
set PORT=8080
for /f "usebackq tokens=1,* delims==" %%a in ("%APPDIR%\config.env") do (
  if /i "%%a"=="PORT" if not "%%b"=="" set PORT=%%b
)

echo [3/5] 방화벽 허용 ^(TCP !PORT!^)
netsh advfirewall firewall delete rule name="%TASK%" >nul 2>&1
netsh advfirewall firewall add rule name="%TASK%" dir=in action=allow protocol=TCP localport=!PORT! >nul
if not exist "%APPDIR%\logs" mkdir "%APPDIR%\logs"

echo [4/5] 자동 실행 등록 ^(Windows 시작 시^)
schtasks /end /tn "%TASK%" >nul 2>&1
schtasks /create /tn "%TASK%" /tr "\"%APPDIR%\deploy\windows\run-server.bat\"" /sc onstart /ru SYSTEM /rl HIGHEST /f >nul
if errorlevel 1 (echo [오류] 작업 스케줄러 등록 실패 & pause & exit /b 1)

echo [5/5] 서버 시작
schtasks /run /tn "%TASK%" >nul
timeout /t 4 /nobreak >nul
powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:!PORT!/api/health).StatusCode } catch { 'FAIL' }" > "%TEMP%\plantec_health.txt"
set /p HEALTH=<"%TEMP%\plantec_health.txt"
echo.
if "!HEALTH!"=="200" (
  echo ============================================================
  echo  설치 완료. 직원들은 아래 주소로 접속합니다:
  powershell -NoProfile -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object { '    http://' + $_.IPAddress + ':!PORT!' }"
  echo.
  echo  최초 로그인: admin / admin  ^(로그인 후 비밀번호 변경^)
  echo  로그: %APPDIR%\logs\server.log
  echo ============================================================
) else (
  echo [확인 필요] 서버 응답이 없습니다. %APPDIR%\logs\server.log 를 확인하세요.
)
pause
