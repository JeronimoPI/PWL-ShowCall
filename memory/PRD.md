# PRD — PWL Show Script Manager

## Original problem statement
"PWL Show Script Manager" — approved Phase 1 plan: offline-first desktop app (macOS/Windows) by Painting with Light for technical teams to import show scripts, place cue Marks, annotate and prepare productions. Originals never change; Marks/annotations stored separately and anchored. Phase 1 = roadmap phase 1: F01, F02, F06, F09, F10, F11, F17, F19 + basics of F21, F22, F23. Gates 2–6 later. Live safety rules apply to every phase.

## Architecture
- Host API: FastAPI (`backend/`), MongoDB in preview, content-addressed file store `DATA_DIR/files/<sha256>`; error codes ERR_0x10xx.
- UI: React + Tailwind + shadcn, react-pdf (local worker), bundled fonts; NL default, EN complete, FR/DE prepared.
- Desktop: Electron scaffold (`desktop/`), unsigned build workflow (`.github/workflows/desktop-build.yml`).
- Docs: `docs/` ADRs, risk register, migration plan, test plan, spikes, licences, traceability matrix.

## Personas
PWL designers/programmers (LX, video, audio, SFX, motion, deco), stage managers/production leads; later operators/crew.

## Implemented (2026-12-12)
- Productions library: create (starter set / template), duplicate structure/full, archive/reopen, delete, package open (.ssm/.ssmx), metadata, modules with dependency checks, restore points (auto + manual), audit trail, production/category templates.
- Scripts: PDF/DOCX/TXT/image import, SHA-256 verify, inline view + original PDF/image view.
- Marks: text-selection & click placement (word-snapped), point Marks on PDF/images, 4 display modes, copy/move/delete, search & jump, undo/redo, autosave, custom fields (10 types), required/defaults.
- Categories: 9-category starter set, colour/prefix/icon/display/visibility, auto/manual numbering, point numbers, padding, renumber preview/apply, locks, duplicate block.
- Annotations: pen (pressure), highlight, underline, line, arrow, rect, ellipse, text, symbols; style, rotation, scale, grouping, layers personal/shared with hide/lock, link to Mark.
- Import: CSV/TSV/XLSX/JSON/XML/clipboard, mapping + presets, category detection, conflict check, selective update, preview, commit, one-step undo, history; grandMA/QLab/Resolume adapters NOT VALIDATED.
- Export: full/discipline/cue-list PDF, XLSX, DOCX, CSV, JSON, package, encrypted package, ZIP with attachments; layout options, preview, batch, presets; UTF-8 filenames.
- Workspace: resizable panels, toggles, pop-out script windows, zoom/font size, dark/light (contrast-safe category ink), configurable shortcuts with conflict handling, layout presets import/export, show bar (navigation only, outputs disarmed).
- Tests: 27 backend pytest (unit + API) passing; E2E run iteration_1 all flows working.

## Known blockers / partial
- B-01 resolved (2026-12-12): desktop uses SQLite WAL store + PyInstaller host; packaged Linux smoke passes.
- B-02: OCR engine not bundled. B-03: Windows/macOS CI build not yet run (needs GitHub repo). B-04: signing certificates from PWL.
- Inline annotations drift on font-size reflow; individual panels cannot yet float as separate OS windows.

## Gate 1 "Core" iteration (2026-12-12)
- Specs 01–04 stored in docs/spec. SQLite WAL desktop store with migrations (STORE=sqlite), atomic file writes, Mark revision + expected_revision (no silent overwrite, per-Mark edit queue in UI), anchor quote/prefix/suffix, automatic insert numbering (LX 002.1), renumber conflict detection, transactional import, hidden categories excluded from export, per-layer annotation export (JSON/SVG), hardened packages (traversal/hash/schema), local backups (create/verify/restore), dock swap.
- Desktop: secure IPC allowlist + validation, sandbox/contextIsolation, offline network guard, CSP UI bundle, keychain IPC, monitor recovery, smoke mode; real Electron smoke + packaged Linux app smoke pass.
- Tests: preview 48 passed/1 skipped; SQLite host 38 passed; desktop node tests 4 passed.

