// Gate 4 strings (live showcalling, outputs, reports). Keys are English source strings; namespaced keys need an EN entry too.
const S = ["pending", "standby", "called", "acknowledged", "completed", "skipped", "failed", "unknown"];
const NL_S = ["wacht", "standby", "GO gegeven", "ontvangen", "uitgevoerd", "overgeslagen", "mislukt", "onbekend"];
const ACTS = { session_start: "session started", session_end: "session ended", arm: "outputs armed", disarm: "outputs disarmed", standby: "STANDBY", go: "GO",
  ack: "received", complete: "executed", skip: "skipped", fail: "failed", recall: "RECALL", verify: "verified", state: "state", dispatch: "output",
  timer_start: "timer start", timer_pause: "timer pause", timer_reset: "timer reset", timecode: "timecode" };
const NL_ACTS = { session_start: "sessie gestart", session_end: "sessie beëindigd", arm: "outputs actief", disarm: "outputs uit", standby: "STANDBY", go: "GO",
  ack: "ontvangen", complete: "uitgevoerd", skip: "overgeslagen", fail: "mislukt", recall: "HEROPROEP", verify: "geverifieerd", state: "status", dispatch: "output",
  timer_start: "timer start", timer_pause: "timer pauze", timer_reset: "timer reset", timecode: "tijdcode" };
const OUT = { delivered: "delivered", sent: "sent (no confirmation)", simulated: "simulated", blocked: "not sent", failed: "failed", unknown: "unknown", scheduled: "delayed", sending: "sending" };
const NL_OUT = { delivered: "afgeleverd", sent: "verzonden (geen bevestiging)", simulated: "gesimuleerd", blocked: "niet verzonden", failed: "mislukt", unknown: "onbekend", scheduled: "vertraagd", sending: "verzenden" };
const pre = (p, o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [`${p}.${k}`, x]));

export const EN_LIVE = {
  ...Object.fromEntries(S.map((s) => [`live.${s}`, s])), ...pre("act", ACTS), ...pre("out", OUT), "acl.call": "call show",
  "mode.rehearsal": "Rehearsal", "mode.show": "Show", "mode.practice": "Practice",
  "mode.rehearsal.hint": "Full showcalling, edits stay possible. Outputs only after arming.",
  "mode.show.hint": "Locks the active script version and all Mark edits until the session ends. Outputs only after arming.",
  "mode.practice.hint": "Separate training session: never counts as a show, outputs are only simulated.",
  "val.mock": "mock", "val.loopback": "loopback tested · hardware pending", "val.planned": "after hardware trial",
  "beh.deliver": "delivers + feedback", "beh.fail": "refuses", "beh.timeout": "never answers", "beh.no_feedback": "no feedback",
  "arm.explain": "This host takes output authority. Each explicit GO sends its mapped actions once; nothing is retried or replayed. Motion/SFX and safety categories never get an output.",
  "end.explain": "Ends the session, disarms outputs and lifts the show lock. The log and report stay available.",
  "recall.explain": "A recall is a new call with its own event and invocation number. The Mark returns to STANDBY; outputs are sent again only on the next explicit GO.",
  "outputs.safety": "GO is communication, not a machine command. Outputs are never sent for motion, SFX or other safety categories, never retried automatically and never replayed after reconnecting. Real protocols are only tested against local receivers; validate every device on site before a show.",
};

