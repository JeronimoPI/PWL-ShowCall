# PWL Show Script Manager — Phase 1 "Core" (roadmap gate 1)

Offline-first desktop tool by Painting with Light (PWL) to import show scripts, place cue **Marks**, annotate, number, import cue lists and export production documents. Source files are never modified; Marks and annotations are stored separately and anchored (block + offsets + quote/prefix/suffix, or page + normalised x/y).

Status: **gate 1 review build — do not advance to gate 2 without PWL approval.** Requirement status: `docs/traceability.md`. Specs: `docs/spec/01–04.md`.

## Layout
```
backend/            Host API (FastAPI). STORE=sqlite (desktop, ADR-0006) or STORE=mongo (browser preview)
  store_sqlite.py   SQLite WAL document store + schema_migrations
  core.py           errors ERR_0x10xx, numbering (insert numbering), anchors, restore points
  extract.py / importers.py / exporters.py / local_store.py (atomic writes) / seed.py
  tests/            test_core, test_store_sqlite, test_acceptance (T01–T21), test_cross_host, test_ssm_api
frontend/           React UI (PDF.js worker + fonts bundled → no network)
desktop/            Electron shell: main.js, preload.js, ipc.js (validated IPC), windowing.js, scripts/prepare-ui.js, test/
.github/workflows/  desktop-build.yml — Windows x64, macOS x64 + arm64: tests, host binary, UI, Electron smoke, unsigned installers, checksums
docs/               ADRs 0001–0007, risk register, migration plan, test plan + results, spikes, licences, traceability, evidence/
```

## Reproduce
```bash
# 1. host tests (unit + SQLite store + two-host offline package roundtrip)
cd backend && pip install -r requirements.txt
python -m pytest tests/test_core.py tests/test_store_sqlite.py tests/test_cross_host.py -n 0 -q
# 2. API/acceptance suite against a desktop (SQLite) host
STORE=sqlite OWNER_ACCESS=loopback DATA_DIR=/tmp/ssm CORS_ORIGINS='*' SSM_TEST_HOOKS=1 python server.py --port 8790 &
SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_acceptance.py tests/test_ssm_api.py -q
# 3. host binary
pip install pyinstaller
pyinstaller --noconfirm --onefile --name ssm-host --collect-submodules uvicorn --hidden-import store_sqlite --distpath ../desktop/host server.py
# 4. desktop UI bundle (strict CSP, no external scripts)
cd ../frontend && PUBLIC_URL=. REACT_APP_BACKEND_URL=http://127.0.0.1:8765 INLINE_RUNTIME_CHUNK=false GENERATE_SOURCEMAP=false yarn build
cd ../desktop && yarn install && yarn test && yarn prepare-ui
# 5. offline smoke in real Electron (Linux needs a display, e.g. Xvfb :99)
SSM_HOST_CMD=$PWD/host/ssm-host SSM_SMOKE_OUT=/tmp/smoke npx electron . --smoke      # writes smoke.json + screenshots
# 6. installers (unsigned)
yarn dist:win   # NSIS EXE + MSI + portable     (on Windows)
yarn dist:mac   # DMG x64 + arm64               (on macOS)
npx electron-builder --linux dir -c.electronDist=node_modules/electron/dist   # local packaged smoke
```
Data location (desktop): `<userData>/data/project.db` (+ `-wal`), `<userData>/data/files/<sha256>`, `<userData>/data/backups/`.

## Migration & rollback
`schema_migrations` in SQLite, `schema_version` in every package; newer data is refused (ERR_0x100F). Automatic restore points before import/renumber/script removal/restore; local backups with SHA-256 verify and restore-as-new-production. See `docs/migration-plan.md`.

## Live safety
No cue outputs in phase 1; the show bar shows "Outputs disarmed" (ADR-0005).
