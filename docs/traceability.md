# Traceability matrix — gates 1 "Core", 2 "Collaboration", 3 "Production" (F01–F23, acceptance T01–T23)

Legend: **implemented** · **partial** · **blocked** · **planned**. Tests: `backend/tests/*` (pytest), `desktop/test/*` (node:test), `desktop main.js --smoke` (real Electron), testing-agent reports `/app/test_reports/iteration_*.json`.

## Gate-1 acceptance cases
| Test | Requirement | Status | Evidence |
|------|-------------|--------|----------|
| T01 | Import PDF, DOCX, TXT, scan; original hash unchanged; Mark correct under zoom/scroll; inline never changes source | **implemented** (OCR blocked, B-02) | `test_acceptance.py::test_t01_*` (hash, verify, byte-identical download, point anchors normalised), text anchors with quote/prefix/suffix |
| T02 | Insert LX 002.1 between 002/003; lock 003; renumber preview shows conflict; cancel changes nothing | **implemented** | `test_t02_insert_lock_renumber_preview`, `test_t02_locked_high_number_first_is_conflict`; UI verified iteration_2 |
| T06 | Required field missing → refused; schema change keeps old data | **implemented** | `test_t06_required_and_schema_change` (ERR_0x1005) |
| T09 | Unplug 2nd monitor → windows reachable; personal filters independent | **partial** | `desktop/test/desktop.test.js` (fitToDisplays), main.js `display-removed`; filters per window (sessionStorage). Not verified on physical multi-monitor macOS/Windows |
| T10 | Lighting-only PDF/XLSX; version, colour, pages; no hidden categories | **implemented** (rights → gate 2) | `test_t10_lighting_only_export`; UI preselects visible categories only |
| T11 | Duplicate without Marks; templates, venues; cross-OS package | **implemented** (cross-OS by format, not on real macOS↔Windows) | `test_t11_duplicate_and_package`, `test_cross_host.py` (two independent SQLite hosts, encrypted package, hashes) |
| T17 | Import preview with duplicates, commit, undo; no half import | **implemented** | `test_t17_import_preview_commit_undo`, `test_t17_failed_import_leaves_nothing` (needs `SSM_TEST_HOOKS=1`) |
| T19 | Annotation correct under zoom/rotation; export per layer; version transfer review | **partial** | `test_t19_annotations_layers` (normalised coords, JSON/SVG per layer); review on version transfer = gate 2 (F05); inline annotations drift on font-size reflow (R-04) |
| T21 (basis) | ZIP traversal, invalid IPC, encryption | **partial** | `test_t21_package_safety`, desktop IPC tests, smoke `ipcRejected/nodeIsolated/blocked=[]`; revoked tokens/key recovery = gate 2/6 |
| T22 (basis) | Install on both OS, migration/backup | **partial** | Linux packaged app smoke passed; Windows/macOS via CI workflow (not run here); schema_migrations + backups |
| T23 (basis) | NL/EN/FR/DE, stable codes | **partial** | NL/EN complete, FR/DE keys prepared (fallback EN), ERR_0x10xx stable |
| Offline cross-platform smoke | — | **implemented on Linux**, CI for win/mac | `docs/evidence/smoke.json`, `smoke-packaged-linux.json`, screenshots |

## Gate-3 acceptance cases (2026-12-12)
| Test | Requirement | Status | Evidence |
|------|-------------|--------|----------|
| T12 | Moving a timeline Mark leaves the text anchor and external cue unchanged; planned and measured duration are kept apart | **implemented** | `test_production.py::test_t12_*` (move between sections: anchor, display, revision and `external_ref` unchanged; stale timing 409; measured ≠ planned; runs, average, cumulative start, nesting cycle ERR_0x1030); UI drag retime verified against the workspace (iteration_5); `g3-timeline*.jpg` |
| T13 | Private note not visible to an unauthorised user; checklist per session; deadlines and audit correct | **implemented** | `test_t13_private_note_invisible_to_others` (owner, other device, export and events all exclude it; 404 on reply/patch), `test_t13_tasks_deadlines_approval_threads_audit` (overdue, approval gate ERR_0x1032, thread with mentions, audit actions, archive), `test_t13_checklist_per_session` (one run per session, snapshot items, completion lock), restore-point test; UI iteration_5 |
| T18 | Cycle A→B→A refused; parallel group keeps individual confirmation; override is never a machine-safety function | **implemented** | `test_t18_cycle_rejected` (direct, 3-step, self, group nesting, sequential-group cycle flagged in graph), `test_t18_parallel_group_individual_confirmation` (ERR_0x1033, per-member, per-session, empty group not confirmed, rights), `test_t18_override_never_safety` (ERR_0x1031 for safety kind and MOT Marks), `test_t18_variants_disable_without_removing`; UI iteration_5 |

