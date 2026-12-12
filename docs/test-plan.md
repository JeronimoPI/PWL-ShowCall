# Test plan (gate 1)

| Level | Tooling | Scope | Command |
|-------|---------|-------|---------|
| Lint | ruff (`--select F`), eslint (CRA) | backend / frontend | `ruff check --select F backend` · `yarn build` |
| Unit | pytest | numbering, sort keys, import parsing (CSV/JSON/XML), category detection, text extraction, encrypted packages | `cd backend && python -m pytest tests -q` |
| Integration | API tests (testing agent, curl) | productions CRUD/duplicate/archive, script upload + fingerprint, Marks CRUD + duplicates + locks, renumber preview/apply, import preview/commit/undo, exports, package roundtrip, restore points, modules | see `/app/test_reports` |
| End-to-end | Playwright (testing agent) | library → sample production → place Mark by selection & click → inspector edit → undo/redo → annotation draw → import wizard → export → settings language/theme | see `/app/test_reports` |
| Manual | PWL review | real scripts, real console exports (adapters), multi-monitor in desktop shell | gate 1 demo |

Acceptance: all unit tests green, no blocking E2E failures, traceability matrix reviewed by PWL.
