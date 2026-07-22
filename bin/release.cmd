@echo off
setlocal
set "ROOT=%~dp0.."
call pnpm --dir "%ROOT%" run build
if errorlevel 1 exit /b %ERRORLEVEL%
node "%ROOT%\build\ship\cli-release.js" --repo "%ROOT%" %*
