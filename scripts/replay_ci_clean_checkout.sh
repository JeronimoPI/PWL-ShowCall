#!/usr/bin/env bash
# Replays the desktop-build.yml steps in a clean checkout (/tmp/gh) — local stand-in for a GitHub runner.
set -euo pipefail
cd /tmp/gh/frontend
[ -f yarn.lock ] || cp yarn-ci.lock yarn.lock
yarn install --frozen-lockfile --ignore-optional --silent
ls node_modules/@emergentbase 2>/dev/null && { echo "emergent pkgs installed"; exit 1; } || true
PUBLIC_URL=. REACT_APP_BACKEND_URL=http://127.0.0.1:8765 INLINE_RUNTIME_CHUNK=false GENERATE_SOURCEMAP=false yarn build > /tmp/gh-fe.log 2>&1
if grep -l "emergentbase" build/static/js/*.js; then echo leak; exit 1; fi
echo frontend-ok
cd /tmp/gh/desktop
[ -f yarn.lock ] || cp yarn-ci.lock yarn.lock
yarn install --frozen-lockfile --silent
yarn test 2>&1 | grep -E "^ℹ (pass|fail)"
yarn prepare-ui
cd /tmp/gh/backend
PYI=$(grep -o "pyinstaller --clean.*server.py" /tmp/gh/.github/workflows/desktop-build.yml | head -1)
PATH=/tmp/ghv/bin:$PATH eval "$PYI" > /tmp/gh-pyi.log 2>&1
ls -la /tmp/gh/desktop/host/
echo pyinstaller-ok
