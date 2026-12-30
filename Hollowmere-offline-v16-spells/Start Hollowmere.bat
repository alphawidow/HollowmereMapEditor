@echo off
title Hollowmere
rem Starts Hollowmere on this computer only, in a window of its own. Nothing is installed.
rem This window closes by itself. If something goes wrong it stays open and says what.
cd /d "%~dp0"
if not exist "%~dp0server\serve.ps1" goto notunzipped
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\serve.ps1"
if errorlevel 1 pause
exit /b

:notunzipped
echo.
echo  Some of the game's files are missing next to this one.
echo  If you opened it from inside the zip, close this window, right-click the zip,
echo  choose Extract All, and start it again from the new folder.
echo.
pause
