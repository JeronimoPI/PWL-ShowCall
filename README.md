# PWL Show Script Manager — gate 6 "Reliability" review build

Offline-first desktop tool by Painting with Light (PWL) to import show scripts, place cue **Marks**, annotate, number, import cue lists and export production documents. Source files are never modified; Marks and annotations are stored separately and anchored (block + offsets + quote/prefix/suffix, or page + normalised x/y).

Status: **gate 6 review build (gates 1–5 delivered) — no further phase without PWL approval.** New users: in-app Help (`?` icon, `/help`) or `docs/manual/manual-nl.pdf` / `manual-en.pdf`. Requirement status: `docs/traceability.md`. Specs: `docs/spec/01–04.md`.

## Layout
```
backend/            Host API (FastAPI). STORE=sqlite (desktop, ADR-0006) or STORE=mongo (browser preview)
  store_sqlite.py   SQLite WAL document store + schema_migrations
  core.py           errors ERR_0x10xx, numbering (insert numbering), anchors, restore points
  extract.py / importers.py / exporters.py / local_store.py (atomic writes) / seed.py
  authz.py          principals, tokens, deny-by-default ACL (ADR-0008)
  collab.py         users, roles, members, devices, QR pairing, events + WebSocket, LAN info (ADR-0009/0010)
  versions.py       script versions, Mark matching, review, release, rollback, show lock (ADR-0011)
  production.py     running order, timing, runs, notes/tasks, checklists, groups, dependencies, variants, plan templates/exports (ADR-0012)
  showlive.py       show sessions, state machine, showtimer, operator feedback, dispatch, devices/mappings, reports (ADR-0013)
  ai.py             opt-in AI (OpenAI/Claude/Gemini with own keys, local Ollama), review, cache, usage (ADR-0014)
  intercom.py       chat channels/messages/receipts + LAN push-to-talk signalling (ADR-0015)
  branding.py       terminology, logo, presets, per-user language (ADR-0016)
  adapters.py       adapter SDK: mock, OSC, UDP, TCP, HTTP (connect/disconnect/validate/send/receive/health/simulate)
  lan_tls.py        LAN host: local CA + server cert, explicit interface bind, TLS + loopback listeners
  tests/            test_core, test_store_sqlite, test_acceptance (gate 1), test_collab (T03 T04 T05 T15 T21), test_production (T12 T13 T18), test_live (T07 T08, disconnect, duplicate, crash), test_advanced (T14 T20 T23), test_lan_tls, test_cross_host, test_ssm_api
frontend/           React UI (PDF.js worker + fonts bundled → no network); /m = mobile PWA (sw.js, manifest, IndexedDB outbox)
desktop/            Electron shell: main.js, preload.js, ipc.js (validated IPC), windowing.js, scripts/prepare-ui.js, test/
.github/workflows/  desktop-build.yml — Windows x64 (windows-latest), macOS arm64 (macos-15) and macOS x64 (macos-15-intel): tests, native host binary, UI, Electron smoke, unsigned installers, checksums
scripts/            build-and-smoke.sh — host binary, UI, desktop tests, dev/packaged/LAN Electron smokes → docs/evidence
docs/               ADRs 0001–0016, risk register, migration plan, test plan + results, spikes, licences, traceability, evidence/
```

