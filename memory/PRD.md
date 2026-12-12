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
- B-01: desktop installer needs local store (SQLite port) — preview uses MongoDB.
- B-02: OCR engine not bundled.
- Installers not executed/signed; panel pop-out & monitor recovery only in desktop shell; inline annotations drift on font-size reflow.

## Backlog
- P0: SQLite store for desktop (B-01), bundle Tesseract OCR (B-02), run installer pipeline.
- P1: anchor inline annotations to blocks; PDF text-layer selection → text anchors; script/device templates; keychain wiring in UI.
- P2: gates 2–6 (LAN collaboration, roles, script versions, mobile client, timeline/tasks, showcalling, AI review, failover).
