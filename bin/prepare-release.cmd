@echo off
setlocal
set "ROOT=%~dp0.."
if "%~1"=="" (
  echo usage: %~nx0 VERSION [SETTINGS_FILE] 1>&2
  exit /b 2
)
if not "%~3"=="" (
  echo usage: %~nx0 VERSION [SETTINGS_FILE] 1>&2
  exit /b 2
)
set "SETTINGS=%~2"
if "%SETTINGS%"=="" set "SETTINGS=%ROOT%\settings.json"
if not exist "%ROOT%\build\ship\cli-prepare-release.js" (
  echo prepare-release: run "pnpm build" first 1>&2
  exit /b 1
)
node "%ROOT%\build\ship\cli-prepare-release.js" "%~1" --settings "%SETTINGS%" --repo "%ROOT%"
