#!/usr/bin/env bash
# Reproducible gate-2 build + smoke (Linux). Writes evidence to docs/evidence/. Needs Xvfb on :99 for Electron.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"
pyinstaller --clean --noconfirm --onefile --name ssm-host --collect-submodules uvicorn --collect-submodules argon2 \
  --hidden-import store_sqlite --hidden-import collab --hidden-import versions --hidden-import authz --hidden-import lan_tls --hidden-import production --hidden-import showlive --hidden-import adapters --hidden-import ai --hidden-import intercom --hidden-import branding --hidden-import reliability --hidden-import plugin_runner --hidden-import signoff --add-data release_keys.json:. --collect-submodules httpx \
  --distpath ../desktop/host server.py > /tmp/pyi.log 2>&1
cd "$ROOT/frontend"
PUBLIC_URL=. REACT_APP_BACKEND_URL=http://127.0.0.1:8765 INLINE_RUNTIME_CHUNK=false GENERATE_SOURCEMAP=false yarn -s build > /tmp/build.log 2>&1
cd "$ROOT/desktop"
yarn -s test
node scripts/prepare-ui.js
export DISPLAY="${DISPLAY:-:99}"
rm -rf /tmp/g2s /tmp/g2u && SSM_USER_DATA=/tmp/g2u SSM_HOST_CMD="$PWD/host/ssm-host" SSM_SMOKE_OUT=/tmp/g2s npx electron . --smoke --no-sandbox > /tmp/g2s.log 2>&1
echo "dev-smoke exit=$?"
npx electron-builder --linux dir -c.electronDist=node_modules/electron/dist > /tmp/pack.log 2>&1
echo "pack exit=$?"
BIN=dist/linux-arm64-unpacked/pwl-show-script-manager
[ -x "$BIN" ] || BIN=dist/linux-unpacked/pwl-show-script-manager
rm -rf /tmp/g2p /tmp/g2pu && SSM_USER_DATA=/tmp/g2pu SSM_SMOKE_OUT=/tmp/g2p "$BIN" --smoke --no-sandbox > /tmp/g2p.log 2>&1
echo "packaged-smoke exit=$?"
IP="${SSM_LAN_IP:-$(hostname -I | awk '{print $1}')}"
rm -rf /tmp/g2l /tmp/g2lu && SSM_USER_DATA=/tmp/g2lu SSM_LAN_BIND="$IP" SSM_LAN_PORT=8445 SSM_SMOKE_OUT=/tmp/g2l "$BIN" --smoke --no-sandbox > /tmp/g2l.log 2>&1
echo "packaged-lan-smoke exit=$?"
cp /tmp/g2s/smoke.json "$ROOT/docs/evidence/g2-smoke-dev.json"
cp /tmp/g2p/smoke.json "$ROOT/docs/evidence/g2-smoke-packaged-linux.json"
cp /tmp/g2l/smoke.json "$ROOT/docs/evidence/g2-smoke-packaged-linux-lan.json"
python3 -c "import json,sys;[print(f, {k: json.load(open(f)).get(k) for k in ('ok','pills','blocked','ipcRejected','nodeIsolated')}) for f in sys.argv[1:]]" \
  /tmp/g2s/smoke.json /tmp/g2p/smoke.json /tmp/g2l/smoke.json
