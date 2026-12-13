const test = require("node:test");
const assert = require("node:assert");
const { guard, trustedSender } = require("../ipc");
const { fitToDisplays } = require("../windowing");

const UI = "/opt/ssm/ui";
const ev = (url) => ({ senderFrame: { url } });

test("T21: unknown IPC channel cannot be registered", () => {
  assert.throws(() => guard("fs:read", () => 1, UI), /unknown channel/);
});

test("T21: untrusted sender is rejected", async () => {
  const h = guard("app:info", () => "ok", UI);
  await assert.rejects(h(ev("https://evil.example/"), undefined), (e) => e.code === "ERR_0x1014");
  await assert.rejects(h(ev("file:///tmp/other/index.html"), undefined), (e) => e.code === "ERR_0x1014");
  assert.equal(await h(ev(`file://${UI}/index.html#/p/1`), undefined), "ok");
});

test("T21: invalid payloads are rejected before the handler runs", async () => {
  let called = false;
  const h = guard("window:openScript", () => { called = true; }, UI);
  await assert.rejects(h(ev(`file://${UI}/index.html`), { productionId: "../../etc", scriptId: "x" }), (e) => e.code === "ERR_0x1015");
  const k = guard("keychain:encrypt", () => { called = true; }, UI);
  await assert.rejects(k(ev(`file://${UI}/index.html`), { key: "a b", secret: "s" }), (e) => e.code === "ERR_0x1015");
  assert.equal(called, false);
  assert.equal(trustedSender("not a url", UI), false);
});

test("T09: window on an unplugged monitor returns to the primary display", () => {
  const primary = { workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
  const second = { workArea: { x: 1920, y: 0, width: 2560, height: 1440 } };
  const onSecond = { x: 2200, y: 100, width: 1600, height: 1000 };
  assert.deepEqual(fitToDisplays(onSecond, [primary, second], primary), onSecond);
  const moved = fitToDisplays(onSecond, [primary], primary);
  assert.ok(moved.x >= 0 && moved.x + moved.width <= 1920 && moved.y + moved.height <= 1080);
  const big = fitToDisplays({ x: 5000, y: 0, width: 4000, height: 3000 }, [primary], primary);
  assert.ok(big.width <= 1840 && big.height <= 1000);
});

test("T21: sender check is path-based on Windows (drive letters, backslashes, case-insensitive)", () => {
  const WIN = "D:\\a\\PWL-ShowCall\\PWL-ShowCall\\desktop\\ui";
  const ok = (u) => trustedSender(u, WIN, "win32");
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html#/p/1"), true);
  assert.equal(ok("file:///d:/A/pwl-showcall/PWL-ShowCall/desktop/UI/index.html"), true);
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/static/js/main.js"), true);
  assert.equal(ok("file:///C:/Program%20Files/PWL/resources/app.asar/ui/index.html"), false);
  assert.equal(trustedSender("file:///C:/Program%20Files/PWL/resources/app.asar/ui/index.html", "C:\\Program Files\\PWL\\resources\\app.asar\\ui", "win32"), true);
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui-evil/index.html"), false);
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/../host/x.html"), false);
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/%2e%2e/host/x.html"), false);
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/..%5Chost%5Cx.html"), false);
  assert.equal(ok("file:///E:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html"), false);
  assert.equal(ok("file://evil-host/share/ui/index.html"), false);
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui"), false);
  assert.equal(ok("https://evil.example/D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/index.html"), false);
  assert.equal(ok("file:///D:/a/PWL-ShowCall/PWL-ShowCall/desktop/ui/x%00.html"), false);
});

test("T21: sender check on macOS/Linux rejects look-alike folders and escapes", () => {
  const ok = (u) => trustedSender(u, UI, "darwin");
  assert.equal(ok(`file://${UI}/index.html`), true);
  assert.equal(ok("file:///opt/ssm/ui-evil/index.html"), false);
  assert.equal(ok("file:///opt/ssm/ui/../secret.html"), false);
  assert.equal(ok("file:///OPT/SSM/UI/index.html"), false);
  assert.equal(ok("file://host/opt/ssm/ui/index.html"), false);
});

test("T21: guard on Windows accepts the app's own screen and still refuses bad channels/payloads", async () => {
  const WIN = "C:\\Users\\sm\\AppData\\Local\\Programs\\PWL\\resources\\app.asar\\ui";
  const url = "file:///C:/Users/sm/AppData/Local/Programs/PWL/resources/app.asar/ui/index.html";
  const orig = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { value: "win32" });
  try {
    assert.equal(await guard("app:info", () => "ok", WIN)(ev(url), undefined), "ok");
    await assert.rejects(guard("window:openScript", () => 1, WIN)(ev(url), { productionId: "x", scriptId: "y" }), (e) => e.code === "ERR_0x1015");
    await assert.rejects(guard("app:info", () => 1, WIN)(ev("file:///C:/Temp/ui/index.html"), undefined), (e) => e.code === "ERR_0x1014");
  } finally { Object.defineProperty(process, "platform", orig); }
  assert.throws(() => guard("fs:read", () => 1, WIN), /unknown channel/);
});
