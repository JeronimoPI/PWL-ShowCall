# Traceability matrix F01–F23 (gate 1)

Legend: **implemented** · **partial** · **blocked** · **planned**. Evidence = code location / test.

| Req | Item | Status | Evidence / note |
|-----|------|--------|-----------------|
| F01 | Import PDF, DOCX, TXT, images/scans | implemented | `POST /api/productions/{id}/scripts`, `extract.py` |
| F01 | SHA-256 fingerprint + verify unchanged | implemented | `GET /api/scripts/{id}/verify`, shield icon in script list |
| F01 | Original PDF layout view (PDF.js) + inline view | implemented | `OriginalView.jsx`, `InlineView.jsx`; images in original view |
| F01 | Optional offline OCR | **blocked** | Tesseract not bundled (B-02); UI toggle + ERR_0x100B when unavailable |
| F01/F06 | Place Mark by text selection or click; several Marks per spot | implemented | `InlineView.jsx` (selection / caret), `OriginalView.jsx` (point) |
| F01/F06 | Inline / margin / highlight / mixed display | implemented | per category default, per Mark override, global override |
| F01/F06 | Copy, move, delete, search, jump-to | implemented | Inspector buttons, left-panel search (text + Marks) |
| F01/F06 | Undo/redo (Marks + annotations), autosave | implemented | `lib/history.js`; every edit saved immediately |
| F06 | Fixed fields + per-category custom fields (text, number, unit, timecode, choice, checkbox, attachment, link, user, Mark ref) | implemented | `CategoriesDialog.jsx` fields editor, `Inspector.jsx` |
| F06 | Field order, defaults, required, visibility | implemented | defaults applied on create, required → ERR_0x1005 |
| F06 | Templates Light, Video, Audio, Motion, Deco, Curtain, SFX, Followspot | implemented | `templates.py` (+ Stage management) |
| F02 | Unlimited categories, colour, prefix, display, visibility | implemented | |
| F02 | Starter set (9) | implemented | Deco, Video, LX, SFX, Curtain, Motion, Audio, Followspot, SM |
| F02 | Auto/manual numbering, point numbers, start, step, padding | implemented | `core.py` `next_number`, `fmt_number` |
| F02 | Renumber preview before change, locked numbers, no duplicates, fixed external ref | implemented | `/renumber/preview` + `/apply`, ERR_0x1002, ERR_0x1003 |
| F19 | Pen, highlight, underline, arrow, line, shapes, text boxes, symbols | implemented | `AnnotationLayer.jsx` |
| F19 | Import plans/images and draw on them | implemented | upload image as plan → original view |
| F19 | Colour, transparency, thickness, scale, rotation, grouping | implemented | Annotation inspector |
| F19 | Personal / shared-per-category layers, hide, lock | implemented | Layers popover (hide/lock state per window) |
| F19 | Link annotation to Mark, stylus input | implemented | pressure-aware pen; linked-Mark selector |
| F09 | Resizable panels, toggle panels, fullscreen, zoom, font size, dark/light, shortcuts | implemented | `Workspace.jsx`, `SettingsDialog.jsx` |
| F09 | Multiple script windows with own filters | implemented | pop-out button; filters stored per window (sessionStorage) |
| F09 | Panels popped out to other monitors | partial | script windows pop out; individual panels pop-out only in desktop shell (gate 2) |
| F09 | Layout presets personal/role, import/export | implemented | Settings → Layouts |
| F09 | Window recovery on monitor unplug/reconnect | partial | `desktop/main.js` `fitToDisplays`; not testable in browser preview |
| F10 | Full-script PDF, discipline PDF, cue list, XLSX, DOCX, CSV, JSON, package, ZIP+attachments | implemented | `GET /api/productions/{id}/export` |
| F10 | Filters (category, script, page, Mark, field) | implemented | API params `categories`, `script_id`, `pages`, `mark_ids`, `fields`; UI exposes category/script/page |
| F10 | Logo, header/footer, version/date, page numbers, TOC, legend, B/W, A4/A3/custom, orientation | implemented | `exporters.to_pdf` |
| F10 | Preview, batch export, saved presets, no secrets | implemented | Export dialog |
| F11 | Create, duplicate (structure/full), archive, reopen, delete | implemented | Library |
| F11 | Several scripts per production, venues, run periods, tour variants | implemented | Production dialog |
| F11 | Templates (production, category), field templates | implemented | `/api/templates`; script & device templates **planned** |
| F11 | Manual + automatic restore points | implemented | Production dialog → Restore points |
| F11 | Packages open on macOS & Windows | implemented | `.ssm` / encrypted `.ssmx`, POSIX zip paths |
| F17 | XLSX, CSV/TSV, JSON, XML, clipboard | implemented | `importers.py` |
| F17 | Import from other SSM projects | implemented | package import (Library → Open package) |
| F17 | Column mapping, presets, category detection, duplicate/conflict check, selective update, preview, one-step undo, history | implemented | Import dialog |
| F17 | grandMA2/3, QLab, Resolume adapters | partial | mapping presets + XML/CSV parsing, **NOT VALIDATED** on real files |
| F21 | Standalone, no account, no internet | implemented (preview) / **blocked** (installer) | desktop installer needs local store (B-01) |
| F22 | Optional project password + encryption | partial | encrypted packages implemented; at-rest store encryption pending B-01 |
| F22 | Keys in OS keychain | partial | `desktop/preload.js` safeStorage bridge; not wired to UI yet |
| F22 | Basic audit trail | implemented | Production dialog → Audit trail |
| F23 | Modules per production with dependency checks | implemented | ERR_0x1007 / ERR_0x1008 |
| F23 | Dutch default, English complete, FR/DE prepared, fixed error codes | implemented | `lib/i18n.js` |
| F23 | PWL logo/branding in app and exports | implemented | `public/pwl-icon.svg`, PDF header |
| — | Windows EXE/MSI/portable, macOS DMG x64/arm64 (unsigned) | partial | workflow written, not executed here; depends on B-01 |
| F03–F05, F07, F08, F12–F16, F18, F20 | Collaboration/LAN, roles, offline queue, script versions & Mark transfer, mobile client, timeline, tasks, groups/variants, reports, showcalling, external protocols, AI review, chat/intercom, failover, SDK | planned | gates 2–6 per roadmap (exact F-number mapping to be confirmed with PWL) |
