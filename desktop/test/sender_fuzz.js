// Adversarial cases for trustedSender (iteration_16). Prints any unexpected verdict.
const { trustedSender } = require("../ipc");
const WIN = "D:\\a\\PWL-ShowCall\\PWL-ShowCall\\desktop\\ui";
const W = "file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop";
const NIX = "/opt/ssm/ui";
const cases = [
  // [url, root, platform, expected]
  [`${W}/ui/index.html`, WIN, "win32", true],
  [`${W}/ui%2Findex.html`, WIN, "win32", true],
  [`${W}/ui%5Cindex.html`, WIN, "win32", true],
  [`${W}%2Fui-evil%2Findex.html`, WIN, "win32", false],
  [`${W}/ui%2F..%2F..%2Fx.html`, WIN, "win32", false],
  [`${W}/ui%5C..%5C..%5Cx.html`, WIN, "win32", false],
  [`${W}/ui/%2e%2e%5c%2e%2e%5cx.html`, WIN, "win32", false],
  [`${W}/ui/.%2E/x.html`, WIN, "win32", false],
  [`${W}/ui./index.html`, WIN, "win32", false],
  [`${W}/ui%20/index.html`, WIN, "win32", false],
  [`${W}/ui/...`, WIN, "win32", false],
  [`${W}/ui/a/.../.../x`, WIN, "win32", true],
  [`${W}//ui//index.html`, WIN, "win32", true],
  [`file://localhost/D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", true],
  [`file://evil/D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", false],
  [`file://D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", true],
  [`file:///D:ui/index.html`, WIN, "win32", false],
  [`file:///D:a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", false],
  [`file:///D|/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", true],
  [`file:////evil/share/ui/index.html`, WIN, "win32", false],
  [`file://%5C%5Cevil/ui/index.html`, WIN, "win32", false],
  [`file:///%5C%5Cevil%5Cshare/ui/index.html`, WIN, "win32", false],
  [`file:///D%3A/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", true],
  [`file:///%3F%3F/D:/a/ui/index.html`, WIN, "win32", false],
  [`file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/x%00.html`, WIN, "win32", false],
  [`file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/%E0%A4%A.html`, WIN, "win32", false],
  [`FILE:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", true],
  [`blob:file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html`, WIN, "win32", false],
  [`data:text/html,<a>`, WIN, "win32", false],
  [`devtools://devtools/bundled/x.html`, WIN, "win32", false],
  [`about:blank`, WIN, "win32", false],
  ["", WIN, "win32", false],
  [undefined, WIN, "win32", false],
  [`${W}/ui/index.html`, WIN, "linux", false],
  // UNC root
  ["file://srv/share/ui/index.html", "\\\\srv\\share\\ui", "win32", true],
  ["file://srv2/share/ui/index.html", "\\\\srv\\share\\ui", "win32", false],
  ["file:///C:/share/ui/index.html", "\\\\srv\\share\\ui", "win32", false],
  // darwin/linux
  [`file://${NIX}/index.html`, NIX, "darwin", true],
  [`file://localhost${NIX}/index.html`, NIX, "darwin", true],
  [`file://${NIX}%2F..%2F..%2Fetc/passwd`, NIX, "linux", false],
  [`file://${NIX}/..%2Fsecret`, NIX, "linux", false],
  [`file:///opt/ssm/ui%2Dx/index.html`, NIX, "linux", false],
  [`file:///opt/ssm/Ui/index.html`, NIX, "darwin", false],
  [`file:///opt/ssm/ui/..\\x.html`, NIX, "linux", false],
  [`file:///opt/ssm/ui`, NIX, "linux", false],
  [`file:///opt/ssm/ui/`, NIX, "linux", false],
  [`file:///opt//ssm//ui//index.html`, NIX, "linux", true],
  [`file://evil/opt/ssm/ui/index.html`, NIX, "linux", false],
  [`file:///C:/opt/ssm/ui/index.html`, NIX, "linux", false],
  [`file://${NIX}/index.html`, NIX + "/", "linux", true],
  [`file:///opt/ssm/ui-evil/x`, NIX + "/", "linux", false],
  [`file:///opt/ssm/ui/x`, "ui", "linux", null], // relative root -> report only
];
let bad = 0;
for (const [u, r, p, exp] of cases) {
  const got = trustedSender(u, r, p);
  const flag = exp === null ? "INFO" : got === exp ? "ok " : "BAD";
  if (flag !== "ok ") console.log(flag, p, JSON.stringify(u), "root=", r, "->", got, "expected", exp);
  if (flag === "BAD") bad++;
}
console.log(`${cases.length} cases, ${bad} unexpected`);
process.exitCode = bad ? 1 : 0;
