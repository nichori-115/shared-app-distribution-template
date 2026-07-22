@echo off
setlocal
set "ROOT=%~dp0.."
call "%ROOT%\bin\prepare-release.cmd" %*
