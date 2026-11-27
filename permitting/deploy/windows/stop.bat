@echo off
chcp 65001 >nul
echo PLANTEC 서버 중지...
schtasks /end /tn "PLANTEC Permitting System" >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*server\index.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo 중지됨.
pause
