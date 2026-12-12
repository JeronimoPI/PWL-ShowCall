# PWL Show Script Manager: Phase 1 Plan

An offline-first desktop app for macOS and Windows, made by Painting with Light (PWL). Technical teams use it to import show scripts, place cue Marks on them and prepare productions.
The original script files are never changed. Every Mark, annotation and inline layout is stored separately and linked back to its exact position in the source.

## Who it's for
- PWL lighting, video, audio, SFX, motion, deco and stage-management designers and programmers who prepare cues on a script.
- Stage managers and production leads who keep the master script and its cue numbering.
- In later phases: operators and crew who follow the show live on desktop, tablet or phone, on the local network or online.

## Core features and experience (Phase 1)
Phase 1 covers roadmap phase 1: F01, F02, F06, F09, F10, F11, F17 and F19, plus the basics of F21, F22 and F23.

- **Productions library (F11):** create, duplicate (structure only or full), archive and reopen productions. Each production can hold several scripts and stores metadata such as venues, run periods and tour variants. It also includes templates for productions, scripts, categories and devices, plus manual and automatic restore points. Project packages open on both macOS and Windows.
- **Script import and viewing (F01):** import PDF, DOCX, TXT and images or scans. OCR is optional and runs offline. Each source file gets a fingerprint, so it can be proven unchanged after import. PDFs show in their original layout, and every format also has an inline view with room for Marks.
- **Marks (F01/F06):** place a Mark by selecting text or clicking a spot. Several Marks can share one spot. Marks can show inline, in the margin, as a highlight, or as a mix. You can copy, move and delete Marks, search text and Marks, and jump from a list straight to the script position. Undo/redo covers all of this, and work saves automatically.
- **Mark editor (F06):** every Mark has fixed fields. Each category can add its own fields: text, number, unit, timecode, choice list, checkbox, attachment, link, user and Mark reference. You can set field order, defaults, required fields and visibility. Templates are included for Light, Video, Audio, Motion, Deco, Curtain, SFX and Followspot.
- **Categories and numbering (F02):** unlimited categories, each with a colour, prefix, default display and visibility. A starter set is included: Deco, Video, LX, SFX, Curtain, Motion, Audio, Followspot and Stage management. Numbering can be automatic or manual, with point numbers such as LX 012.1 and a set start number and padding. A renumber preview runs before any change is made. Numbers can be locked, duplicates are blocked, and an external cue reference stays fixed when internal numbers change.
- **Annotations (F19):** pen, highlight, underline, arrows, lines, shapes and text boxes. You can import plans or images and draw on them. Styling covers colour, transparency, thickness, scale, rotation and grouping. Layers can be personal or shared per category, and can be hidden or locked. Annotations can be linked to Marks, use symbols and accept stylus input. Undo/redo covers annotations too.
- **Workspace (F09):** dockable, resizable panels that can pop out to other monitors. Several script windows can be open at once, each with its own filters. Also included: fullscreen, zoom, font size, dark and light mode and configurable shortcuts. Layout presets can be personal or tied to a role, and can be imported and exported. Window layouts recover when a monitor is unplugged or reconnected.
- **Export (F10):** full-script PDF, discipline PDF, cue list, XLSX, DOCX, CSV, JSON, project package and ZIP with attachments. Exports can be filtered by category, scene, page, Mark or field. Layout options cover logo, header and footer, version and date, page numbers, table of contents, legend, black-and-white, A4/A3/custom size and orientation. You also get a preview, batch export and saved presets. Exports never contain secrets.
- **Data import (F17):** XLSX, CSV, JSON, XML, clipboard and other SSM projects. Column mapping, saved presets, category detection, duplicate and conflict checks, selective update, preview, one-step undo of a whole import and an import history are all included. The grandMA2/3, QLab and Resolume adapters are built from public format documentation and are marked **"not validated"** until they are tested on real export files.
- **Basics of F21/F22/F23:** standalone use with no account and no internet. Optional project password with encryption at rest, and keys kept in the OS keychain. Basic audit trail. Modules can be switched on or off per production, with dependency checks. The interface is in Dutch by default, with English complete; French and German are prepared through translation keys. Error codes stay the same in every language (for example `ERR_0x1001`). PWL logo and branding appear in the app and on exports.

