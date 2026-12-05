@echo off
call "%ProgramFiles%\QGIS 3.44.15\bin\o4w_env.bat"
set "PATH=%OSGEO4W_ROOT%\apps\qgis-ltr\bin;%PATH%"
set "QGIS_PREFIX_PATH=%OSGEO4W_ROOT:\=/%/apps/qgis-ltr"
set GDAL_FILENAME_IS_UTF8=YES
set "QT_PLUGIN_PATH=%OSGEO4W_ROOT%\apps\qgis-ltr\qtplugins;%OSGEO4W_ROOT%\apps\qt5\plugins"
set "PYTHONPATH=%OSGEO4W_ROOT%\apps\qgis-ltr\python;%PYTHONPATH%"
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" %*
