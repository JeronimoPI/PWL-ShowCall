# ADR-0001 — Stack for gate 1 (deviation from spec 02)

Status: **Proposed — needs PWL approval at gate 1 review**

## Context
Spec 02 describes a TypeScript monorepo: Electron desktop, React UI, PDF.js, local SQLite and a shared host API. This workspace provides React + FastAPI (Python) + MongoDB and an in-browser preview.

## Decision
- UI: React (as spec). PDF.js via `react-pdf`, worker bundled locally (`/pdf.worker.min.mjs`), fonts bundled via `@fontsource` — no CDN at runtime.
- Host API: FastAPI (Python). All routes under `/api`, stable error codes `ERR_0x10xx`, language-independent.
- Storage in the preview: MongoDB (`MONGO_URL`, `DB_NAME`) + content-addressed file store (`DATA_DIR/files/<sha256>`).
- Desktop: Electron shell in `desktop/` loads the built UI and starts the host process.

## Consequences / open items
- **Deviation**: host API is Python, not TypeScript; store is MongoDB, not SQLite. The data layer is isolated in `core.py`/`server.py` collection calls so an SQLite repository can replace it. Until that is done the desktop installer needs a local MongoDB — tracked as **BLOCKER B-01** in the risk register. Alternatives: (a) port the store to SQLite in Python (recommended, ~1 sprint), (b) port the host API to TypeScript per spec 02, (c) ship an embedded MongoDB binary (licence SSPL review required).
- Nothing changes without PWL approval.
