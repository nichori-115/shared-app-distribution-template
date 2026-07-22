@echo off
setlocal
set "ROOT=%~dp0.."
if not exist "%ROOT%\build\ship\cli-publish-launchers.js" (
  echo publish-launchers: run "pnpm build" first 1>&2
  exit /b 1
)
node "%ROOT%\build\ship\cli-publish-launchers.js" --repo "%ROOT%" %*