## Gate 2 "Collaboration" (2026-12-12) — F03 F04 F05 F15 F21, acceptance T03 T04 T05 T15 T21
- Host API: principals (owner = accountless loopback/preview-open; devices = bearer tokens), deny-by-default route allowlist, per-production reusable roles × per-category actions + personal allow/deny overrides (deny wins), guards on every endpoint, readable-category filtering, blob guard, audit of denials (authz.py, ADR-0008).
- Identity: local users (Argon2id optional password, soft delete), QR pairing (single-use 10-min codes, guest devices 1–72 h), device revoke (WS closes, PWA wipes cache), heartbeat (battery/mode/outbox) (collab.py).
- Sync: monotone per-production event log + WebSocket (backlog/ready/ping) + polling fallback; idempotent outbox commands with operation_id + expected_revision → explicit conflicts; only Mark edits queueable (GO refused ERR_0x1024) (ADR-0010).
- Versions: drafts beside active, exact/context/fuzzy(word-snapped)/orphan matching, review decisions (approve right), side-by-side diff, discipline report, release with show lock, review queue (re-place), rollback with anchor snapshots, annotations flagged (versions.py, ADR-0011).
- LAN: lan_tls.py / `ssm-host --bind <ip>` — local CA + server cert, explicit interface, TLS + loopback listeners, serves PWA; desktop `SSM_LAN_BIND` (ADR-0009).
- Mobile PWA `/m`: pairing, cues/script/checklist(placeholder gate 3)/device modes, IndexedDB cache + outbox, SW app shell, stale banner, conflict sheet, capabilities list.
- Desktop UI: Team dialog (People/overrides, Roles matrix, Devices + pairing QR + LAN CA), Versions dialog (upload/review/diff/queue/release/rollback/show lock), live status + auto refresh, review badge.
- Error codes added ERR_0x1020–0x1026 (0x1010–0x1016 already used by gate-1 UI/desktop). SQLite schema v2.
- Tests: preview 67 passed/1 skipped; SQLite binary host 53 passed; LAN TLS 4 passed; desktop 4 passed; dev/packaged/packaged-LAN Electron smokes ok; testing agent iteration_3 (3 defects fixed) + iteration_4 (5/5 fixes pass).
- Open: physical tablet field test (R-10), at-rest DB encryption + key recovery, 2FA, watermarks (T21 partial), Windows/macOS CI run (B-03), signing (B-04), OCR (B-02).

## Gate 3 "Production" (2026-12-12) — F12 F13 F18, acceptance T12 T13 T18
- backend/production.py (ADR-0012): sections tree + running order (cumulative start, totals, runs with per-section actuals, averages, deltas); timings separate from Marks (relative/absolute, start/end, timecode, planned vs measured, own revision); notes/tasks (targets project/mark/section/text, private=author-only and never exported/snapshotted/evented, assignee, due, priority, custom statuses, approval gate, threads + mentions, dashboard/inbox, archive); checklists templates + per-session runs (snapshot items, completion lock); groups (nesting w/o cycles, parallel/sequential, master, delay, optional/enabled, duplicate, per-member per-session confirmation), dependencies with cycle detection (incl. sequential groups), communication-only overrides (safety/MOT/SFX refused), variants, graph with topo order; plan templates (save/apply/delete); exports CSV/JSON/XLSX for running order, tasks, checklists, graph.
- Snapshot/restore/package/clone/delete include planning collections (id remap). SQLite schema v3. Errors ERR_0x1030–0x1035. Sample production seeded with acts/scenes, timings, pre-show checklist, parallel group.
- Frontend: /p/:pid/plan (Running order, Timeline drag, Notes & tasks, Checklists, Groups & dependencies + SVG graph), TopBar Planning button, mobile Checklist mode.
- Tests: preview 79 passed/1 skipped; SQLite host 65 passed; testing agent iteration_5 92% → all issues fixed.

