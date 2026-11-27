@echo off
chcp 65001 >nul
schtasks /run /tn "PLANTEC Permitting System" >nul 2>&1
if errorlevel 1 (
  echo 자동 실행이 등록되지 않았습니다. install.bat 을 관리자 권한으로 먼저 실행하세요.
) else (
  echo PLANTEC 서버 시작됨.
)
pause
