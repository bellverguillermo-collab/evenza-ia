@echo off
echo Iniciando servidor Evenza...
echo El servidor se abrira en tu navegador predeterminado.
echo Para detener el servidor, cierra esta ventana.
set PORT=8001
if not "%1"=="" set PORT=%1
start http://localhost:%PORT%/
powershell -ExecutionPolicy Bypass -File scripts/serve.ps1 -Port %PORT%
pause