## Gate 4 "Live" (2026-12-12) — F07 F08, acceptance T07 T08 (+ disconnect, duplicate invocation, crash)
- backend/showlive.py (ADR-0013): sessions (rehearsal/show/practice) with snapshot of active script version + Mark revisions, variant exclusion, one rehearsal/show at a time (practice apart); state machine pending→standby→called→acknowledged→completed + skipped/failed/unknown, per-operator acks, multi-Mark all-or-nothing, explicit recall (confirm, new invocation/event), verify for unknown/failed; monotone seq + UTC + monotonic elapsed; showtimer separate from session clock and manual timecode; operation_id idempotency (replayed), stale (>15 s) actions refused; show lock (production.live_lock + script.show_locked) on Mark create/patch/delete/restore, renumber, import, restore point; arm with confirm = output authority (HOST_ID, disarmed on restart), global block; dispatch identity session:mark:invocation:map, no retries/queue, unknown on timeout, crash → unknown not replayed; safety categories (MOT/SFX/safety) never mapped/sent; reports JSON/CSV (first-GO deviation, recalls, acks, outputs, open/verified unknown deliveries).
- backend/adapters.py SDK: mock (deliver/fail/timeout/no_feedback + inbox), OSC/UDP/TCP/HTTP (loopback-validated only; hardware pending), planned protocols refused ERR_0x1048, SSRF guard (literal private/loopback IP), allowlist, rate limit.
- New right `call` (migration adds to admin roles). SQLite schema v4. Errors ERR_0x1040–0x1048. Devices/maps in packages arrive disabled; session history stays on host.
- Frontend: /p/:pid/live (Caller, Operator, Report, Outputs tabs; status strip with connection/authority/version/armed/global block/showtimer/session clock/timecode), TopBar Live button, mobile /m Live operator tab, ACL matrix shows `call`. Dutch date picker (DateField, nl locale, dd-MM-yyyy) for task deadlines; dd-MM-yyyy HH:mm dates in task meta and session list.
- CI: desktop-build.yml → windows-latest, macos-15 (arm64), macos-15-intel (x64), per-arch dist:mac:arm64 / dist:mac:x64, runner-arch check, block-style YAML (old flow maps with ${{ }} were invalid YAML), actionlint ok.
- Tests: baseline 79/1 skipped → preview 94 passed/1 skipped; SQLite source host 80 passed; ssm-host binary 80 passed; desktop 4; dev/packaged/LAN smokes ok; testing agent iteration_6 (~93%, fixes) → iteration_7 100% of retests.

