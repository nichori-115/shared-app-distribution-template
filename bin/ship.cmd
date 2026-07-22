@echo off
setlocal
set "ROOT=%~dp0.."
if not exist "%ROOT%\build\ship\cli-ship.js" (
  echo ship: run "pnpm build" first 1>&2
  exit /b 1
)
node "%ROOT%\build\ship\cli-ship.js" --repo "%ROOT%" %*
