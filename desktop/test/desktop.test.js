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
