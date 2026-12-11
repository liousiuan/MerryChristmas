#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
command -v node >/dev/null || { printf '需要 Node.js 22.12+\n' >&2; exit 1; }
command -v npm >/dev/null || { printf '需要 npm\n' >&2; exit 1; }
command -v python3 >/dev/null || { printf '需要 Python 3.11+\n' >&2; exit 1; }
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major<22||major===22&&minor<12?1:0)" || { printf '需要 Node.js 22.12+\n' >&2; exit 1; }
python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || { printf '需要 Python 3.11+\n' >&2; exit 1; }
if [[ ! -x .studio-venv/bin/python ]]; then python3 -m venv .studio-venv; fi
.studio-venv/bin/python -m pip install --disable-pip-version-check -r backend/requirements.txt
npm ci --no-audit --no-fund
npm run build:studio
.studio-venv/bin/python -m backend.app
printf '安装完成。运行 bash scripts/start.sh 后打开 http://127.0.0.1:8000/admin/login\n'
