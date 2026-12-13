# Test plan & actual results

## Gate 6 — Reliability (2026-12-13)

### Baseline (gate-5 final regression)
| Suite | Result |
|-------|--------|
| Backend suite, preview (MongoDB) | **106 passed, 1 skipped** |
| Desktop unit | **4 passed** |

### Results after implementation
| Suite | Host / runtime | Result |
|-------|----------------|--------|
| Full backend suite (gates 1–6 incl. `test_reliability.py`, `test_signoff.py`, `test_standalone_build.py`, schema v6) | preview (MongoDB) | **124 passed, 1 skipped** |
| All host suites via `scripts/ci_host_tests.py` (unit, SQLite store, cross-host, T16/T22 multi-process, acceptance gates 1–6, API) | clean Python 3.11 venv from public PyPI, `env -i` (no MongoDB, no Emergent keys), SQLite | **121 passed** |
| Gate 1–6 acceptance + API + sign-off | PyInstaller `ssm-host` binary (41 MB, linux arm64), offline | **99 passed** |
| Desktop unit; dev / packaged / packaged-LAN Electron offline smoke | Linux arm64, Xvfb | **4 passed; ok / ok / ok** |
| i18n check | Node | **1044 strings, 0 problems** |
| Wheel availability for every pinned host dependency | `pip download --only-binary` cp311 | **win_amd64 / macOS x86_64 / macOS arm64 all resolve** |
| Workflow lint | actionlint | **ok** |
| Frontend E2E (reliability page, sign-off PDF NL/EN, backups, standby panel, updates, help/manual NL/EN, i18n EN/FR/DE) | testing agent iteration_12 | **100 % of flows**; 2 minor design items (FR top bar 1280 px overflow, untranslated diagnostics details) fixed afterwards, retest iteration_13 |
| Windows x64 / macOS x64 / macOS arm64 installers | GitHub Actions | run 49108184162 (commit f464f4b): macOS x64 + arm64 **success**, Windows **failed** (host tests). Windows host tests (autocrlf), i18n temp dir and desktop IPC sender checks have since been fixed; awaiting the GitHub run on the pushed commit |
| Two physical hosts on a venue LAN (takeover drill) | — | **not run** (automated with two real host processes on one machine) |

New tests/fixtures: `backend/tests/test_reliability.py` (T16/T22 + load), `test_signoff.py`, `test_standalone_build.py`, `tests/fixtures/dev_release_key.hex` (DEV ONLY), `tests/fixtures/plugins/`. Evidence: `docs/evidence/g6-reliability.jpeg`, `g6-signoff.jpeg`, `g6-signoff-nl.pdf`, `g6-signoff-en.pdf`; manual `docs/manual/manual-{nl,en}.pdf`.

## Gate 5 — Advanced (2026-12-13)

### Baseline before changes (gate-4 code)
| Suite | Result |
|-------|--------|
| Backend suite, preview (MongoDB) | **94 passed, 1 skipped** |
| Desktop unit | **4 passed** |

