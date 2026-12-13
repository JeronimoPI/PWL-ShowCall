// Dumps every UI source string (EN dictionary values + literal t("...") keys) as {key: englishText} for translation.
import fs from "node:fs";
import path from "node:path";
import { loadDicts } from "./load-dicts.mjs";

const root = path.resolve("src");
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory() && e.name !== "ui") walk(p);
  else if (/\.(jsx?|tsx?)$/.test(e.name)) files.push(p);
});
walk(root);
const keys = new Set();
for (const f of files) for (const m of fs.readFileSync(f, "utf8").matchAll(/\bt\(\s*"([^"\\]+)"/g)) keys.add(m[1]);
const DICTS = await loadDicts(path.join(root, "lib"));
Object.keys(DICTS.en).forEach((k) => keys.add(k));
Object.keys(DICTS.nl).forEach((k) => keys.add(k));
const out = {};
[...keys].sort().forEach((k) => { out[k] = DICTS.en[k] || k; });
process.stdout.write(JSON.stringify(out));
