# ADR-0001 — Stack for gate 1 (deviation from spec 02)

Status: **Accepted for gate 1, deviation pending PWL approval** (updated after the gate-1 "Core" iteration)

## Context
Spec 02 proposes a TypeScript monorepo (Electron desktop, React UI, Node host, SQLite WAL). This workspace provides React + FastAPI (Python) + MongoDB.

## Decision
- UI: React (as spec), PDF.js via `react-pdf` with a locally bundled worker, fonts bundled via `@fontsource`.
- Host: FastAPI (Python), shared by preview and desktop. Desktop starts it as an embedded loopback host (`127.0.0.1:8765`).
- Storage: **SQLite WAL on the local host disk for the desktop** (`STORE=sqlite`, ADR-0006). MongoDB only for the browser preview (`STORE=mongo`). Both run the same API and the same regression suite.
- Desktop: Electron with contextIsolation + sandbox, no Node in the renderer, strict IPC allowlist (ADR-0007).

## Consequences
- Remaining deviation: host language is Python, not TypeScript/Node. The host is bundled with PyInstaller (one binary per OS). Alternative (b) porting the host to Node/TypeScript remains possible because the API contract is HTTP + JSON and covered by tests.
- REST paths are `/api/...` rather than `/v1/...`; command/event endpoints (`/commands`, `/events`, WebSocket) belong to gate 2 (collaboration).
