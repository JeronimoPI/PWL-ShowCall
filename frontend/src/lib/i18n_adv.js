// Gate 5 strings (AI, intercom, language & branding). Keys are English source strings; namespaced keys need an EN entry.
const pre = (p, o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [`${p}.${k}`, x]));
const KIND = { detect_marks: "Detect Marks", categorize: "Categorise Marks", summarize: "Summarise", suggest_tasks: "Suggest tasks", conflicts: "Signal conflicts", translate: "Translate Mark titles" };
const NL_KIND = { detect_marks: "Marks herkennen", categorize: "Marks categoriseren", summarize: "Samenvatten", suggest_tasks: "Taken voorstellen", conflicts: "Conflicten signaleren", translate: "Marktitels vertalen" };
const SUG = { pending: "to review", accepted: "accepted", rejected: "rejected", invalid: "invalid", duplicate: "already accepted" };
const NL_SUG = { pending: "te beoordelen", accepted: "aanvaard", rejected: "afgewezen", invalid: "ongeldig", duplicate: "al aanvaard" };
const PRIO = { normal: "normal", high: "high", urgent: "urgent" };
const NL_PRIO = { normal: "normaal", high: "hoog", urgent: "dringend" };
const CH = { group: "Group", discipline: "Discipline", private: "Private", announce: "Announcements" };
const NL_CH = { group: "Groep", discipline: "Discipline", private: "Privé", announce: "Aankondigingen" };
const PTT = { idle: "off", joining: "connecting…", ready: "ready", listen: "listening only", lost: "host connection lost", unavailable: "unavailable" };
const NL_PTT = { idle: "uit", joining: "verbinden…", ready: "klaar", listen: "enkel luisteren", lost: "hostverbinding verloren", unavailable: "niet beschikbaar" };
const PRESET = { pwl: "PWL standard", contrast: "High contrast", stage: "Stage red", paper: "Paper (light)" };
const NL_PRESET = { pwl: "PWL standaard", contrast: "Hoog contrast", stage: "Podiumrood", paper: "Papier (licht)" };

export const EN_ADV = {
  ...pre("kind", KIND), ...pre("sug", SUG), ...pre("prio", PRIO), ...pre("ch", CH), ...pre("ptt", PTT), ...pre("preset", PRESET),
  "ai.privacy": "AI is opt-in per production. Only the selected script text, category prefixes and your instructions are sent; never people, keys, devices or show data. Cloud providers need explicit consent and your own key. Suggestions change nothing until a person accepts them, and AI can never trigger GO or outputs.",
  "ptt.disclaimer": "LAN audio between devices, nothing is recorded. Not a replacement for professional intercom.",
  "terms.explain": "Replace interface words for this production, per language (e.g. Mark → Cue). Status codes and internal states never change.",
};

