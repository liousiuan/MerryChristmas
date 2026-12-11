#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
if [[ ! -x .studio-venv/bin/python || ! -f dist-studio/studio.html ]]; then bash scripts/setup.sh; fi
studio_host=${STUDIO_HOST:-127.0.0.1}
studio_port=${STUDIO_PORT:-8000}
printf '管理入口 http://%s:%s/admin/login\n展示入口 http://%s:%s/\n' "$studio_host" "$studio_port" "$studio_host" "$studio_port"
exec .studio-venv/bin/python -m uvicorn backend.app.main:app --host "$studio_host" --port "$studio_port"
