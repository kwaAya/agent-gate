@echo off
cd /d "c:\nonesi lodge\agent-gate"
taskkill /f /im bun.exe >nul 2>&1
timeout /t 1 /nobreak >nul
start /min "" bun run server/index.ts
timeout /t 2 /nobreak >nul
start "" "http://localhost:3141"
