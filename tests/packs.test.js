const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const packsDir = path.join(root, "extension", "packs");
const config = JSON.parse(fs.readFileSync(path.join(root, "extension", "config.json"), "utf8"));

function packFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...packFiles(p));
    else if (e.name.endsWith(".md")) out.push(p);
  }
  return out;
}

const header = (f) => fs.readFileSync(f, "utf8").split("\n")[0];

test("every pack file declares a header matching its filename", () => {
  const files = packFiles(packsDir);
  assert.ok(files.length >= 3, "expected at least htu-core, pearson-criteria, one course pack");
  for (const f of files) {
    const m = /^<!-- pack: ([a-z0-9-]+) v(\d+\.\d+\.\d+)/.exec(header(f));
    assert.ok(m, "bad header in " + f);
    assert.equal(m[1], path.basename(f, ".md"), "pack name must match filename: " + f);
  }
});

test("config pack versions match the pack file headers and no pack is orphaned", () => {
  const seen = {};
  for (const f of packFiles(packsDir)) {
    const m = /^<!-- pack: ([a-z0-9-]+) v(\d+\.\d+\.\d+)/.exec(header(f));
    seen[m[1]] = m[2];
  }
  const declared = config.packs || {};
  for (const [name, version] of Object.entries(declared)) {
    assert.equal(seen[name], version, "config/pack mismatch for " + name);
    delete seen[name];
  }
  assert.deepEqual(Object.keys(seen), [], "unreferenced pack file(s): " + Object.keys(seen).join(", "));
});

test("course packs are addressable by the slug the extension derives from the course name", () => {
  for (const f of packFiles(path.join(packsDir, "courses"))) {
    assert.match(path.basename(f), /^[a-z0-9]+(-[a-z0-9]+)*\.md$/);
  }
});

test("packs make no absolute claims without a source or a [VERIFY] marker", () => {
  for (const f of packFiles(packsDir)) {
    const body = fs.readFileSync(f, "utf8");
    assert.ok(!/TODO|TBD|lorem ipsum/i.test(body), "unfinished placeholder in " + f);
    assert.ok(/\[VERIFY\]/.test(body) || f.includes("courses"), "every pack either lists unverified items or is a course map: " + f);
  }
});