## Reproduce
```bash
# 1. host tests (unit + SQLite store + two-host offline package roundtrip)
cd backend && pip install --index-url https://pypi.org/simple -r requirements-dev.txt   # public PyPI only, Python 3.11; requirements-host.txt = host runtime
python -m pytest tests/test_core.py tests/test_store_sqlite.py tests/test_cross_host.py -n 0 -q
# 2. API/acceptance suite against a desktop (SQLite) host
STORE=sqlite OWNER_ACCESS=loopback DATA_DIR=/tmp/ssm CORS_ORIGINS='*' SSM_TEST_HOOKS=1 python server.py --port 8790 &
SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_acceptance.py tests/test_collab.py tests/test_production.py tests/test_live.py tests/test_advanced.py tests/test_ssm_api.py -q
python -m pytest tests/test_lan_tls.py -q          # LAN TLS host on this machine's interface IP
# 3. host binary
python scripts/ci_host_tests.py   # all host suites on SQLite, offline (same as CI); pyinstaller comes from requirements-dev.txt
pyinstaller --clean --noconfirm --onefile --name ssm-host --collect-submodules uvicorn --collect-submodules argon2 --hidden-import store_sqlite \
  --hidden-import collab --hidden-import versions --hidden-import authz --hidden-import lan_tls --hidden-import production --hidden-import showlive --hidden-import adapters --hidden-import ai --hidden-import intercom --hidden-import branding --collect-submodules httpx \
  --distpath ../desktop/host server.py
# 4. desktop UI bundle (strict CSP, no external scripts)
cd ../frontend && PUBLIC_URL=. REACT_APP_BACKEND_URL=http://127.0.0.1:8765 INLINE_RUNTIME_CHUNK=false GENERATE_SOURCEMAP=false yarn build
cd ../desktop && yarn install && yarn test && yarn prepare-ui
# 5. offline smoke in real Electron (Linux needs a display, e.g. Xvfb :99)
SSM_HOST_CMD=$PWD/host/ssm-host SSM_SMOKE_OUT=/tmp/smoke npx electron . --smoke      # writes smoke.json + screenshots
# 6. installers (unsigned)
yarn dist:win   # NSIS EXE + MSI + portable     (on Windows)
yarn dist:mac:arm64   # DMG arm64 (on Apple silicon; CI runner macos-15)
yarn dist:mac:x64     # DMG x64   (on Intel;         CI runner macos-15-intel) — the host binary is native, so build each arch on its own runner
npx electron-builder --linux dir -c.electronDist=node_modules/electron/dist   # local packaged smoke
# all of 3–6 (Linux) in one go, evidence → docs/evidence/g2-*.json
Xvfb :99 & scripts/build-and-smoke.sh
```

## Reliability (gate 6)
- **Pre-show check** (workspace → shield icon, `/p/<id>/reliability`): *Run diagnostics* → storage, disk, latest backup (re-hashed), output authority, replication, unknown deliveries, devices, show lock, output block, staged update, clock. **Sign-off sheet (PDF)** NL/EN: one A4 page with the results, manual checks, remarks, signature/time boxes and a SHA-256 reference of the run — print and sign by hand. API: `GET /api/productions/<id>/diagnostics/signoff.pdf?lang=nl|en`.
- **Backups:** full `.ssm` package + SHA-256 in `<data>/backups/<production>/`; verify; restore = new production. Copy the `.ssm` files to an external disk for off-site backup.
- **Standby host (manual takeover only):** on both hosts enter the other host's address and the same cluster secret; primary = *Save as primary*, spare = *Make this host standby*; *Sync now* pulls checksummed snapshots. If the primary fails: *Take over* → confirm (tick "really down" only when it cannot be fenced). The new leader starts disarmed; a network split never yields two output hosts.
- **Signed updates:** `python scripts/release_sign.py keygen pwl.key` (keep private, put the printed public key in `backend/release_keys.json`), `manifest desktop/dist <version> stable`, `sign pwl.key desktop/dist/manifest.json`. In CI set the repository secret `RELEASE_SIGNING_KEY` (private key hex). Hosts refuse unsigned/foreign manifests, never stage during a show, back up every production first and activate only after a manual restart (*Roll back* before restarting). `tests/fixtures/dev_release_key.hex` is a **dev test key only**.
- **Plugins:** `<data>/plugins/<name>/{manifest.json,plugin.py}`, signed with `release_sign.py plugin`; run in a separate process without network, 5 s timeout.
- **Manual:** edit `frontend/src/lib/manual.json` (NL+EN, same chapters), then `python scripts/build_manual.py` (PDFs → `docs/manual/` and `frontend/public/manual/`).

## AI, intercom, language & branding (gate 5)
- **AI** (workspace → AI icon, `/p/<id>/ai`). Off by default.
  - **Setup:** Settings → switch it on and pick a provider. A local Ollama needs only its address (loopback or LAN IP). OpenAI/Claude/Gemini need explicit consent plus your own key, which is stored write-only on this host and never exported.
  - **Use:** run an analysis on selected blocks or the whole script, then accept, edit or reject each suggestion. Nothing changes until you accept, AI never touches GO or outputs, and it pauses during a show session. Usage & costs shows tokens and cost per month.
  - **Offline UI check:** `python scripts/fake_ollama.py 11434` is a deterministic **test stand-in, not a model**.
