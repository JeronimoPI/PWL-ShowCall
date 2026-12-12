# Risk register (gate 1 — Core)

| ID | Risk / blocker | Impact | Mitigation | Status |
|----|----------------|--------|-----------|--------|
| B-01 | Desktop needed a local store instead of MongoDB | Installer unusable | SQLite WAL store (ADR-0006), PyInstaller host, packaged Linux smoke passed | **Resolved** (win/mac to be confirmed by CI run) |
| B-02 | OCR engine (Tesseract, Apache-2.0) not bundled | Scans without text layer only accept point Marks | Bundle tesseract + nld/eng data per OS; UI already reports ERR_0x100B | Open |
| B-03 | Windows/macOS builds not executed in this workspace | No verified EXE/MSI/DMG yet | Run `.github/workflows/desktop-build.yml` (includes real Electron smoke per OS) | Open — needs the GitHub repository |
| B-04 | Signing & notarisation | SmartScreen/Gatekeeper warnings | PWL supplies Windows code-signing cert + Apple Developer ID | Open (owner: PWL) |
| R-01 | PDF text order on complex layouts | Wrong inline reading order | Original view with point Marks; pdf.js text-item anchors in gate 2 | Monitoring |
| R-02 | DOCX fidelity | Inline differs from Word | Documented (spec 02) | Accepted |
| R-03 | Console adapters from public docs only | Wrong mapping | Labelled NOT VALIDATED; preview + undo; validate with real PWL exports | Open |
| R-04 | Inline annotations anchored to the column; font-size change reflows text | Drawings drift | Original-view per-page coordinates stable; anchor to blocks in gate 2 | Open |
| R-05 | Document-style SQLite tables instead of spec 03 relational schema | Large projects slower to query | Indexed pre-filter by production; normalise with versioning (gate 2); load test reference set (300 p / 5 000 Marks) | Open |
| R-06 | Host in Python, spec 02 says Node/TS | Divergent toolchain | ADR-0001; API contract covered by tests, portable | Needs PWL decision |
| R-07 | Linux without keyring → keychain IPC unavailable | Keys not storable | ERR_0x1012; macOS/Windows use Keychain/DPAPI | Accepted |
| R-08 | Live use before acceptance | Safety | ADR-0005; no outputs in phase 1 | Controlled |
