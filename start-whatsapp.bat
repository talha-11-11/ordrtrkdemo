@echo off
REM WhatsApp order-group reader - start AFTER the app is running (keep this window open)
cd /d "%~dp0"
call npm run whatsapp
pause
