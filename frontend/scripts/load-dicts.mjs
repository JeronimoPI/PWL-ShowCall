// Loads the app's i18n dictionaries in plain Node (rewrites "@/lib" imports into a temp copy). Cross-platform: os.tmpdir(), file:// URL import.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function loadDicts(libDir = path.resolve("src", "lib")) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-"));
  try {
    for (const f of fs.readdirSync(libDir).filter((x) => /^i18n.*\.js$/.test(x))) {
      const src = fs.readFileSync(path.join(libDir, f), "utf8").replace(/from "@\/lib\/([\w]+)"/g, 'from "./$1.mjs"')
        .replace(/import (\w+) from "\.\/(i18n_\w+)\.json";/g, 'import $1 from "./$2.json" with { type: "json" };');
      fs.writeFileSync(path.join(tmp, f.replace(/\.js$/, ".mjs")), src);
    }
    for (const f of fs.readdirSync(libDir).filter((x) => /^i18n.*\.json$/.test(x))) fs.copyFileSync(path.join(libDir, f), path.join(tmp, f));
    return (await import(pathToFileURL(path.join(tmp, "i18n.mjs")).href)).DICTS;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
