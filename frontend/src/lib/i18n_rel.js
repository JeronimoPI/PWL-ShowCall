// Gate 6 strings (reliability, pre-show sign-off, help). Keys are English source strings; namespaced keys need an EN entry.
const DIAG = { storage: "Storage (read)", disk: "Free disk space", backup: "Latest backup (integrity)", authority: "Output authority", replication: "Standby replication",
  outputs: "Unknown deliveries", devices: "Output devices", show_lock: "Show lock", outputs_block: "Global output block", update: "Update status", clock: "Host clock" };
const NL_DIAG = { storage: "Opslag (lezen)", disk: "Vrije schijfruimte", backup: "Laatste back-up (integriteit)", authority: "Outputautoriteit", replication: "Replicatie standby",
  outputs: "Onbekende leveringen", devices: "Output-apparaten", show_lock: "Showvergrendeling", outputs_block: "Globale outputblokkade", update: "Update-status", clock: "Klok host" };
const pre = (p, o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [`${p}.${k}`, x]));

export const EN_REL = {
  ...pre("diag", DIAG), ...pre("diag.status", { ok: "OK", warn: "Warning", fail: "Fail" }),
  "signoff.explain": "Run the diagnostics just before the show, resolve every FAIL, then print the sign-off sheet. The stage manager ticks the automatic and manual checks and signs by hand; the sheet carries a SHA-256 reference of this exact diagnostics run.",
  "takeover.explain": "Takeover is always manual. This host gets a new epoch and fences the old primary so it can no longer send outputs. Outputs on this host start disarmed. If the old primary cannot be reached, you must confirm that it is really down.",
};

export const NL_REL = {
  ...pre("diag", NL_DIAG), ...pre("diag.status", { ok: "OK", warn: "Let op", fail: "Fout" }),
  "signoff.explain": "Voer de diagnose vlak voor de voorstelling uit, los elke FOUT op en print dan het aftekenblad. De stage manager vinkt de automatische en handmatige controles af en tekent met de hand; het blad draagt een SHA-256-referentie van precies deze diagnose.",
  "takeover.explain": "Overname is altijd handmatig. Deze host krijgt een nieuw epoch en schermt de oude primaire host af, zodat die geen outputs meer kan sturen. Outputs op deze host starten uitgeschakeld. Is de oude primaire host niet bereikbaar, dan moet je bevestigen dat hij echt uit staat.",
  "Reliability": "Betrouwbaarheid", "Pre-show check, backups, standby and updates": "Pre-show check, back-ups, standby en updates", "Pre-show check": "Pre-show check",
  "Standby host": "Standby-host", "Safe updates": "Veilige updates", "Run diagnostics": "Diagnose uitvoeren", "Sheet language": "Taal van het blad",
  "Sign-off sheet (PDF)": "Aftekenblad (PDF)", "Sign-off sheet downloaded — print and sign it": "Aftekenblad gedownload — print en teken het",
  "READY FOR SHOW": "KLAAR VOOR DE VOORSTELLING", "NOT READY — resolve the failures first": "NIET KLAAR — los eerst de fouten op",
  "Primary": "Primair", "Standby": "Standby", "Epoch": "Epoch", "Fenced": "Afgeschermd", "Other host address (https://…)": "Adres andere host (https://…)",
  "Cluster secret (set — leave empty to keep)": "Clustergeheim (ingesteld — leeg laten om te behouden)", "Shared cluster secret": "Gedeeld clustergeheim",
  "Save as primary": "Opslaan als primair", "Make this host standby": "Deze host standby maken", "Sync now": "Nu synchroniseren", "Take over": "Leiding overnemen",
  "Last sync": "Laatste sync", "failed": "mislukt", "never": "nooit", "Replicated": "Gerepliceerd", "Take over leadership?": "Leiding overnemen?",
  "Reason (logged)": "Reden (wordt gelogd)", "I have confirmed the old primary is really down (only needed if it cannot be fenced)": "Ik heb bevestigd dat de oude primaire host echt uit staat (alleen nodig als afschermen niet lukt)",
  "Takeover complete": "Overname voltooid", "old primary fenced": "oude primaire host afgeschermd", "old primary confirmed down": "oude primaire host bevestigd uit",
  "Update manifest (JSON)": "Update-manifest (JSON)", "Signature (base64)": "Handtekening (base64)", "Verify & stage": "Controleren & klaarzetten", "Roll back": "Terugdraaien",
  "Stage this update? Every production is backed up first; it becomes active after a manual restart.": "Deze update klaarzetten? Eerst wordt van elke productie een back-up gemaakt; de update wordt actief na een handmatige herstart.",
  "Update staged": "Update klaargezet", "Staged update removed": "Klaargezette update verwijderd", "after restart": "na herstart",
  "Plugins (isolated)": "Plug-ins (geïsoleerd)", "No plugins installed.": "Geen plug-ins geïnstalleerd.", "signed": "ondertekend", "not signed — blocked": "niet ondertekend — geblokkeerd",
  "Help": "Help",
  "no backup yet": "nog geen back-up", "CORRUPT or missing": "BESCHADIGD of ontbrekend", "unknown deliveries to verify": "onbekende leveringen te controleren", "GB free": "GB vrij", "global output block ON": "globale outputblokkade AAN", "not blocked": "niet geblokkeerd", "no show running": "geen voorstelling bezig", "show running": "voorstelling bezig", "applies on next restart": "actief na volgende herstart", "staged": "klaargezet", "version": "versie", "last sync": "laatste sync", "primary, epoch": "primair, epoch", "read": "lezen",
  "Cluster role change not allowed": "Wijziging van clusterrol niet toegestaan", "Takeover refused": "Overname geweigerd", "Primary not reachable for replication": "Primaire host niet bereikbaar voor replicatie",
  "Signature invalid or untrusted": "Handtekening ongeldig of niet vertrouwd", "Update not compatible with this data version": "Update niet compatibel met deze dataversie",
  "No updates or restarts while a show session runs": "Geen updates of herstarts tijdens een lopende voorstelling", "Plugin failed (isolated)": "Plug-in mislukt (geïsoleerd)",
};
