# PWL Show Script Manager — Phase 1 (roadmap gate 1)

Offline-first tool by Painting with Light (PWL) to import show scripts, place cue **Marks**, annotate, number, import cue lists and export production documents. Original script files are never modified: every Mark and annotation is stored separately and anchored to a position in the source (block id + character offsets, or page + normalised x/y).

> Status: **Gate 1 review build**. See `docs/traceability.md` for the status of every requirement F01–F23 (implemented / partial / blocked / planned).

## Repository layout
```
backend/            Host API (FastAPI) — productions, scripts, marks, categories, annotations, import, export
  core.py           DB, error codes (ERR_0x10xx), numbering, restore points
  extract.py        PDF/DOCX/TXT text extraction, OCR detection
  importers.py      CSV/TSV/XLSX/JSON/XML parsing, mapping, adapters (grandMA/QLab/Resolume = NOT VALIDATED)
  exporters.py      PDF, XLSX, DOCX, CSV, JSON, .ssm/.ssmx packages (Fernet + PBKDF2)
  seed.py           Fictional sample production "De Lichtjesparade"
  tests/            Unit tests (pytest)
frontend/           React UI, PDF.js (react-pdf), bundled fonts (offline)
desktop/            Electron shell scaffold (windows, monitor recovery, host process)
.github/workflows/  Unsigned installer pipeline (Windows EXE/MSI/portable, macOS DMG x64/arm64)
docs/               ADRs, risk register, migration plan, test plan, spikes, licences, traceability matrix
```

## Reproduce
```bash
cd backend && pip install -r requirements.txt     # env: MONGO_URL, DB_NAME, DATA_DIR, CORS_ORIGINS
uvicorn server:app --host 0.0.0.0 --port 8001
cd frontend && yarn install && yarn start          # env: REACT_APP_BACKEND_URL
cd backend && python -m pytest tests -q && ruff check --select F .
cd desktop && yarn install && yarn dist:win | yarn dist:mac   # unsigned installers
```

## Migration & rollback
`schema_version` is stored in every project package. Automatic restore points before imports, renumbering, script removal and restores. See `docs/migration-plan.md`.

## Live safety
Phase 1 has **no cue outputs**. The show bar is navigation only and shows "Outputs disarmed". Rules: `docs/adr/0002-0005.md` (ADR-0005).
