@echo off
rem Bibliotheque Charly (Windows) : equivalent de SAUVEGARDER.sh.
rem Double-clic (sans argument) : la fenetre reste ouverte a la fin pour lire le resultat.
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe. Installez Node.js 22 ^(LTS^) depuis https://nodejs.org puis relancez.
  if "%~1"=="" pause
  exit /b 1
)
set "ENVARG="
if exist .env set "ENVARG=--env-file=.env"
if "%~1"=="" (
  node --disable-warning=ExperimentalWarning %ENVARG% scripts\backup.js sauvegarder 
) else (
  node --disable-warning=ExperimentalWarning %ENVARG% scripts\backup.js sauvegarder %*
)
set "CODE=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %CODE%
