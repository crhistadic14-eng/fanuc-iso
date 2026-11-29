@echo off
chcp 65001 >nul
title Fanuc ISO V5 - Servidor Local (PC e Telemovel)
cd /d "%~dp0"

echo ==============================================================
echo   FANUC ISO V5 - VERIFICADOR E AUDITORIA FISICO-LOGICA 0i/31i
echo ==============================================================
echo.
echo Enderecos na rede local (para abrir ou instalar no telemovel):
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
    for /f "tokens=* delims= " %%b in ("%%a") do echo    http://%%b:8080
)
echo ==============================================================
echo.

start "" "http://localhost:8080"
node scripts/dev_server.js
pause
