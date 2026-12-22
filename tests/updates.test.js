const test = require("node:test");
const assert = require("node:assert/strict");
const { askStore } = require("../extension/lib/updates.js");

test("only a store copy asks the store for an update, and a refusal is harmless", async () => {
  let asked = 0;
  const call = async () => { asked++; throw new Error("throttled"); };
  for (const [manifest, requestUpdateCheck, expected] of [
    [{ update_url: "https://clients2.google.com/service/update2/crx" }, call, 1], // from the Chrome store
    [{}, call, 0],                                                               // loaded by hand
    [{ update_url: "x" }, undefined, 0],                                         // no such call (Firefox)
  ]) {
    asked = 0;
    globalThis.chrome = { runtime: { getManifest: () => manifest, requestUpdateCheck } };
    await askStore();
    assert.equal(asked, expected);
  }
  delete globalThis.chrome;
});

test("a version the store is holding is remembered, so the popup can offer it", async () => {
  const stored = {};
  const before = global.chrome;
  global.chrome = {
    runtime: { getManifest: () => ({ update_url: "x" }), requestUpdateCheck: async () => ({ status: "update_available", version: "9.0.0" }) },
    storage: { local: { set: async (v) => Object.assign(stored, v) } },
  };
  try { await askStore(); } finally { global.chrome = before; }
  assert.equal(stored.updateReady, "9.0.0");
});