- **Intercom** (`/p/<id>/intercom`, tablet: `/m` → Chat).
  - **Chat:** group, discipline, private and announcement channels, with priority, Mark link, read receipts and do-not-disturb.
  - **Push-to-talk:** Join audio → hold the button or Space. Audio goes peer to peer over the LAN (WebRTC, no recording). Getting the microphone requires `https://` (LAN TLS host) or `localhost`.
- **Language & branding** (`/p/<id>/brand`): preset, accent colour, logo (PNG/JPEG/WebP), export header, default language, your language, terminology per language. Mark titles in other languages are in the inspector; exports have a "Mark titles in" choice.
- **FR/DE translations** are drafts by ChatGPT (gpt-5.2). To regenerate after adding strings: `cd frontend && node scripts/dump-i18n.mjs > /tmp/i18n_src.json && python ../scripts/translate_ui.py`, then check with `node scripts/check-i18n.mjs`.

## Live showcalling (gate 4)
Workspace → **Live** (`/p/<id>/live`).
- **Starting a session.** Pick rehearsal, show (locks Mark edits and the active script version) or practice (simulation only, separate record), plus an optional variant.
- **Caller tab.** STANDBY, GO, Done, Skip, Failed and an explicit Recall (with confirmation) act on the selected Marks, or on the follow position if nothing is selected. Separate from these are the showtimer (start/pause/reset), the session clock, manual timecode, the session log and unknown deliveries.
- **Operator tab** (also the tablet **Live** tab at `/m`). Each operator records receipt and execution with their position.
- **Outputs tab.** Mock/OSC/UDP/TCP/HTTP devices and actions per Mark or category, with delay, simulation and connect/disconnect. Nothing is sent until outputs are **armed** for the session with confirmation. "Block all outputs" stops every session at once. Motion, SFX and safety categories never get an output.
- **Report tab.** JSON or CSV.

Real protocols are tested against local receivers only. Validate every device on site before a show.

## Production planning (gate 3)
Workspace → **Planning** (`/p/<id>/plan`). The tabs are Running order, Timeline, Notes & tasks, Checklists, and Groups & dependencies. Exports are in the header (CSV; the API also offers `fmt=json|xlsx`). Tablets get a Checklist mode at `/m`.

## LAN without internet (gate 2)
```bash
# desktop app as LAN host on one interface (never 0.0.0.0): tablets use https://<ip>:8443/m
SSM_LAN_BIND=192.168.1.20 SSM_LAN_PORT=8443 "PWL Show Script Manager"
# or the bare host
ssm-host --bind 192.168.1.20 --port 8443 --local-port 8765      # DATA_DIR/STORE as above
```
1. Install `https://<ip>:8443/api/lan/ca.crt` once on each tablet and check the SHA-256 fingerprint shown in Team → Devices. The PWA's offline mode needs a trusted certificate.
2. Team → People: add a person and a role. Team → Devices: show the pairing QR (single use, 10 min) and scan it on the tablet.
3. Revoke a device in Team → Devices. Its token stops working at once and the tablet wipes its cache.

The browser preview runs with `OWNER_ACCESS=open` (anyone without a token is the owner). That is for review only. Desktop and LAN hosts use `OWNER_ACCESS=loopback`.
Data location (desktop): `<userData>/data/project.db` (+ `-wal`), `<userData>/data/files/<sha256>`, `<userData>/data/backups/`.

## Migration & rollback
`schema_migrations` in SQLite, `schema_version` in every package; newer data is refused (ERR_0x100F). Automatic restore points before import/renumber/script removal/restore; local backups with SHA-256 verify and restore-as-new-production. See `docs/migration-plan.md`.

## Live safety
GO is communication, not a machine command (ADR-0005, ADR-0013).
- **Disarmed by default.** Outputs are disarmed until armed per session, and are disarmed again on every host restart.
- **One send per GO.** Each explicit GO sends each mapped action at most once. Nothing is retried, queued or replayed after a reconnect.
- **Unconfirmed sends.** A send without confirmation is shown as **unknown**, and the operator verifies it externally.
- **Never queued offline.** The offline outbox accepts only Mark edits. Live actions are refused there (ERR_0x1024), and stale live actions are refused too (ERR_0x1043).
