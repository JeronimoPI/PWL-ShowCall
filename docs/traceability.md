# Traceability matrix — gate 1 "Core" (F01–F23, acceptance T01–T23)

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
| F21 | Accountless standalone, encrypted packages, OS keychain IPC, audit, offline guard | partial (at-rest DB encryption → planned, SQLCipher candidate) |
| F22 | Modules + deps, unsigned build pipeline, migrations, backups | partial (signing/notarisation needs PWL certificates) |
| F23 | NL/EN, FR/DE prepared, stable codes, PWL branding | partial |
| F03–F05, F07, F08, F12–F15, F18, F20 | — | planned (gates 2–6) |