export const NL_ADV = {
  ...pre("kind", NL_KIND), ...pre("sug", NL_SUG), ...pre("prio", NL_PRIO), ...pre("ch", NL_CH), ...pre("ptt", NL_PTT), ...pre("preset", NL_PRESET),
  "ai.privacy": "AI is opt-in per productie. Alleen de geselecteerde scripttekst, categorieprefixen en je instructies worden verstuurd; nooit personen, sleutels, toestellen of showdata. Cloudproviders vragen expliciete toestemming en je eigen sleutel. Suggesties veranderen niets tot iemand ze aanvaardt, en AI kan nooit GO of outputs starten.",
  "ptt.disclaimer": "LAN-audio tussen toestellen, er wordt niets opgenomen. Geen vervanging van professionele intercom.",
  "terms.explain": "Vervang woorden in de interface voor deze productie, per taal (bv. Mark → Cue). Statuscodes en interne statussen veranderen nooit.",
  "Ollama (local model)": "Ollama (lokaal model)", "former member": "voormalig lid", "View": "Weergave", "Mark display": "Weergave van Marks", "paused (show)": "gepauzeerd (voorstelling)", "Accepted": "Aanvaard", "already accepted earlier": "eerder al aanvaard", "Intercom": "Intercom", "AI": "AI", "Language & branding": "Taal & huisstijl", "Saved": "Opgeslagen", "Paste API key": "API-sleutel plakken", "Save key": "Sleutel opslaan", "Remove key": "Sleutel verwijderen",
  "AI for this production": "AI voor deze productie", "Off = no provider traffic at all.": "Uit = geen enkel providerverkeer.", "On": "Aan", "Off": "Uit", "Provider": "Provider",
  "Consent for external transfer": "Toestemming externe overdracht", "Required before any text is sent to a cloud provider.": "Vereist voordat tekst naar een cloudprovider gaat.", "Allowed": "Toegestaan", "Not allowed": "Niet toegestaan",
  "API key": "API-sleutel", "Stored only on this host, never shown, exported or packaged.": "Enkel op deze host bewaard, nooit getoond, geëxporteerd of verpakt.", "Ollama address": "Ollama-adres", "Loopback or LAN IP only.": "Enkel loopback- of LAN-IP.",
  "Model": "Model", "Price per 1M tokens (in / out)": "Prijs per 1M tokens (in / uit)", "For the cost overview; check your provider's current prices.": "Voor het kostenoverzicht; controleer de actuele prijzen van je provider.",
  "Budget (USD, 0 = none)": "Budget (USD, 0 = geen)", "Pause during show": "Pauze tijdens voorstelling", "No AI calls while a show-mode session runs.": "Geen AI-aanroepen terwijl een voorstelling loopt.", "Instructions": "Instructies",
  "Instructions per category": "Instructies per categorie", "Save settings": "Instellingen opslaan", "Accept": "Aanvaarden", "Reject": "Afwijzen", "Focus (optional)": "Focus (optioneel)", "Selection": "Selectie", "Batch: whole script": "Batch: volledig script",
  "Ask for suggestions": "Suggesties vragen", "AI is off for this production. Turn it on in Settings.": "AI staat uit voor deze productie. Zet het aan bij Instellingen.", "cache": "cache", "batch": "batch", "selection": "selectie", "from cache": "uit cache",
  "text truncated": "tekst ingekort", "No suggestions.": "Geen suggesties.", "Suggestions appear here for review.": "Suggesties verschijnen hier ter beoordeling.", "Month": "Maand", "Runs": "Analyses", "From cache": "Uit cache", "Tokens in": "Tokens in", "Tokens out": "Tokens uit", "Cost": "Kosten",
  "AI assistant": "AI-assistent", "Suggestions with human review": "Suggesties met menselijke beoordeling", "AI on": "AI aan", "AI off — no provider traffic": "AI uit — geen providerverkeer", "Analyse & review": "Analyseren & beoordelen", "Settings": "Instellingen", "Usage & costs": "Gebruik & kosten",
  "quote not found in that block": "citaat niet gevonden in dat blok", "unknown category": "onbekende categorie", "unknown Mark or category": "onbekende Mark of categorie", "already in that category": "al in die categorie", "unknown Mark": "onbekende Mark", "unknown Marks": "onbekende Marks", "empty": "leeg",
  "Push-to-talk stopped. Chat and showcalling keep working.": "Push-to-talk gestopt. Chat en showcalling blijven werken.", "Push-to-talk": "Push-to-talk", "Join audio": "Audio verbinden", "Leave": "Verlaten", "Default microphone": "Standaardmicrofoon", "Microphone": "Microfoon",
  "Talking…": "Spreekt…", "Hold to talk (or Space)": "Ingedrukt houden om te spreken (of spatie)", "Nobody else connected": "Niemand anders verbonden", "talking": "spreekt", "Channel name": "Kanaalnaam", "Create channel": "Kanaal maken", "Urgent message": "Dringend bericht",
  "Channels": "Kanalen", "Do not disturb": "Niet storen", "New channel": "Nieuw kanaal", "live": "live", "Read by": "Gelezen door", "Announcement…": "Aankondiging…", "Message…": "Bericht…", "No Mark": "Geen Mark", "Read-only channel.": "Kanaal enkel lezen.", "No channels yet.": "Nog geen kanalen.",
  "Owner": "Eigenaar", "Chat & push-to-talk": "Chat & push-to-talk", "Not a replacement for professional intercom.": "Geen vervanging van professionele intercom.", "Offline: chat needs the host.": "Offline: chat heeft de host nodig.", "Chat": "Chat",
  "Preset": "Voorinstelling", "Accent colour": "Accentkleur", "Preset colour": "Kleur van voorinstelling", "Logo": "Logo", "No logo": "Geen logo", "Upload": "Uploaden", "Export header": "Exportkop", "Default language for this production": "Standaardtaal voor deze productie",
  "My language": "Mijn taal", "machine translation, review pending": "machinevertaling, nalezen nodig", "Terminology per language": "Terminologie per taal", "Term": "Term", "Other interface text (exact English source)": "Andere interfacetekst (exacte Engelse bron)", "Add term": "Term toevoegen",
  "House style, terminology and languages": "Huisstijl, terminologie en talen", "Save": "Opslaan", "Title in other languages": "Titel in andere talen", "Mark titles in": "Marktitels in", "Original": "Origineel",
  "AI is off for this production — no provider traffic": "AI staat uit voor deze productie — geen providerverkeer", "No consent for sending data to an external AI provider": "Geen toestemming om gegevens naar een externe AI-provider te sturen",
  "AI is paused while a show session runs": "AI is gepauzeerd tijdens een voorstelling", "AI provider rejected the key or no key is set": "AI-provider weigerde de sleutel of er is geen sleutel", "AI rate limit, quota or budget reached": "AI-limiet, quotum of budget bereikt",
  "AI provider error or invalid AI configuration": "Fout bij AI-provider of ongeldige AI-configuratie", "Suggestion already decided": "Over deze suggestie is al beslist", "Push-to-talk unavailable": "Push-to-talk niet beschikbaar",
};
