# Test plan & actual results

## Gate 2 — Collaboration (2026-12-12)

### Baseline before changes (gate-1 code, untouched)
| Suite | Result |
|-------|--------|
| `cd backend && python -m pytest tests -q` (preview, MongoDB) | **48 passed, 1 skipped** |
| `cd desktop && yarn test` | **4 passed** |

### Results after implementation
| Suite | Host / runtime | Command | Result |
|-------|----------------|---------|--------|
| Lint | — | `ruff check --isolated --select E,F,W --line-length 200 backend` | 2 findings left, both gate-1 code (E731 lambdas at server.py:215 and :874); no findings in gate-2 files |
| Full backend suite: unit, store (schema v2), cross-host, gate-1 acceptance, gate-2 acceptance, LAN TLS, API | preview (MongoDB) | `cd backend && python -m pytest tests -q` | **67 passed, 1 skipped** |
| Gate-1 + gate-2 acceptance + API | desktop host (PyInstaller `ssm-host`, SQLite WAL) | `SSM_API_BASE=http://127.0.0.1:8791 pytest tests/test_acceptance.py tests/test_collab.py tests/test_ssm_api.py` | **53 passed** |
| LAN TLS (T15/T21) | real `lan_tls.py` process bound to the container interface IP | `pytest tests/test_lan_tls.py` | **4 passed**: refuses 0.0.0.0 (ERR_0x1026); TLS works only with the local CA (default trust store → SSLError, plain HTTP → refused); IP in the certificate SAN; CA download has no key; LAN client without a token → 401 ERR_0x1021; PWA served with the same-origin marker; pairing over HTTPS; live event over WSS |
| Desktop unit | Node `node:test` | `yarn test` | **4 passed** |
| Offline smoke, dev shell + new host binary | Electron 33, Linux arm64, Xvfb | `scripts/build-and-smoke.sh` | **ok**: 11 Marks rendered, IPC allowlist enforced, no Node in the renderer, 0 blocked/external requests (`docs/evidence/g2-smoke-dev.json`) |
| Offline smoke, packaged app | electron-builder `linux dir` | same script | **ok** (`g2-smoke-packaged-linux.json`) |
| Offline smoke, packaged app in **LAN mode** (`SSM_LAN_BIND=<ip>`) | packaged app + TLS listener | same script | **ok** (`g2-smoke-packaged-linux-lan.json`); `https://<ip>:8445/api/lan/info` and `/m` reachable with the CA |
| Frontend E2E (desktop + 400×820 mobile) | testing agent, preview | iteration_3 | about 90 %. 3 defects found and fixed: (1) T03 silent overwrite on seeded Marks without a revision; (2) mobile status stuck on OFFLINE after the network returned; (3) fuzzy candidate cut mid-word. 2 minor: role matrix clipped; cache not wiped on revoke |
| Frontend E2E retest | testing agent, preview | iteration_4 | **5/5 fixes pass, regression 6/6**. 2 cosmetic follow-ups fixed afterwards: revoked state kept across an offline reload; matrix headers hyphenate |
| Windows EXE/MSI/portable, macOS DMG x64/arm64 | GitHub Actions | `desktop-build.yml` (updated for gate 2) | **not run**: needs the GitHub repository (B-03) |
| Physical tablet on an isolated venue LAN | — | manual | **not run** (R-10): needs a PWL iPad/Android device and the venue network |

### New fixtures
`tests/fixtures/version_v1.txt` and `version_v2.txt` (moved, rewritten and deleted lines for T05), `tests/collab_helper.py` (prints a pairing code), `tests/versions_setup.py`.

## Gate 1 — Core (accepted)
| Suite | Result |
|-------|--------|
| Preview full suite | 48 passed, 1 skipped |
| Desktop SQLite host acceptance + API | 38 passed |
| Desktop unit | 4 passed |
| Dev + packaged Linux smoke | ok (`docs/evidence/smoke*.json`) |
| Frontend E2E iteration_2 | 12/15; 3 bugs fixed and re-verified |

## Acceptance mapping
See `docs/traceability.md`. Gate 1: T01 T02 T06 T09 T10 T11 T17 T19, plus basics of T21/T22/T23. Gate 2: T03 T04 T05 T15 T21.