export const NL_LIVE = {
  ...Object.fromEntries(S.map((s, i) => [`live.${s}`, NL_S[i]])), ...pre("act", NL_ACTS), ...pre("out", NL_OUT), "acl.call": "show oproepen",
  "mode.rehearsal": "Repetitie", "mode.show": "Voorstelling", "mode.practice": "Oefenmodus",
  "mode.rehearsal.hint": "Volledige showcalling, wijzigen blijft mogelijk. Outputs pas na activeren.",
  "mode.show.hint": "Vergrendelt de actieve scriptversie en alle Markwijzigingen tot de sessie eindigt. Outputs pas na activeren.",
  "mode.practice.hint": "Aparte oefensessie: telt nooit als voorstelling, outputs worden enkel gesimuleerd.",
  "val.mock": "mock", "val.loopback": "lokaal getest · hardware nog te valideren", "val.planned": "na hardwareproef",
  "beh.deliver": "levert + feedback", "beh.fail": "weigert", "beh.timeout": "antwoordt nooit", "beh.no_feedback": "geen feedback",
  "arm.explain": "Deze host neemt de output-autoriteit. Elke expliciete GO verstuurt de gekoppelde acties één keer; niets wordt herhaald of opnieuw afgespeeld. Motion/SFX en veiligheidscategorieën krijgen nooit een output.",
  "end.explain": "Beëindigt de sessie, schakelt outputs uit en heft de showvergrendeling op. Log en rapport blijven beschikbaar.",
  "recall.explain": "Een heroproep is een nieuwe oproep met een eigen event en oproepnummer. De Mark gaat terug naar STANDBY; outputs worden pas opnieuw verstuurd bij de volgende expliciete GO.",
  "outputs.safety": "GO is communicatie, geen machinecommando. Outputs worden nooit verstuurd voor motion, SFX of andere veiligheidscategorieën, nooit automatisch herhaald en nooit opnieuw afgespeeld na een herverbinding. Echte protocollen zijn enkel getest met lokale ontvangers; valideer elk toestel ter plaatse vóór een voorstelling.",
  "Showcalling": "Showcalling", "No session open": "Geen sessie open", "Sessions": "Sessies", "Caller": "Oproeper", "Operator": "Operator", "Report": "Rapport", "Outputs": "Outputs",
  "Host connected": "Host verbonden", "No host connection": "Geen hostverbinding", "Authority: this host": "Autoriteit: deze host", "No output authority": "Geen output-autoriteit",
  "No script": "Geen script", "Simulation only": "Enkel simulatie", "Outputs armed": "Outputs actief", "Outputs disarmed": "Outputs uit", "Block all outputs": "Alle outputs blokkeren",
  "Showtimer": "Showtimer", "Start timer": "Timer starten", "Pause timer": "Timer pauzeren", "Reset timer": "Timer resetten", "Session clock": "Sessieklok", "Timecode": "Tijdcode",
  "manual": "manueel", "no source": "geen bron", "End session": "Sessie beëindigen", "Arm outputs for this session?": "Outputs activeren voor deze sessie?", "End this session?": "Deze sessie beëindigen?",
  "Cancel": "Annuleren", "Arm outputs": "Outputs activeren", "Selection": "Selectie", "Follow position": "Volgpositie", "Done": "Uitgevoerd", "Skip": "Overslaan", "Failed": "Mislukt",
  "Recall": "Heroproep", "Recall explicitly": "Expliciet heroproepen", "Verified: executed": "Geverifieerd: uitgevoerd", "Verified: not executed": "Geverifieerd: niet uitgevoerd", "Autoscroll": "Automatisch scrollen",
  "plan": "plan", "This session has no Marks you are allowed to see.": "Deze sessie bevat geen Marks die je mag zien.", "Your position (e.g. LX desk)": "Je positie (bv. lichttafel)",
  "All categories": "Alle categorieën", "Enter your position so the caller sees who confirmed.": "Vul je positie in zodat de oproeper ziet wie bevestigde.", "Nothing on standby for you.": "Niets op standby voor jou.",
  "Received": "Ontvangen", "Received ✓": "Ontvangen ✓", "Executed": "Uitgevoerd", "Coming up": "Hierna", "Delivery unknown — verify externally": "Aflevering onbekend — extern verifiëren", "Session log": "Sessielog",
  "connected": "verbonden", "not connected": "niet verbonden", "enabled": "actief", "Connect": "Verbinden", "Disconnect": "Verbreken", "Device name": "Toestelnaam", "after hardware trial": "na hardwareproef",
  "Add device": "Toestel toevoegen", "Mark": "Mark", "Category": "Categorie", "args: 1, 0.5": "args: 1, 0.5", "payload": "inhoud", "Simulation": "Simulatie", "Simulate": "Simuleren", "Add action": "Actie toevoegen",
  "Devices": "Toestellen", "Actions per Mark or category": "Acties per Mark of categorie", "Add a device first.": "Voeg eerst een toestel toe.", "Practice — not a show record": "Oefening — geen voorstellingsverslag",
  "open": "open", "verified": "geverifieerd", "Last GO": "Laatste GO", "Δ first GO": "Δ eerste GO", "Events": "Gebeurtenissen", "Recalls": "Heroproepen", "Unknown deliveries (verify externally)": "Onbekende afleveringen (extern verifiëren)",
  "outputs disarmed": "outputs uit", "outputs globally blocked": "alle outputs geblokkeerd", "safety category — never sent": "veiligheidscategorie — nooit verstuurd",
  "this host has no output authority": "deze host heeft geen output-autoriteit", "device disabled": "toestel uitgeschakeld", "device removed": "toestel verwijderd",
  "no confirmation before timeout — verify externally": "geen bevestiging vóór de time-out — extern verifiëren", "adapter not connected — nothing sent": "adapter niet verbonden — niets verstuurd",
  "host stopped during send — verify externally, not replayed": "host gestopt tijdens verzenden — extern verifiëren, niet opnieuw verstuurd", "mock: received": "mock: ontvangen",
  "mock: refused before sending": "mock: geweigerd vóór verzenden", "mock: received, no feedback": "mock: ontvangen, geen feedback", "practice: mock/simulation only": "oefening: enkel simulatie",
  "disarmed or ended during delay": "uitgeschakeld of beëindigd tijdens de vertraging", "rate limit — nothing sent": "snelheidslimiet — niets verstuurd", "accepted by peer": "aanvaard door ontvanger",
  "accepted by peer, no reply": "aanvaard door ontvanger, geen antwoord", "datagram sent (UDP has no delivery confirmation)": "datagram verstuurd (UDP bevestigt geen aflevering)", "Title": "Titel", "State": "Status", "Planned": "Gepland", "Confirmed by": "Bevestigd door",
  "rehearsal": "repetitie", "practice": "oefening", "New session": "Nieuwe sessie", "No variant (all Marks)": "Geen variant (alle Marks)", "Start session": "Sessie starten", "No sessions yet.": "Nog geen sessies.", "running": "loopt",
  "Offline: live confirmations need the host and are never queued.": "Offline: live bevestigingen hebben de host nodig en worden nooit in de wachtrij gezet.", "No session running.": "Geen sessie bezig.",
  "safety: verbal call only, no output": "veiligheid: enkel mondeling, geen output", "No deadline": "Geen deadline", "Today": "Vandaag", "Clear": "Wissen",
  "Edits are locked while a show session is running": "Wijzigen is vergrendeld tijdens een voorstelling", "Invalid show state transition": "Ongeldige statusovergang",
  "Explicit confirmation required": "Expliciete bevestiging vereist", "Stale live action rejected, never replayed": "Verouderde live actie geweigerd, nooit opnieuw afgespeeld",
  "Another rehearsal or show session is already running": "Er loopt al een repetitie of voorstelling", "Safety-critical output is not allowed": "Veiligheidskritische output is niet toegestaan",
  "Invalid output device or action": "Ongeldig toestel of ongeldige actie", "Session is not running": "Sessie loopt niet", "Protocol not available until hardware validation": "Protocol pas beschikbaar na hardwarevalidatie",
  "Offline": "Offline",
};
