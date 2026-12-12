# Risk register (gate 1)

| ID | Risk / blocker | Impact | Likelihood | Mitigation | Owner | Status |
|----|----------------|--------|-----------|------------|-------|--------|
| B-01 | Desktop host still uses MongoDB instead of local SQLite (ADR-0001) | Installer needs local DB service | High | Port repository layer to SQLite (SQLCipher for at-rest encryption) | Dev | **Open – blocker for installer acceptance** |
| B-02 | OCR engine (Tesseract, Apache-2.0) not bundled | Scans import without text layer; point Marks still work | Medium | Bundle tesseract + nld/eng traineddata in desktop build; UI already detects availability (ERR_0x100B) | Dev | Open |
| R-01 | PDF text extraction order differs from visual order on complex layouts | Inline view reading order wrong | Medium | Original PDF view with point Marks; spike S-01 | Dev | Monitoring |
| R-02 | DOCX fidelity (tables, columns, tracked changes) | Inline view differs from Word | Medium | Documented limitation (spec 02); tables exported as rows | Dev | Accepted |
| R-03 | Console adapters built from public docs only | Wrong mapping on real files | High | Labelled "not validated"; preview + one-step undo; validate with real exports from PWL | PWL + Dev | Open |
| R-04 | Inline annotations are anchored to the text column; changing font size reflows text under drawings | Drawings drift relative to text | Medium | Original view per-page coordinates are stable; gate 2: anchor annotations to blocks | Dev | Open |
| R-05 | Unsigned installers trigger SmartScreen / Gatekeeper | Install friction | High | Supply certificates & Apple Developer account | PWL | Open |
| R-06 | Live use before operational acceptance | Safety | Low | ADR-0005; no outputs in phase 1 | PWL | Controlled |
