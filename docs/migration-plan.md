# Schema migration & rollback plan

- Desktop store: SQLite `project.db` (WAL). `schema_migrations(version, applied_at)`; migration v1 = collection tables + production index; **v2 (gate 2)** = users, roles, memberships, devices, pairings, events, operations, script_versions (additive, `CREATE IF NOT EXISTS`, verified on a gate-1 database by `test_store_sqlite.py`).
- **SQLite v3 (gate 3)**: sections, timings, runs, tasks, checklists, checklist_runs, groups, dependencies, variants (additive). Snapshots/restore points/packages now include these collections; restore points created before gate 3 leave planning data untouched; private notes are never included. Seed adds a demo running order/checklist/group to the sample production once.
- Gate-2 data migrations (idempotent, at host start / first access): Marks without `revision` get 1; scripts without versions get their current content as **version 1 (active)** on first versions call; default roles are created per production on first roles call. Gate-1 packages import unchanged (package schema stays 1; identity/devices are never exported — no secrets in packages). Migrations run in one transaction at host start; a DB newer than the app stops the host with ERR_0x100F (no downgrade writes).
- Preview store (MongoDB) and desktop store expose the same API and pass the same test suite; moving between them is done with project packages, not by copying database files.
- Previous accepted data is preserved: existing preview records gain `revision` lazily (missing = 1); text anchors gain `prefix/suffix` only on create/move. No destructive migration was needed.
- Backups: `POST /api/productions/{id}/backups` writes a full package atomically into `DATA_DIR/backups/<production>/`, recorded with SHA-256; verify re-hashes and opens the package; restore always creates a new production.

- `schema_version` (currently **1**) is written into every project package (`project.json`).
- Collections: productions, categories, scripts, marks, annotations, imports, restore_points, templates, audit.
- Additive changes only within a major version; readers ignore unknown fields (`extra="ignore"` style).
- Migration step N→N+1 is a pure function on the package JSON, run on package import and on startup for the local store, after an automatic restore point.
- Rollback: restore points (automatic before import / renumber / script removal / restore; max 20 automatic per production; manual unlimited). Restoring first saves the current state as a new restore point, so a restore can itself be undone.
- Package compatibility: `.ssm` (zip) and `.ssmx` (encrypted) are byte-identical across macOS and Windows (paths inside the zip are POSIX, files addressed by SHA-256).

## Release
Unsigned builds are produced by `.github/workflows/desktop-build.yml`. To sign: add `CSC_LINK`/`CSC_KEY_PASSWORD` (Windows), `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`, `MAC_CSC_LINK` (macOS) as repository secrets.
