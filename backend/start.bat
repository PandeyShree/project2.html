@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing packages...
  call npm install
)
echo Starting backend...
start "" http://localhost:5000
node src/server.js
pause