## User flow
1. Open the app. No sign-in is needed, and the start screen lists recent productions.
2. Create a production, or open the included fictional sample production ("De Lichtjesparade", in Dutch).
3. Import a script, check its fingerprint, then choose the original PDF view or the inline view.
4. Select text or click a spot, pick a category such as LX, fill in the Mark fields, and the number is assigned automatically.
5. Add annotations on a personal or shared layer, and link them to Marks where needed.
6. Import an existing cue list from Excel or CSV: map the columns, preview, commit, and undo if needed.
7. Arrange panels across monitors and save the layout as a preset.
8. Export a lighting-only PDF and an XLSX cue list, or a full project package to open on another computer.

## UI/UX feel
- Based on the PWL brand (pwl.be): a dark, cinematic look with near-black backgrounds, white type and strong contrast, using the PWL icon and wordmark.
- Laid out as a pro tool: category tree on the left, script in the centre, inspector on the right, and an optional show bar at the bottom.
- Category colours are always shown with a label and an icon, never by colour alone. The app can be fully used from the keyboard. A light mode is available for daylight rehearsal rooms.

## Implementation phases
Your six roadmap gates are kept. Each gate ends with a demo, test results, a migration check, a traceability update and your explicit approval before the next gate starts.

**Phase 1 (MVP, built now): roadmap phase 1**
- Everything listed under "Core features and experience" above.
- **Before any code:** repository layout, dependency and licence review, architecture decision records (ADRs), risk register, schema migration plan and test plan.
- **Spikes:** PDF inline layout, DOCX conversion fidelity, LAN TLS for the later mobile client, external API access, and an early failover design.
- **Deliverables:** working desktop code, lint/typecheck/unit/integration/end-to-end test results, the fictional sample production, a README, migration and rollback steps, exact commands to reproduce, and a traceability matrix for F01–F23. Each requirement in the matrix is marked implemented, partial, blocked or planned.
- **Installers:** a build pipeline in your GitHub repo makes Windows (EXE, MSI, portable) and macOS (DMG, Intel and Apple Silicon) installers. They stay unsigned until you supply certificates and an Apple developer account.

**Phase 2: roadmap gates 2 and 3**
- Gate 2: collaboration on a local network without internet, roles and rights enforced by the host, offline queue with conflict review, script versions with Mark transfer and a review list, a mobile/tablet web client with cache and reconnect, and full security (2FA, guest QR, device revocation).
- Gate 3: timeline, tasks and checklists, groups with dependencies and variants, and reports.

**Phase 3: roadmap gates 4, 5 and 6**
- Gate 4: showcalling with STANDBY, GO, acknowledge and complete. External communication starts with OSC, MIDI, UDP, TCP and HTTP, plus clearly labelled simulation adapters. Other protocols come only after hardware testing.
- Gate 5: optional AI review using your own keys or local Ollama, with human approval of every suggestion. Also chat and intercom, and the full language and branding work.
- Gate 6: quorum and fencing failover, recovery testing, load testing, SDK and plugins, and signed releases.

**Live safety rules (apply to every phase):**
- STANDBY and GO are communication by default.
- There is no direct motion or SFX control.
- GO is never replayed after a reconnect or failover, and nothing is retried unsafely.
- When delivery is uncertain, the cue shows as "unknown" and a person must check it.
- AI never executes cues.
- Outputs are disarmed whenever it is unclear who is in control.
- External interlocks are never bypassed.
- No certification is claimed.
- Paper scripts and professional intercom remain the fallback, and operational acceptance is required before any live use.

## Assumptions
- The architecture follows spec 02: a TypeScript monorepo with an Electron desktop app, a React interface, PDF.js, local SQLite and a shared host API. This differs from this workspace's standard stack, so it is recorded in an ADR first. The in-browser preview here shows the same interface running against the local host, for review only.
- The app's working name is "PWL Show Script Manager". The PWL logo and wordmark come from pwl.be and can be replaced by official brand files if you send them.
- The app opens in Dutch, and English is complete. French and German start with translation keys only and are finished in gate 5.
- Phase 1 is delivered as one package with one review.
- OCR and DOCX conversion use offline, open-source tools with permissive licences. The DOCX inline view keeps the content and basic formatting, but an exact layout match is not guaranteed, as spec 02 already notes.
- Encryption uses established, audited libraries; no custom cryptography.
- F01–F23 requirements outside Phase 1 appear in the traceability matrix as "planned" and are not dropped.
- All sample content is fictional and clearly labelled. No mock data stands in for a working feature.
- Spikes on LAN, external APIs and failover are research and prototypes only in Phase 1. The production features for these come in their own gates.
- If a requirement turns out to be technically impossible or unsafe, it is reported as a blocker with alternatives, and nothing changes until you approve.