## Gate 5 "Advanced" (2026-12-13) — F14 F20 F23, acceptance T14 T20 T23
- User choices: own AI keys per production + local Ollama (no Emergent key in the app); PTT working on the LAN; FR/DE generated with ChatGPT (gpt-5.2 via the Emergent key at dev time only, scripts/translate_ui.py).
- backend/ai.py (ADR-0014): opt-in (ERR_0x1050), consent for cloud (0x1051), paused during show (0x1052), write-only keys (never exported/packaged), single egress call_provider (OpenAI chat completions, Anthropic messages x-api-key, Gemini generateContent, Ollama /api/chat; Ollama IP loopback/LAN only), semaphore 1, minimal prompt, cache per version (sha256), usage/cost ledger + budget, kinds detect_marks/categorize/summarize/suggest_tasks/conflicts/translate, allowlisted payloads, accept via normal create_mark/patch_mark/create_task (APPLY hook in server.py), duplicate status for already-accepted, no import of live modules.
- backend/intercom.py (ADR-0015): channels group/discipline/private/announce with rights, messages (priority, mark/section/task link), read receipts, unread/urgent counts, DND prefs, PTT signalling in memory (join/leave/talk/stop/offer/answer/ice, listen-only without post right), owner switch /intercom/state (ERR_0x1057); sample channels Algemeen + Omroep seeded.
- backend/branding.py (ADR-0016): branding (preset pwl/contrast/stage/paper, accent, export header, default lang, terminology[lang][key]), logo PNG/JPEG/WebP ≤2 MB magic-checked (no SVG), /me/prefs lang; marks.translations; export ?lang= (titles + CSV/XLSX headers via exporters.COL_LABELS).
- SQLite schema v5; errors ERR_0x1050–0x1057 (0x1055 = 424 and 0x1057 = 409 because the ingress replaces 502/503 bodies).
- Frontend: /p/:pid/ai, /p/:pid/intercom, /p/:pid/brand pages; TopBar icon nav + View menu (display mode, zoom, font, panels); useBranding hook (terms in useT, preset/accent CSS vars, logo); Inspector translations; ExportDialog lang; mobile Chat tab (6 tabs, PTT collapsed); i18n_adv.js + i18n_fr.json/i18n_de.json (962 strings) + scripts/dump-i18n.mjs + check-i18n.mjs.
- Test stand-in: scripts/fake_ollama.py (deterministic, NOT a model) on 127.0.0.1:11434 for UI tests.
- Tests: baseline 94/1 skipped → preview 106 passed/1 skipped; SQLite source 92; ssm-host binary 92; desktop 4; smokes ok; testing agent iteration_8 (~88%) → iteration_9 (11/13) → TopBar + mobile PTT fixed and measured.

## Known blockers (historic)
- B-01: desktop installer needs local store (SQLite port) — preview uses MongoDB.
- B-02: OCR engine not bundled.
- Installers not executed/signed; panel pop-out & monitor recovery only in desktop shell; inline annotations drift on font-size reflow.

## Backlog
- P0: SQLite store for desktop (B-01), bundle Tesseract OCR (B-02), run installer pipeline.
- P1: anchor inline annotations to blocks; PDF text-layer selection → text anchors; script/device templates; keychain wiring in UI.
- P0 (await PWL approval for gate 6): failover/split-brain (F16), installers/updates (F22) per spec 04.
- P1 (gate 5 follow-ups): run real OpenAI/Claude/Gemini with PWL keys; manual two-device PTT test on the LAN TLS host; OS keychain for AI keys; native review of FR/DE; side-by-side translated scripts; semantic search/AI OCR; online TURN; Stream Deck; chat file attachments.
- P1 (gate 4 follow-ups): hardware validation per protocol on site (OSC/UDP/TCP/HTTP), MIDI/MSC, Art-Net/sACN, LTC/MTC, RS-232, WebSocket, Companion; inbound triggers; keyboard GO shortcut + second-monitor caller view; show-report PDF.
- P1 (gate 3 follow-ups): bulk edit of group members, deadline notifications (gate 5).
- P0 (carried): run the GitHub Actions matrix (windows-latest, macos-15, macos-15-intel) once the repo is pushed.
- P0 (carried): field test T15 on PWL iPad/Android on an isolated LAN; decide R-06 (Python host vs Node/TS).
- P1: at-rest encryption + key recovery (SQLCipher), 2FA for online admin, export watermarks, annotation geometry transfer on version release.
- P2: gates 3–6 (timeline/tasks/groups/checklists, showcalling + adapters, AI/intercom/i18n, failover/signed releases).