## Gate-2 acceptance cases (2026-12-12)
| Test | Requirement | Status | Evidence |
|------|-------------|--------|----------|
| T03 | Two clients edit the same Mark offline; reconnect shows the conflict, no silent overwrite | **implemented** | `test_collab.py::test_t03_*` (conflict with host+local version, idempotent replay, deleted-elsewhere, revision required, events after seq, WebSocket live event); UI: iteration_3/4 (mobile conflict sheet, keep host / use mine, also on migrated seed Marks); `docs/evidence/g2-mobile-conflict.jpg` |
| T04 | Video editor deletes a light Mark via API → 403, no data mutation or blob leak | **implemented** | `test_t04_*` (403 ERR_0x1022 + audit `denied`, Marks unchanged, attachment of an unreadable category 403, deny override hides category, owner-only routes 403, export right, other production invisible); UI read-only sheet (iteration_3) |
| T05 | New version moves/removes text; unique matches migrate; doubt and missing text in the review list; rollback keeps history | **implemented** | `test_t05_version_transfer_review_and_rollback` (moved → migrated, removed → orphan, changed → fuzzy review, show lock 423, release, review queue, rollback restores anchors + history), `test_t05_review_decision_requires_approve`, `test_t05_fuzzy_candidate_snaps_to_word_boundaries`; UI full flow iteration_3/4 |
| T15 | Tablet on a LAN without internet; cache after an outage, stale banner and reconnect; no missed GO replayed | **partial** | Browser PWA: SW shell + IndexedDB cache, offline reload, STALE banner, outbox, reconnect flush (iteration_3/4, `g2-mobile-*.jpg`). LAN: `test_lan_tls.py` (TLS host on the interface IP, pairing + WSS live events, PWA served by the host) and a packaged LAN-mode smoke (`g2-smoke-packaged-linux-lan.json`). GO: no live actions exist; the outbox refuses `session.go` (ERR_0x1024). **Not yet run on a physical iPad/Android tablet on an isolated venue network** |
| T21 | Revoked token, ZIP traversal, invalid IPC, export ban, encryption and key recovery | **partial** | revoked token → 401 ERR_0x1020 + WS closed + PWA wipe (`test_t21_pairing_single_use_and_revocation`, iteration_4); single-use/expiring pairing; Argon2id login; ZIP traversal + encrypted packages + IPC (gate 1). Export ban via `export` right (`test_t04_override…`). **Open:** at-rest DB encryption + key-recovery procedure (planned gate 6, SQLCipher candidate), 2FA for online admin, export watermarks |

## Requirements
| Req | Item | Status |
|-----|------|--------|
| F01 | Import PDF/DOCX/TXT/images, SHA-256, original + inline view, selection/click Marks, multi-Mark per spot, 4 display modes, search/jump, copy/move/delete, undo/redo, autosave | implemented |
| F01 | OCR | **blocked** (B-02) |
| F02 | Categories, colour, prefix, display, visibility, starter set, auto/manual/insert numbering, padding, renumber preview + conflicts, locks, duplicates, external ref | implemented |
| F06 | Fixed fields + 10 dynamic field types, order/default/required/visible, templates | implemented; `status`/`assignee` fixed fields → planned (gate 3 tasks) |
| F09 | Resizable panels, toggle, dock swap, script windows with own filters, fullscreen, zoom, font, themes, shortcuts, presets import/export | implemented; free docking of individual panels into separate OS windows → partial |
| F10 | All formats, filters, layout options, preview, batch, presets, no secrets; per-layer annotation SVG/JSON | implemented; show/revision reports → planned (gate 4/2) |
| F11 | Library, duplicate, archive, templates (production/category), venues/periods/variants, restore points, packages | implemented; central user/device libraries → planned (gate 2) |
| F16 (basis) | Autosave, restore points, local backups with integrity check & restore | implemented (basic); external/cloud backup → planned |
| F17 | CSV/TSV/XLSX/JSON/XML/clipboard/project, mapping, presets, detection, conflicts, selective update, preview, transactional undo, history | implemented; adapters grandMA/QLab/Resolume **NOT VALIDATED**; PDF/DOCX/API import, periodic sync → planned |
| F19 | Tools, styles, groups, layers, lock/hide, Mark link, symbols, stylus, undo/redo, export per layer | implemented; polygons & SVG/PNG custom symbols → planned |
| F03 | Standalone + LAN host without internet, live changes (events + WS), offline outbox, conflict check, audit with actor/device/operation, reconnect, no GO replay | implemented (LAN); online host → planned (same contracts, gate 6) |
| F04 | Reusable roles per production, per-category actions (read/create/update/delete/approve/number/categories/scripts/export/admin), personal allow/deny overrides, server enforcement, deny by default | implemented; central role library across productions → planned |
| F05 | All source versions with author/date/description, one active + drafts, side-by-side diff, text matching + Mark transfer, review, orphan list, discipline report, release, rollback, show lock | implemented; annotation geometry transfer (flagged for review only) → planned |
| F15 | Browser/PWA client (/m), LAN/online, QR pairing, script/cue modes, edit per rights, device profile + status + battery, visual/audio/vibrate tests, cache + reconnect, browser limits shown | implemented; checklist mode → gate 3 (F13); showcalling on mobile → gate 4 |
| F21 | Accountless standalone, local accounts (Argon2id), QR pairing with single-use expiring codes, guest devices, revocation, LAN TLS with local CA, LAN-only binding, audit incl. denials, export right, encrypted packages, OS keychain IPC | partial: at-rest DB encryption + key recovery, 2FA, screen lock, watermarks, GDPR retention → planned |
| F22 | Modules + deps, unsigned build pipeline, migrations, backups | partial (signing/notarisation needs PWL certificates) |
| F23 | NL/EN, FR/DE prepared, stable codes, PWL branding | partial |
| F12 | Acts/scenes/numbers/parts tree, running order with reorder, category tracks, drag retime, relative/absolute time, start/end, timecode field, planned/measured/average, show comparison (runs), export | implemented; timecode chase/sync from external clocks → gate 4 |
| F13 | Notes on text/Mark/scene/project, threads, mentions, private/shared, attachments (ids), assignment, deadlines, priority, custom statuses, approval, pre/post-show recurring checklists per session, dashboard/inbox, audit, archive, export | implemented; OS/push notifications → gate 5 (dashboard + inbox are the notification surface) |
| F18 | Nested groups across categories, master/sub, parallel/sequential, delay, dependencies, variants, optional/disable, duplicate, templates (plan), graph, confirmations, cycle detection, communication-only overrides | implemented; bulk edit of group members across groups → planned |
| F07, F08, F14, F20 | — | planned (gates 4–6) |
