#!/bin/bash
# One-time setup + run. Usage: ./run.sh --scenarios   or   ./run.sh "your question"
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip -q install -r requirements.txt
KEEP_MODEL="${MODEL-}"
set -a; [ -f .env ] && . ./.env; set +a
[ -n "$KEEP_MODEL" ] && export MODEL="$KEEP_MODEL"
exec .venv/bin/python agent.py "$@"
