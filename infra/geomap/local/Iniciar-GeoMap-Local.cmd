@echo off
cd /d "%~dp0"
python -c "import urllib.request; assert b'MBA GeoMap Local' in urllib.request.urlopen('http://127.0.0.1:8765/geomap-local/',timeout=2).read()" >nul 2>&1
if not errorlevel 1 goto abrir
docker update --cpus 2 --memory 3g --memory-swap 4g node-odx-1 >nul 2>&1
if exist "%LOCALAPPDATA%\MBA-GeoMap\remote-060.dpapi" (
  start "MBA GeoMap Remote" python "%~dp0run_remote.py"
) else (
  start "MBA GeoMap Local" python "%~dp0agent.py"
)
:abrir
start "MBA GeoMap" http://127.0.0.1:8765/geomap-local/
