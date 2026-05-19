@echo off
cd /d "%~dp0"

echo.
echo   OmicLens ^| Multi-Omics Platform
echo.

REM ── Virtual environment ──────────────────────────────────────────
if not exist ".venv" (
  echo Creating virtual environment...
  python -m venv .venv
  call .venv\Scripts\activate.bat
  echo Upgrading pip...
  pip install -q --upgrade pip
) else (
  call .venv\Scripts\activate.bat
)

echo Installing / verifying dependencies...
pip install -q -r requirements.txt

REM ── API key check ─────────────────────────────────────────────────
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /I "%%A"=="ANTHROPIC_API_KEY" set ANTHROPIC_API_KEY=%%B
  )
)

if defined ANTHROPIC_API_KEY (
  echo AI features: ON
) else (
  echo AI features: OFF ^(add ANTHROPIC_API_KEY to .env^)
)

echo MOFA+ / DIABLO: Ready
echo.
echo Starting server -^> http://localhost:8000
echo.

uvicorn main:app --host 127.0.0.1 --port 8000 --reload --reload-dir . --reload-include "main.py" --reload-include "bio_pipeline.py" --reload-include "mofa_diablo.py" --reload-include "static/*.html" --reload-include "static/css/*.css" --reload-include "static/js/*.js" --timeout-keep-alive 75 --log-level warning

pause
