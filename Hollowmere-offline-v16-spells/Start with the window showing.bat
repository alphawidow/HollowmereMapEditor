@echo off
title Hollowmere
rem For when something is wrong: the same as "Start Hollowmere", but the black window stays and shows what happens.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\serve.ps1" -Show
pause
