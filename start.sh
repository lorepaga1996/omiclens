#!/bin/bash
set -e
cd "$(dirname "$0")"

echo ""
echo "  ██████╗ ███╗   ███╗██╗ ██████╗██╗     ███████╗███╗   ██╗███████╗"
echo "  ██╔═══██╗████╗ ████║██║██╔════╝██║     ██╔════╝████╗  ██║██╔════╝"
echo "  ██║   ██║██╔████╔██║██║██║     ██║     █████╗  ██╔██╗ ██║███████╗"
echo "  ██║   ██║██║╚██╔╝██║██║██║     ██║     ██╔══╝  ██║╚██╗██║╚════██║"
echo "  ╚██████╔╝██║ ╚═╝ ██║██║╚██████╗███████╗███████╗██║ ╚████║███████║"
echo "  ╚═════╝ ╚═╝     ╚═╝╚═╝ ╚═════╝╚══════╝╚══════╝╚═╝  ╚═══╝╚══════╝"
echo ""

# ── Virtual environment ────────────────────────────────────────────
if [ ! -d ".venv" ]; then
  echo "🔧 Creating virtual environment..."
  python3 -m venv .venv
  source .venv/bin/activate
  echo "🔧 Upgrading pip..."
  pip install -q --upgrade pip
else
  source .venv/bin/activate
fi

echo "🔧 Installing / verifying dependencies..."
pip install -q -r requirements.txt


# ── API key check ──────────────────────────────────────────────────
if [ -f ".env" ]; then
  export $(grep -v '^#' .env | xargs) 2>/dev/null || true
fi

if [ -n "$ANTHROPIC_API_KEY" ] && [ "${ANTHROPIC_API_KEY:0:3}" = "sk-" ]; then
  echo "🤖 AI features: ON  (key configured)"
else
  echo "🤖 AI features: OFF (add ANTHROPIC_API_KEY to .env to enable)"
fi

echo "⚛  MOFA+ / DIABLO: Ready (numpy + scipy)"
echo "📊 Report export: HTML · SVG · PNG · CSV"
echo ""
echo "🚀 Starting server → http://localhost:8000"
echo ""

# ── Open browser after server is ready ─────────────────────────────
(
  # Wait until the server is actually responding before opening browser
  for i in $(seq 1 20); do
    sleep 1
    if curl -s http://localhost:8000 > /dev/null 2>&1; then
      break
    fi
  done
  if command -v open &>/dev/null; then
    open "http://localhost:8000"          # macOS
  elif command -v xdg-open &>/dev/null; then
    xdg-open "http://localhost:8000"      # Linux
  elif command -v start &>/dev/null; then
    start "http://localhost:8000"         # Windows Git Bash
  fi
) &

# ── Kill any existing process on port 8000 ────────────────────────
lsof -ti:8000 | xargs kill -9 2>/dev/null || true
sleep 1

# ── Start server ───────────────────────────────────────────────────
# Whitelist approach: WatchFiles only watches files matching --reload-include
# (excludes don't reliably block .venv on macOS due to glob matching quirks)
uvicorn main:app \
  --host 127.0.0.1 \
  --port 8000 \
  --reload \
  --reload-dir . \
  --reload-include "main.py" \
  --reload-include "bio_pipeline.py" \
  --reload-include "mofa_diablo.py" \
  --reload-include "static/*.html" \
  --reload-include "static/css/*.css" \
  --reload-include "static/js/*.js" \
  --timeout-keep-alive 75 \
  --log-level warning
