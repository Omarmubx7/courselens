const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function harness() {
  const store = {};
  const chrome = {
    storage: {
      local: {
        get: async (keys) => {
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          list.forEach((k) => { if (k in store) out[k] = store[k]; });
          return out;
        },
        set: async (obj) => { Object.assign(store, obj); },
        remove: async (key) => {
          (Array.isArray(key) ? key : [key]).forEach((k) => { delete store[k]; });
        },
      },
    },
    runtime: { getURL: (p) => p },
  };
  const sandbox = { chrome, Promise, console, Object, Array, JSON, Date };
  const context = vm.createContext(sandbox);
  sandbox.importScripts = (rel) => {
    const code = fs.readFileSync(path.join(__dirname, "..", "extension", rel), "utf8");
    vm.runInContext(code, context);
  };
  const src = fs.readFileSync(path.join(__dirname, "..", "extension", "lib", "auto-update.js"), "utf8");
  vm.runInContext(src, context);
  return { context, store, chrome };
}

function validBaseConfig() {
  return {
    schema_version: 1,
    config_version: "0.2.0",
    platform: "Moodle",
    pages: {},
    video_pattern: "x",
    attachment_pattern: "y",
    moodle: { course_state_method: "m" },
    crawl: { delay_ms: 1500 },
  };
}

test("validateConfig rejects bad shapes", () => {
  const h = harness();
  const { validateConfig } = h.context;
  assert.throws(() => validateConfig(null), /not an object/);
  assert.throws(() => validateConfig({}), /missing platform/);
  assert.throws(() => validateConfig({ platform: "Moodle" }), /unsupported schema_version/);
  assert.throws(() => validateConfig({ platform: "Moodle", schema_version: 1 }), /missing pages/);
  assert.throws(() => validateConfig({ platform: "Moodle", schema_version: 1, pages: {} }), /missing video_pattern/);
  assert.throws(() => validateConfig({ platform: "Moodle", schema_version: 1, pages: {}, video_pattern: "x" }), /missing attachment_pattern/);
  assert.throws(() => validateConfig({ platform: "Moodle", schema_version: 1, pages: {}, video_pattern: "x", attachment_pattern: "y" }), /missing moodle.course_state_method/);
  assert.throws(() => validateConfig({
    platform: "Moodle", schema_version: 1, pages: {}, video_pattern: "x", attachment_pattern: "y",
    moodle: { course_state_method: "x" },
    crawl: { delay_ms: 100 },
  }), /delay_ms must be >= 1500/);
  assert.doesNotThrow(() => validateConfig(validBaseConfig()));
});

test("versionGt compares semver correctly", () => {
  const h = harness();
  const { versionGt } = h.context;
  assert.equal(versionGt("1.0.0", "0.9.9"), 1);
  assert.equal(versionGt("0.9.9", "1.0.0"), -1);
  assert.equal(versionGt("1.0.0", "1.0.0"), 0);
  assert.equal(versionGt("1.1.0", "1.0.9"), 1);
  assert.equal(versionGt("0.2.0", "0.2.0"), 0);
});

test("checkForUpdate applies newer config", async () => {
  const h = harness();
  const { checkForUpdate, validateConfig } = h.context;

  h.context.fetchConfig = async () => validateConfig({
    ...validBaseConfig(), config_version: "0.3.0",
  });

  const result = await checkForUpdate();
  assert.equal(result.updated, true);
  assert.equal(result.config.config_version, "0.3.0");

  const stored = await h.chrome.storage.local.get("auto-update:config");
  assert.equal(stored["auto-update:config"].config.config_version, "0.3.0");
});

test("checkForUpdate skips when identical", async () => {
  const h = harness();
  const { checkForUpdate, validateConfig } = h.context;

  await h.chrome.storage.local.set({
    "auto-update:config": { version: "0.2.0", config: validateConfig(validBaseConfig()) },
  });

  h.context.fetchConfig = async () => validateConfig(validBaseConfig());

  const result = await checkForUpdate();
  assert.equal(result.updated, false);
  assert.equal(result.reason, "identical");
});

test("rollback restores previous config", async () => {
  const h = harness();
  const { rollback, validateConfig, checkForUpdate } = h.context;

  // Stored config is version 0.1.0
  const cfg = validateConfig({ ...validBaseConfig(), config_version: "0.1.0" });
  await h.chrome.storage.local.set({ "auto-update:config": { version: "0.1.0", config: cfg } });

  // Fetch returns version 0.2.0 (newer, different content)
  h.context.fetchConfig = async () => validateConfig({
    ...cfg, config_version: "0.2.0",
  });
  await checkForUpdate();

  // Verify current is 0.2.0
  let stored = await h.chrome.storage.local.get("auto-update:config");
  assert.equal(stored["auto-update:config"].version, "0.2.0");

  // Rollback restores 0.1.0
  await rollback();
  stored = await h.chrome.storage.local.get("auto-update:config");
  assert.equal(stored["auto-update:config"].version, "0.1.0");
});
