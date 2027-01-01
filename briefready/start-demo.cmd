@echo off
rem Starts BriefReady and opens it in your browser.
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist .next\BUILD_ID call npm run build
start "BriefReady server" /min cmd /c "npm start"
timeout /t 4 /nobreak >nul
start "" http://localhost:3000