### Results after implementation
| Suite | Host / runtime | Result |
|-------|----------------|--------|
| Full backend suite (gates 1–5, incl. `test_advanced.py`, schema v5) | preview (MongoDB) | **106 passed, 1 skipped** |
| Gate 1–5 acceptance + API (`test_acceptance`, `test_collab`, `test_production`, `test_live`, `test_advanced`, `test_ssm_api`) | desktop SQLite host from source | **92 passed** |
| Same suites | PyInstaller `ssm-host` binary (59.8 MB, linux arm64) | **92 passed** |
| Desktop unit; dev / packaged / packaged-LAN Electron offline smoke | Linux arm64 | **4 passed; ok / ok / ok** (`pills 11, blocked [], ipcRejected, nodeIsolated`) |
| i18n check (`node frontend/scripts/check-i18n.mjs`) | Node 24 | **962 strings, 0 problems** (no missing FR/DE, placeholders and ERR codes kept) |
| Lint (`ruff --isolated --select E,F,W --line-length 200`) | — | 2 findings, both pre-existing gate-1 lambdas |
| Frontend E2E | testing agent iteration_8 | about 88 %. Every T14/T20/T23 flow passed. Found: TopBar overflow (HIGH); key save jumping back to Ollama, paper preset doing nothing (MEDIUM); several LOW/design items |
| Frontend retest | testing agent iteration_9 | 11 of 13 retests pass. TopBar was still too wide, and the mobile PTT summary sat under the nav. Both fixed afterwards: View menu, labels only ≥ 2200 px, mobile height. Verified by measuring the header at 1280/1440/1920 px in NL/FR/DE: scrollWidth equals clientWidth everywhere |
| Real cloud AI providers (OpenAI/Anthropic/Gemini) | — | **not run** (needs PWL's own keys). Ollama path tested against an HTTP stand-in that implements Ollama's `/api/chat`, not against a real Ollama |
| Two-device push-to-talk audio | — | **not automated** (signalling, rights and the outage are tested; real audio between two devices needs a manual LAN test) |

New fixtures/tests: `backend/tests/test_advanced.py` (12 tests incl. a local Ollama-compatible provider that counts requests), `frontend/scripts/check-i18n.mjs`, `scripts/fake_ollama.py`. Evidence: `docs/evidence/g5-ai.jpeg`, `g5-intercom.jpeg`, `g5-brand-de.jpeg`, `g5-topbar-de-1280.jpeg`.

## Gate 4 — Live (2026-12-12)

### Baseline before changes (gate-3 code)
| Suite | Result |
|-------|--------|
| `cd backend && python -m pytest tests -q` (preview, MongoDB) | **79 passed, 1 skipped** |
| `cd desktop && yarn test` | **4 passed** |

### Results after implementation
| Suite | Host / runtime | Result |
|-------|----------------|--------|
| Full backend suite (gates 1–4, incl. `test_live.py`, LAN TLS, cross-host, schema v4) | preview (MongoDB) | **94 passed, 1 skipped** |
| Gate 1–4 acceptance + API (`test_acceptance`, `test_collab`, `test_production`, `test_live`, `test_ssm_api`) | desktop SQLite host from source (`python server.py --port 8790`) | **80 passed** |
| Same suites | PyInstaller `ssm-host` binary (59.7 MB, linux arm64) | **80 passed** |
| Crash during send: host killed with SIGKILL mid-delay, restarted | SQLite host subprocess (`test_crash_during_delayed_send_becomes_unknown_not_replayed`) | **passed**: the dispatch is `unknown` / not replayed, the session is disarmed with no authority, the mock receives nothing after the restart, and the show lock survives |
| Real protocols on loopback (OSC/UDP datagrams decoded, TCP line + reply, HTTP POST with dispatch header) | local receivers in the test process | **passed**. Hardware/vendor validation: **not run** |
| Lint (`ruff --isolated --select E,F,W --line-length 200`) | — | 2 findings, both pre-existing gate-1 lambdas; none in gate-4 files |
| CI workflow lint (`actionlint` 1.7.7, `macos-15-intel` declared in `.github/actionlint.yaml`) | — | **ok** |
| Desktop unit | Node | **4 passed** |
| Dev / packaged / packaged-LAN Electron offline smoke | Linux arm64 | **ok / ok / ok** (`pills 11, blocked [], ipcRejected, nodeIsolated`) |
| Frontend E2E (Dutch date picker, Live caller/operator/outputs/report, show lock, practice, mobile Live tab) | testing agent iteration_6 | about 93 %. Every requested flow passed. Found: (HIGH) starting a practice while a rehearsal ran jumped back to the rehearsal (stale URL closure); (MEDIUM) the script select was empty on a cold load; (LOW) the inspector kept a rejected title; the unknown box stayed after verify; en-US dates, raw JSON toasts, English report labels |
| Frontend retest | testing agent iteration_7 | **100 % of the retests pass**. Follow-ups fixed afterwards: the report separates open and verified unknown deliveries; output statuses localised in the report; a device reconnects at once after a settings change |
| Windows/macOS installers, physical tablets, real lighting/sound/video devices | — | not run (B-03, R-10, hardware trial) |

New fixtures/tests: `backend/tests/test_live.py` (15 tests incl. loopback receivers and crash/restart). SQLite schema v4 (`test_store_sqlite` now expects 4). Evidence: `docs/evidence/g4-live-caller.jpeg`, `g4-live-operator.jpeg`, `g4-live-outputs.jpeg`, `g4-live-report.jpeg`, `g4-date-picker.jpeg`.

## Gate 3 — Production (2026-12-12)

### Baseline before changes (gate-2 code)
| Suite | Result |
|-------|--------|
| `cd backend && python -m pytest tests -q` (preview, MongoDB) | **67 passed, 1 skipped** |
| `cd desktop && yarn test` | **4 passed** |

### Results after implementation
| Suite | Host / runtime | Result |
|-------|----------------|--------|
| Full backend suite (gates 1–3, incl. `test_production.py`, LAN TLS, cross-host, schema v3) | preview (MongoDB) | **79 passed, 1 skipped** |
| Gate 1–3 acceptance + API | desktop SQLite host (`python server.py`, then the PyInstaller `ssm-host`) | **65 passed** |
| Lint (`ruff --select E,F,W`) | — | 2 findings, both pre-existing gate-1 lambdas; none in gate-3 files |
| Desktop unit | Node | **4 passed** |
| Dev / packaged / packaged-LAN Electron offline smoke | Linux arm64 | **ok / ok / ok** (`docs/evidence/g2-smoke-*.json`, regenerated by `scripts/build-and-smoke.sh`) |
| Frontend E2E (planning page + mobile checklist mode) | testing agent iteration_5 | **92 %: every requested flow passed**. Fixed afterwards: (1) checklist item ids reused by line position; (2) an empty group reported "confirmed"; (3) timeline label blocked dragging chips at 00:00; (4) assignee/mention lists showed every account on the host instead of production members; (5) the template select could not be re-applied; (6) generic error codes for "section has sub-sections" and "duplicate session"; (7) the default session used the UTC date; (8) owner shown as "local". The fixes are covered by the updated tests plus a screenshot re-check. |
| Windows/macOS installers, physical tablets | — | not run (B-03, R-10), unchanged from gate 2 |

New fixtures/tests: `backend/tests/test_production.py` (12 tests; it cleans up its plan template), seeded demo planning on the sample production.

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
See `docs/traceability.md`. Gate 1: T01 T02 T06 T09 T10 T11 T17 T19, plus basics of T21/T22/T23. Gate 2: T03 T04 T05 T15 T21. Gate 3: T12 T13 T18. Gate 4: T07 T08. Gate 5: T14 T20 T23. Gate 6: T16 T22 + operational load.
