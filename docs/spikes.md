# Spikes (research & prototypes only — production features in their own gates)

## S-01 PDF inline layout
pypdf `extract_text()` per page → lines → blocks. Works for single-column scripts; multi-column/rotated text can come out of order. Original view (PDF.js) is pixel-exact and supports point Marks. Next: use pdf.js text-content items with coordinates to anchor text selections in the original view (gate 2).

## S-02 DOCX conversion fidelity
python-docx paragraphs + style names (Heading/Title → heading) + bold-only short lines → heading; tables flattened to "a | b | c" rows. Images, text boxes, footnotes and tracked changes are not rendered. Alternative evaluated: LibreOffice headless → PDF for an "original" view (MPL-2.0, ~300 MB) — recommended as optional desktop component.

## S-03 LAN TLS for the mobile client (gate 2)
Host generates a per-installation CA + server certificate; clients pin the CA fingerprint delivered via QR code (no public CA needed offline). mDNS (`_pwlssm._tcp`) for discovery. Prototype not shipped in phase 1.

## S-04 External API access
Same `/api` surface with per-device tokens (gate 2 security). Read-only first; write access only after role enforcement on the host.

## S-05 Early failover design (gate 6)
Primary/standby hosts with quorum (≥3 voters incl. a witness) and fencing tokens; a standby never sends GO it did not originate; after failover all outputs start disarmed and pending cues show "unknown" (ADR-0005).
