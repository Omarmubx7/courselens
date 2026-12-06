// Auto-update for selector/pack config (Phase 5).
// Fetches updates/config.json from a static host on a schedule, validates
// schema_version, version-gates against the bundled config, applies selector
// and pack overrides, and rolls back on failure. Data only - no remote code.
//
// Usage (from service worker or popup):
//   importScripts("lib/auto-update.js");  // service worker
//   AutoUpdate.init({ checkIntervalMs, onUpdate, onError });
//
// The fetched config replaces the bundled extension/config.json values used by
// content scripts. The previous config is kept in chrome.storage.local so it
// can be restored on rollback.

const CONFIG_URL = (globalThis.HT_AUTO_UPDATE_URL) ||
  (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL
    ? chrome.runtime.getURL("updates/config.json")
    : "updates/config.json");
const STORAGE_KEY = "auto-update:config";
const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

let timer = null;
let current = null; // { version, config }
let previous = null; // config before the last applied update, for rollback

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// Deep-compare two values.
function equal(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a !== typeof b) return false;
  if (typeof a === "object") {
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => equal(a[k], b[k]));
  }
  return false;
}

// Deep-clone a JSON-serializable value.
function clone(v) { return JSON.parse(JSON.stringify(v)); }

// Validate that the fetched config has the expected shape.
function validateConfig(cfg) {
  if (!cfg || typeof cfg !== "object") throw new Error("config is not an object");
  if (!cfg.platform) throw new Error("missing platform");
  if (cfg.schema_version != 1) throw new Error("unsupported schema_version: " + cfg.schema_version);
  if (!cfg.pages || typeof cfg.pages !== "object") throw new Error("missing pages");
  if (!cfg.video_pattern || typeof cfg.video_pattern !== "string") throw new Error("missing video_pattern");
  if (!cfg.attachment_pattern || typeof cfg.attachment_pattern !== "string") throw new Error("missing attachment_pattern");
  if (!cfg.moodle || !cfg.moodle.course_state_method) throw new Error("missing moodle.course_state_method");
  if (!cfg.crawl || !cfg.crawl.delay_ms || cfg.crawl.delay_ms < 1500) {
    throw new Error("crawl.delay_ms must be >= 1500");
  }
  return cfg;
}

// Compare semantic versions "X.Y.Z". Returns >0 if a > b.
function versionGt(a, b) {
  const pa = (a || "0.0.0").split(".").map(Number);
  const pb = (b || "0.0.0").split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

async function fetchConfig() {
  const res = await fetch(CONFIG_URL, { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status + " fetching config");
  const cfg = await res.json();
  return validateConfig(cfg);
}

async function loadStored() {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    return data[STORAGE_KEY] || null;
  } catch (e) {
    return null;
  }
}

async function store(cfg) {
  await chrome.storage.local.set({ [STORAGE_KEY]: cfg });
  current = cfg;
}

async function applyConfig(cfg) {
  // Persist so content scripts can read it on next load. Content scripts
  // load config.json from the extension bundle; we write the fetched config
  // back to storage and signal content scripts via a storage change.
  await store(cfg);
  return cfg;
}

async function rollback() {
  // Roll back to the config before the last applied update.
  if (previous) {
    await store(previous);
    current = previous;
    previous = null;
  } else {
    await chrome.storage.local.remove(STORAGE_KEY);
    current = null;
  }
}

async function checkForUpdate() {
  try {
    const fetched = await fetchConfig();
    const stored = await loadStored();
    const active = stored || clone(current) || null;

    // Version gate: only apply if newer than what we have.
    const currentVersion = active ? active.config_version : "0.0.0";
    if (versionGt(fetched.config_version, currentVersion) <= 0) {
      return { updated: false, reason: "not newer" };
    }

    // If identical content, skip even if version string differs.
    if (active && equal(active.config, fetched)) {
      return { updated: false, reason: "identical" };
    }

    // Apply the new config (keep previous for rollback).
    previous = active ? clone(active) : null;
    await applyConfig({ version: fetched.config_version, config: fetched });
    return { updated: true, config: fetched, previous };
  } catch (e) {
    await rollback();
    throw e;
  }
}

function init({ checkIntervalMs = DEFAULT_INTERVAL_MS, onUpdate, onError } = {}) {
  // Run an initial check immediately, then on a timer.
  (async () => {
    try {
      const result = await checkForUpdate();
      if (result.updated && onUpdate) onUpdate(result);
    } catch (e) {
      if (onError) onError(e);
    }

    if (typeof setInterval !== "undefined") {
      timer = setInterval(async () => {
        try {
          const result = await checkForUpdate();
          if (result.updated && onUpdate) onUpdate(result);
        } catch (e) {
          if (onError) onError(e);
        }
      }, checkIntervalMs);
    }
  })();
}

function stop() {
  if (timer) { clearInterval(timer); timer = null; }
}

const AutoUpdate = { init, stop, checkForUpdate, fetchConfig, validateConfig, versionGt, rollback };
globalThis.AutoUpdate = AutoUpdate;
if (typeof module !== "undefined" && module.exports) module.exports = AutoUpdate;
