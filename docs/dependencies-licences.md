# Dependency & licence review

| Package | Use | Licence | OK for commercial closed source |
|---------|-----|---------|------|
| FastAPI, Starlette, Pydantic | host API | MIT | yes |
| motor / pymongo | preview store | Apache-2.0 | yes |
| pypdf | PDF text | BSD-3 | yes |
| python-docx | DOCX read/write | MIT | yes |
| openpyxl | XLSX | MIT | yes |
| reportlab (open-source edition) | PDF export | BSD | yes |
| cryptography | package encryption | Apache-2.0 / BSD | yes |
| React, react-dom | UI | MIT | yes |
| react-pdf / pdfjs-dist | PDF view | MIT / Apache-2.0 | yes |
| Radix UI, shadcn/ui, lucide-react, sonner | UI components/icons | MIT / ISC | yes |
| react-resizable-panels | dockable panels | MIT | yes |
| @fontsource IBM Plex Sans, JetBrains Mono, Source Serif 4 | bundled fonts | OFL-1.1 | yes |
| Electron, electron-builder | desktop shell | MIT | yes |
| Tesseract (planned, optional) | OCR | Apache-2.0 | yes |
| MongoDB server (browser preview only) | preview store | SSPL | not bundled — desktop uses SQLite |
| SQLite (Python stdlib) | desktop store | public domain | yes |
| PyInstaller (build tool) | host binary | GPL-2.0 with bootloader exception | yes (bundled apps may be closed source) |
| argon2-cffi 25.1 (gate 2) | Argon2id password hashes | MIT | yes |
| cryptography 51 (gate 2) | local CA + LAN server certificates, package encryption | Apache-2.0 / BSD-3 | yes |
| qrcode.react 4 (gate 2) | pairing QR in Team → Devices | ISC | yes |
| websockets 17 (tests only) | WebSocket/WSS acceptance tests | BSD-3 | yes (not shipped) |

PWL logo and wordmark: © Painting with Light, taken from pwl.be; replace with official brand files when supplied.
