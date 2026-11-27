@echo off
chcp 65001 >nul
rem 자동 실행과 방화벽 규칙만 제거합니다. 데이터(data 폴더)는 삭제하지 않습니다.
net session >nul 2>&1
if errorlevel 1 (echo 관리자 권한으로 실행하세요. & pause & exit /b 1)
call "%~dp0stop.bat" <nul
schtasks /delete /tn "PLANTEC Permitting System" /f >nul 2>&1
netsh advfirewall firewall delete rule name="PLANTEC Permitting System" >nul 2>&1
echo 자동 실행 및 방화벽 규칙 제거 완료. 데이터 폴더는 그대로 남아 있습니다.
pause
