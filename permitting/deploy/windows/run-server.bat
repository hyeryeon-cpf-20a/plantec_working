@echo off
chcp 65001 >nul
rem 작업 스케줄러가 실행하는 파일 (직접 실행해도 됨)
cd /d "%~dp0..\.."
if exist "node\node.exe" set "PATH=%CD%\node;%PATH%"
if not exist logs mkdir logs
node server\index.js >> logs\server.log 2>&1
