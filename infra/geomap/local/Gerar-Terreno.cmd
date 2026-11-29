@echo off
setlocal
chcp 65001 >nul
set "PYQGIS=%ProgramFiles%\QGIS 3.44.15\bin\python-qgis-ltr.bat"
if not exist "%PYQGIS%" (echo QGIS 3.44.15 nao encontrado. & pause & exit /b 1)
call "%PYQGIS%" "%~dp0gerar_terreno.py"
if errorlevel 1 echo O processamento nao foi concluido. Confira a mensagem acima.
pause
