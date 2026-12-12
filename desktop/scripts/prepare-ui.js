// Copies the React build into desktop/ui with a minimal, script-clean index.html and a strict CSP.
const fs = require("fs");
const path = require("path");

const src = path.resolve(__dirname, "../../frontend/build");
const dst = path.resolve(__dirname, "../ui");
const port = process.env.SSM_HOST_PORT || "8765";
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
const html = fs.readFileSync(path.join(dst, "index.html"), "utf8");
const css = [...html.matchAll(/<link href="(\.\/static\/css\/[^"]+)" rel="stylesheet">/g)].map((m) => m[1]);
const js = [...html.matchAll(/<script defer="defer" src="(\.\/static\/js\/[^"]+)"><\/script>/g)].map((m) => m[1]);
if (!js.length) throw new Error("prepare-ui: no bundle found — build with INLINE_RUNTIME_CHUNK=false");
const host = `http://127.0.0.1:${port}`;
const csp = [`default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob: ${host}`, `font-src 'self' data:`,
  `connect-src 'self' ${host}`, `worker-src 'self' blob:`, `frame-src blob:`, `object-src 'none'`, `base-uri 'none'`].join("; ");
fs.writeFileSync(path.join(dst, "index.html"), `<!doctype html>
<html lang="nl" class="dark"><head><meta charset="utf-8"/>
<meta http-equiv="Content-Security-Policy" content="${csp}"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/><title>PWL Show Script Manager</title>
<link rel="icon" href="./pwl-icon.svg"/>${css.map((c) => `<link href="${c}" rel="stylesheet">`).join("")}
${js.map((s) => `<script defer="defer" src="${s}"></script>`).join("")}</head>
<body><div id="root"></div></body></html>
`);
console.log(`prepare-ui: ${js.length} js, ${css.length} css → ${dst}`);
