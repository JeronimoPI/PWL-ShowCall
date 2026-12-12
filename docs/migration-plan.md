# Schema migration & rollback plan

- `schema_version` (currently **1**) is written into every project package (`project.json`).
- Collections: productions, categories, scripts, marks, annotations, imports, restore_points, templates, audit.
- Additive changes only within a major version; readers ignore unknown fields (`extra="ignore"` style).
- Migration step N→N+1 is a pure function on the package JSON, run on package import and on startup for the local store, after an automatic restore point.
- Rollback: restore points (automatic before import / renumber / script removal / restore; max 20 automatic per production; manual unlimited). Restoring first saves the current state as a new restore point, so a restore can itself be undone.
- Package compatibility: `.ssm` (zip) and `.ssmx` (encrypted) are byte-identical across macOS and Windows (paths inside the zip are POSIX, files addressed by SHA-256).

## Release
Unsigned builds are produced by `.github/workflows/desktop-build.yml`. To sign: add `CSC_LINK`/`CSC_KEY_PASSWORD` (Windows), `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`, `MAC_CSC_LINK` (macOS) as repository secrets.
