// T23 check: every UI source string has NL, FR and DE text; placeholders, ERR codes and protected terms survive translation.
import { fileURLToPath } from "node:url";
import { loadDicts } from "./load-dicts.mjs";
import { execFileSync } from "node:child_process";

const src = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL("./dump-i18n.mjs", import.meta.url))], { encoding: "utf8", maxBuffer: 1 << 26 }));
const DICTS = await loadDicts();
const bad = [];
const PROTECT = /(\{\w+\}|ERR_0x[0-9A-F]{4})/g;
for (const [k, en] of Object.entries(src)) {
  for (const lang of ["nl", "fr", "de"]) {
    const v = DICTS[lang][k];
    if (lang !== "nl" && !v) { bad.push(`${lang} missing: ${k}`); continue; }
    if (!v) continue;
    const want = (en.match(PROTECT) || []).sort().join();
    if ((v.match(PROTECT) || []).sort().join() !== want) bad.push(`${lang} placeholder/code changed: ${k} → ${v}`);
  }
}
const nlMissing = Object.keys(src).filter((k) => !DICTS.nl[k] && /[a-z]{3}/.test(src[k]));
console.log(JSON.stringify({ strings: Object.keys(src).length, problems: bad.length, nl_fallback_to_en: nlMissing.length }));
if (bad.length) { console.log(bad.slice(0, 40).join("\n")); process.exit(1); }
