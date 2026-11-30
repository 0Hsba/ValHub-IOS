@echo off
cd /d "%~dp0"
call npm i --silent
node login.mjs %*
pause
