# Test plan & actual results (gate 1 — Core, 2026-12-12)

## Baseline before changes
`python -m pytest tests -q` on preview → **26 passed, 1 failed** (`test_root_and_sample` asserted exactly 11 sample Marks; an earlier UI test had added one). The assertion was relaxed to `>= 11`; no product behaviour changed.

## Results after implementation
| Suite | Host / runtime | Command | Result |
|-------|----------------|---------|--------|
| Lint | — | `ruff check --select F backend` | pass |
| Unit + store + cross-host + API + acceptance | preview host (MongoDB) | `cd backend && python -m pytest tests -q` | **48 passed, 1 skipped** (T17 failure hook needs `SSM_TEST_HOOKS=1`) |
| API + acceptance | desktop host (SQLite WAL) | `SSM_API_BASE=http://127.0.0.1:8790 pytest tests/test_acceptance.py tests/test_ssm_api.py` | **38 passed** |
| Desktop unit (IPC validation, monitor recovery) | Node 24 `node:test` | `cd desktop && yarn test` | **4 passed** |
| Offline smoke, dev shell + PyInstaller host | Electron 33, Linux arm64, Xvfb | `npx electron . --smoke` | **ok** — 11 Marks rendered, IPC allowlist rejects `fs:read`, no Node in renderer, 0 blocked/external requests (`docs/evidence/smoke.json`) |
| Offline smoke, packaged app | electron-builder `linux dir` | `dist/linux-arm64-unpacked/pwl-show-script-manager --smoke` | **ok** (`docs/evidence/smoke-packaged-linux.json`) |
| Frontend E2E | testing agent, preview | iteration_2 | 12/15 → the 3 bugs found (fast-edit false conflict, hidden categories exported from the UI, a missed renumber conflict) were fixed and re-verified |
| Windows EXE/MSI/portable, macOS DMG x64/arm64 | GitHub Actions | `desktop-build.yml` | **not run** — needs the GitHub repository (B-03) |

## Acceptance mapping
See `docs/traceability.md` (T01 T02 T06 T09 T10 T11 T17 T19 + T21/T22/T23 basics).
