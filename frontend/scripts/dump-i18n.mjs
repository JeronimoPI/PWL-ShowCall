// Dumps every UI source string (EN dictionary values + literal t("...") keys) as {key: englishText} for translation.
import fs from "node:fs";
import path from "node:path";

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
const tmp = fs.mkdtempSync("/tmp/i18n-");
for (const f of fs.readdirSync(path.join(root, "lib")).filter((x) => /^i18n.*\.js$/.test(x))) {
  const src = fs.readFileSync(path.join(root, "lib", f), "utf8").replace(/from "@\/lib\/([\w]+)"/g, 'from "./$1.mjs"')
    .replace(/import (\w+) from "\.\/(i18n_\w+)\.json";/g, 'import $1 from "./$2.json" with { type: "json" };');
  fs.writeFileSync(path.join(tmp, f.replace(/\.js$/, ".mjs")), src);
}
for (const f of fs.readdirSync(path.join(root, "lib")).filter((x) => /^i18n.*\.json$/.test(x))) fs.copyFileSync(path.join(root, "lib", f), path.join(tmp, f));
const { DICTS } = await import(path.join(tmp, "i18n.mjs"));
Object.keys(DICTS.en).forEach((k) => keys.add(k));
Object.keys(DICTS.nl).forEach((k) => keys.add(k));
const out = {};
[...keys].sort().forEach((k) => { out[k] = DICTS.en[k] || k; });
process.stdout.write(JSON.stringify(out));