## Dec 2026 — Critical build fix: standalone CI (no Emergent deps)
- Root cause: CI installed backend/requirements.txt (dev-pod pip freeze) incl. emergentintegrations==0.2.2 (private index) + litellm from Emergent URL.
- Added backend/requirements-host.txt (runtime, public PyPI) + requirements-dev.txt; Python 3.11 on all runners; cryptography 48.0.1 (last with macOS x86_64 wheels).
- emergentintegrations/litellm removed from requirements.txt; scripts/translate_ui.py now uses public OpenAI API (OPENAI_API_KEY).
- @emergentbase/* moved to optionalDependencies, CI uses --ignore-optional and asserts not in bundle.
- PyInstaller: reliability/plugin_runner hidden imports + release_keys.json data (frozen host previously crashed).
- Tests path-independent (tests/_paths.py); scripts/ci_host_tests.py runs all 114 host tests offline on SQLite; Windows-safe desktop test script; plugin_runner rlimits guarded on Windows.
- Verified: clean venv install, pip check, 3-platform wheel downloads, Linux build+packaged smoke, testing agent iteration_10/11 pass. Real GitHub runners NOT executed yet.
- Phase 6 (Reliability) still in progress — reliability backend/tests exist and pass; docs/report pending.

## Dec 2026 — Gate 6 completion: sign-off sheet, docs, manual
- Pre-show sign-off sheet: GET /api/productions/{pid}/diagnostics/signoff.pdf?lang=nl|en (backend/signoff.py) — 1-page A4, diagnostics + manual checks + signatures, SHA-256 ref (X-SSM-Diagnostics-Ref), audited. Hand-signed (user choice).
- Reliability page /p/:pid/reliability (shield icon): diagnostics + PDF, backups, standby/manual takeover, signed updates, plugins.
- Manual NL+EN: in-app /help (? icon in workspace + library), source frontend/src/lib/manual.json, PDFs via scripts/build_manual.py → docs/manual + frontend/public/manual.
- Docs: ADR-0017 (reliability), ADR-0018 (signed updates/plugins), ADR-0019 (standalone deps); traceability T16/T22, test-plan gate 6, README gate 6.
- CI signs release manifest when RELEASE_SIGNING_KEY secret is set.
- Tests: preview 124 passed/1 skipped; clean-venv SQLite 121 passed; binary 99 passed; smoke ok; testing agent iteration_12/13 pass.
- Backlog: run GitHub Actions on real runners; PWL production signing key; Apple/Windows certs; external backup targets; physical two-host takeover drill; native FR/DE review.

## Dec 2026 — Build fix re-reported
- GitHub still ran the old workflow (repo not yet saved to GitHub). Local workflow never installs requirements.txt.
- Added committed pinned lockfiles frontend/yarn.lock.pinned, desktop/yarn.lock.pinned (platform doesn't commit yarn.lock); CI copies them.
- Added missing desktop/build/icon.icns + icon.ico (electron-builder would fail on win/mac); checksums include .msi; WS ConnectionClosed caught.
- Clean-clone replay of workflow on Linux: install OK, pip check OK, 123 host tests, frontend/desktop builds, PyInstaller, binary 99 API tests, Electron smoke, pack — all pass. testing agent iteration_14 pass. Real Windows/macOS runners still unverified.

## Dec 2026 — Windows CI fixes
- Root causes: autocrlf changed signed plugin fixtures (fixed via .gitattributes, byte-exact signing kept); i18n scripts used /tmp + bare-path ESM import (load-dicts.mjs, os.tmpdir, pathToFileURL); WS disconnect handled promptly (collab.events_ws + _until_disconnect, SSM_TEST_HOOKS ws-subscribers hook).
- Pinned lockfiles renamed to yarn.lock.pinned (platform skipped yarn-ci.lock).
- Simulated Windows checkout (autocrlf=true clone): ci_host_tests 126 passed; preview 138 passed/1 skipped.
- Pending: real Windows GitHub run (GitHub connector not yet connected), commit SHA verification.
- Windows desktop start fix: desktop/ipc.js path-based trustedSender (win32 drive/UNC, case-insensitive on Windows), smoke ok requires app:info, NSIS-only Windows installer, sender fuzz (52 cases) in yarn test. testing agent iteration_16 pass. Awaiting real GitHub Windows run after Save to GitHub.
- Dec 13: Windows run 49157044066 failed only on load test (test race, dup op vs act op on same mark → valid 409). Test fixed (shared op id + shuffle). 126 host tests pass; iteration_17 pass. Awaiting Save to GitHub + real Windows run.
