const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDom, CFG } = require("./helpers");

const SP = CFG.teams.sharepoint;
const SITE = "/sites/bps";
const AT = "2026-12-12T09:00:00.000Z";
const plain = (v) => JSON.parse(JSON.stringify(v));

function reader() {
  const { w } = makeDom("https://hatuniversity.sharepoint.com" + SITE + "/", "<html><head><title>x</title></head><body></body></html>",
    ["extension/lib/office.js", "extension/lib/filetext.js", "extension/content/teams.js"]);
  return w;
}

// A site shaped like the owner's real one (found with a read-only check).
const TREE = {
  [SITE + "/Shared Documents/General"]: { folders: [], files: [
    ["Section_5_Project_Assignments.xlsx", 14364], ["Sec 5- Group 1.png", 26094], ["Sec 5 -Group 2.png", 27261], ["Busniess Process RQF.pdf", 117856]] },
  [SITE + "/Class Materials"]: { folders: ["Forms"], files: [] },
  [SITE + "/Class Files"]: { folders: ["Forms", "Assignments"], files: [] },
  [SITE + "/Class Files/Assignments"]: { folders: ["Lab 3_ Introduction to power bi", "Lab 2 - Preprocessing"], files: [] },
  [SITE + "/Class Files/Assignments/Lab 3_ Introduction to power bi"]: { folders: [], files: [["Reading Data.pdf", 399929]] },
  [SITE + "/Class Files/Assignments/Lab 2 - Preprocessing"]: { folders: [], files: [["Lab 2 - Preprocessing.docx", 54396], ["bank_marketing_messy.csv", 4821148]] },
};
const LIBS = [
  ["Class Files", SITE + "/Class Files"], ["Class Materials", SITE + "/Class Materials"], ["Documents", SITE + "/Shared Documents"],
  ["Form Templates", SITE + "/FormServerTemplates"], ["Site Assets", SITE + "/SiteAssets"], ["Student Work", SITE + "/Student Work"], ["Style Library", SITE + "/Style Library"],
];

function fakeSite(extra) {
  const asked = [];
  const sleeps = [];
  const bytesAsked = [];
  const ctx = Object.assign({
    site: SITE, channel: "General", sp: SP,
    getJson: async (path) => {
      asked.push(path);
      if (path.includes("/_api/web/lists?")) return { value: LIBS.map(([Title, root]) => ({ Title, RootFolder: { ServerRelativeUrl: root } })) };
      const m = /GetFolderByServerRelativeUrl\('([^']*)'\)\/(Folders|Files)/.exec(path);
      const node = m && TREE[m[1].replace(/''/g, "'")];
      if (!node) throw new Error("HTTP 404");
      return { value: m[2] === "Folders"
        ? node.folders.map((n) => ({ Name: n, ServerRelativeUrl: m[1] + "/" + n }))
        : node.files.map(([n, len]) => ({ Name: n, ServerRelativeUrl: m[1] + "/" + n, Length: String(len), TimeLastModified: "2026-12-03T10:00:00Z" })) };
    },
    getBytes: async (url, range) => { bytesAsked.push([url, range]); return new Uint8Array([1, 2, 3]); },
    sleep: async (ms) => { sleeps.push(ms); },
    shouldStop: async () => false,
    fileText: async (b, name) => (/\.(pdf|docx|xlsx)$/i.test(name) ? { text: "TEXT OF " + name, note: "" } : /\.csv$/i.test(name) ? { text: "```\na,b\n1,2\n```", note: "" } : { text: "", note: "type not read" }),
  }, extra || {});
  return { ctx, asked, sleeps, bytesAsked };
}

test("config: only the allow-listed libraries are read; Student Work is never one of them", () => {
  assert.deepEqual(plain(SP.read_libraries), ["Class Files", "Class Materials"]);
  assert.ok(SP.skip_libraries.includes("Student Work"));
  assert.ok(SP.delay_ms >= 1500, "human pace");
});

test("walk: channel folder, class files and assignment files are read, nothing else is opened", async () => {
  const w = reader();
  const s = fakeSite();
  const r = await w.HTUTeams.walkSharePoint(s.ctx);
  const names = r.files.map((f) => f.folder.split("/").slice(-1)[0] + "/" + f.name);
  assert.equal(r.files.length, 7);
  assert.deepEqual(plain(r.files.map((f) => f.name)), [
    "Section_5_Project_Assignments.xlsx", "Sec 5- Group 1.png", "Sec 5 -Group 2.png", "Busniess Process RQF.pdf",
    "Reading Data.pdf", "Lab 2 - Preprocessing.docx", "bank_marketing_messy.csv",
  ]);
  assert.ok(names.includes("General/Busniess Process RQF.pdf"));
  // Student submissions and site plumbing are never even listed.
  const everything = s.asked.join("\n") + s.bytesAsked.map((b) => b[0]).join("\n");
  assert.doesNotMatch(everything, /Student Work|FormServerTemplates|SiteAssets|Style Library/);
  assert.doesNotMatch(everything, /\/Forms/, "Forms folders are skipped");
  // Text came from the readers; pictures were not downloaded.
  assert.equal(r.files.find((f) => f.name === "Busniess Process RQF.pdf").text, "TEXT OF Busniess Process RQF.pdf");
  const png = r.files.find((f) => f.name === "Sec 5- Group 1.png");
  assert.equal(png.note, "picture: not read");
  assert.ok(!s.bytesAsked.some((b) => /\.png$/.test(b[0])));
});

test("walk: a big CSV is fetched as its first bytes only", async () => {
  const w = reader();
  const s = fakeSite();
  await w.HTUTeams.walkSharePoint(s.ctx);
  const csv = s.bytesAsked.find((b) => /\.csv$/.test(b[0]));
  assert.equal(csv[1], "bytes=0-" + (SP.csv_bytes - 1));
  assert.ok(s.bytesAsked.filter((b) => !/\.csv$/.test(b[0])).every((b) => !b[1]), "other files are read whole");
});

test("walk: paced - every request waits the configured delay", async () => {
  const w = reader();
  const s = fakeSite();
  await w.HTUTeams.walkSharePoint(s.ctx);
  assert.ok(s.sleeps.length >= s.asked.length - 1, "a pause before each listing");
  assert.ok(s.sleeps.every((ms) => ms === SP.delay_ms));
});

test("walk: stops when cancelled, and says so", async () => {
  const w = reader();
  let n = 0;
  const s = fakeSite({ shouldStop: async () => ++n > 4 });
  const r = await w.HTUTeams.walkSharePoint(s.ctx);
  assert.equal(r.stopped, true);
  assert.ok(r.files.length < 7);
  assert.match(r.notes.join(" "), /Stopped before every file was read/);
});

test("walk: stops at the file limit with a note; a missing folder is a note, not a crash", async () => {
  const w = reader();
  const s = fakeSite({ sp: Object.assign({}, SP, { max_files: 3 }) });
  const r = await w.HTUTeams.walkSharePoint(s.ctx);
  assert.equal(r.files.length, 3);
  assert.match(r.notes.join(" "), /limit of 3 files/);
  const lost = fakeSite({ channel: "Nope" });
  const r2 = await w.HTUTeams.walkSharePoint(lost.ctx);
  assert.match(r2.notes.join(" "), /Could not open Shared Documents\/Nope: HTTP 404/);
  assert.equal(r2.files.length, 3, "the class-files library is still read");
});

test("walk: a file that fails to download is listed with the reason, the rest go on", async () => {
  const w = reader();
  const s = fakeSite({ getBytes: async (url) => { if (/Reading Data/.test(url)) throw new Error("HTTP 403"); return new Uint8Array([1]); } });
  const r = await w.HTUTeams.walkSharePoint(s.ctx);
  assert.match(r.files.find((f) => f.name === "Reading Data.pdf").note, /could not be downloaded: HTTP 403/);
  assert.equal(r.files.length, 7);
});

test("assignment cards point at the folder with their files", async () => {
  const w = reader();
  const s = fakeSite();
  const docs = await w.HTUTeams.walkSharePoint(s.ctx);
  const t = w.HTUTeams;
  assert.equal(t.folderOfCard("Lab 2 - Preprocessing · Due Nov 2", docs), "Class Files/Assignments/Lab 2 - Preprocessing");
  assert.equal(t.folderOfCard("Lab 3: Introduction to power bi · Due Nov 9", docs), "Class Files/Assignments/Lab 3_ Introduction to power bi");
  assert.equal(t.folderOfCard("Clustering Lab · Due Dec 7", docs), "");
  const cap = { team: "BPS", channel: "General", url: "https://teams.cloud.microsoft/", posts: [
    { id: "1", author: "Assignments", time: "Monday", card: "Lab 2 - Preprocessing · Due Nov 2", text: "", attachments: [], replies: [] }] };
  const md = t.teamMarkdown(cap, [], AT, Object.assign({}, docs));
  assert.match(md, /\*\*Assignment:\*\* Lab 2 - Preprocessing · Due Nov 2\n\nFiles for this assignment are in \*\*Class Files \/ Assignments \/ Lab 2 - Preprocessing\*\*/);
  assert.match(md, /^files: 7$/m);
  assert.match(md, /### Class Files \/ Assignments \/ Lab 2 - Preprocessing\n\n#### Lab 2 - Preprocessing\.docx \(53 KB, modified 2026-12-03\)\n\nTEXT OF Lab 2 - Preprocessing\.docx/);
  assert.match(md, /#### Sec 5- Group 1\.png \(25 KB[^)]*\)\n\n_picture: not read_/);
  assert.doesNotMatch(md, /not read yet: open them in Teams/);
});

test("the old UI file table is still used when the folder walk has not run", () => {
  const w = reader();
  const lib = { folder: ["Documents", "General"], rows: [{ name: "a.pdf", type: "pdf", modified: "Oct 5", by: "P" }] };
  const md = w.HTUTeams.teamMarkdown({ team: "T", channel: "General", posts: [] }, [lib], AT, null);
  assert.match(md, /\| a\.pdf \| pdf \|/);
});

// --- The file text helper ---------------------------------------------------
function helper() { return reader().HTFileText; }

test("file text: videos and pictures are named, never downloaded or guessed", async () => {
  const h = helper();
  assert.equal(h.kindOf("lecture.mp4"), "video");
  assert.equal(h.kindOf("a.PNG"), "picture");
  assert.equal(h.kindOf("notes.pdf"), "pdf");
  assert.equal(h.kindOf("data.xlsx"), "xlsx");
  assert.equal(h.kindOf("mystery.bin"), "");
  assert.deepEqual(plain(await h.fileText(new Uint8Array(1), "talk.mp4")), { text: "", note: "video: not transcribed yet" });
  assert.deepEqual(plain(await h.fileText(new Uint8Array(1), "x.png")), { text: "", note: "picture: not read" });
});

test("file text: a CSV keeps the header and first rows and says what was cut", async () => {
  const h = helper();
  const csv = "id,name\n" + Array.from({ length: 100 }, (_, i) => i + ",n" + i).join("\n");
  const r = await h.fileText(new TextEncoder().encode(csv), "big.csv", { csvRows: 5 });
  assert.match(r.text, /id,name\n0,n0\n1,n1/);
  assert.doesNotMatch(r.text, /n50/);
  assert.match(r.text, /first 5 rows/);
});

test("file text: PDFs go through the PDF reader, with its page counts", async () => {
  const h = helper();
  const r = await h.fileText(new Uint8Array(1), "brief.pdf", { extractPdf: async () => ({ markdown: "Pass criteria", pages: 2, pageCount: 3, truncated: false, thinPages: [3] }) });
  assert.match(r.text, /^PDF text \(2\/3 pages; almost no text on page 3, probably pictures you cannot see\):\n\nPass criteria/);
  const bad = await h.fileText(new Uint8Array(1), "brief.pdf", { extractPdf: async () => { throw new Error("boom"); } });
  assert.match(bad.note, /text extraction failed: boom/);
});

test("file text: long text is cut at the limit", async () => {
  const h = helper();
  const r = await h.fileText(null, "x.docx", { textChars: 20, extractFile: async () => ({ markdown: "w".repeat(100) }) });
  assert.match(r.text, /^w{20}\n\n_\(cut at 20 characters\)_/);
});

// --- Progress numbers shown on the card, badge and popup ----------------------
test("progress: one percent for the whole capture, never backwards, exact while reading files", () => {
  const { progressOf, detailOf } = reader().HTUTeams;
  const hist = [0, 1, 5, 20, 200].map((steps) => progressOf({ phase: "history", steps }));
  assert.deepEqual(hist, hist.slice().sort((a, b) => a - b));
  assert.ok(hist.every((p) => p < 40), "history stays under 40 % until it ends");
  const list = [0, 3, 80].map((found) => progressOf({ phase: "list", found }));
  assert.ok(list[0] === 40 && list.every((p) => p >= 40 && p < 45));
  assert.equal(progressOf({ phase: "read", done: 0, total: 10 }), 45);
  assert.equal(progressOf({ phase: "read", done: 5, total: 10 }), 73);
  assert.equal(progressOf({ phase: "read", done: 10, total: 10 }), 99, "100 only when everything is finished");
  assert.equal(progressOf({ phase: "read", done: 0, total: 0 }), 45, "no files is not a division by zero");
  assert.equal(progressOf({ phase: "end" }), 100);
  assert.equal(detailOf({ phase: "history", posts: 1 }), "Channel history: 1 post so far");
  assert.equal(detailOf({ phase: "history", posts: 42 }), "Channel history: 42 posts so far");
  assert.equal(detailOf({ phase: "list", found: 0 }), "Listing shared files");
  assert.equal(detailOf({ phase: "list", found: 9 }), "Listing shared files: 9 found");
  assert.equal(detailOf({ phase: "read", done: 0, total: 6 }), "File 1 of 6");
});

test("walk: reports listing, then a real total while reading, and keeps unread files when stopped", async () => {
  const w = reader();
  const s = fakeSite();
  const seen = [];
  s.ctx.onProgress = (p) => seen.push(Object.assign({}, p));
  const r = await w.HTUTeams.walkSharePoint(s.ctx);
  const lists = seen.filter((p) => p.phase === "list").map((p) => p.found);
  assert.deepEqual(lists, lists.slice().sort((a, b) => a - b));
  assert.equal(lists[lists.length - 1], 7);
  const reads = seen.filter((p) => p.phase === "read");
  assert.equal(reads[0].done, 0);
  assert.ok(reads.every((p) => p.total === 7));
  assert.equal(reads[reads.length - 1].done, 7);
  assert.equal(r.files.length, 7);

  // Stop after listing: every listed file stays in the result, marked not read.
  let calls = 0;
  const s2 = fakeSite();
  let phase = "";
  s2.ctx.onProgress = (p) => { phase = p.phase; };
  s2.ctx.shouldStop = async () => phase === "read" && ++calls > 2;
  const r2 = await w.HTUTeams.walkSharePoint(s2.ctx);
  assert.equal(r2.files.length, 7);
  assert.ok(r2.files.some((f) => /not read: the capture was stopped/.test(f.note)));
  assert.equal(r2.stopped, true);
});

// --- A file that hangs must not freeze the capture --------------------------
test("walk: a file that takes too long is skipped with a note, the others are still read", async () => {
  const w = reader();
  const s = fakeSite({
    sp: Object.assign({}, SP, { file_timeout_ms: 30 }),
    fileText: async (b, name) => (/Reading Data/.test(name) ? new Promise(() => {}) : { text: "TEXT OF " + name, note: "" }),
  });
  const r = await w.HTUTeams.walkSharePoint(s.ctx);
  const slow = r.files.find((f) => f.name === "Reading Data.pdf");
  assert.match(slow.note, /skipped: took too long to read/);
  assert.equal(slow.text, undefined);
  assert.equal(r.files.find((f) => f.name === "Busniess Process RQF.pdf").text, "TEXT OF Busniess Process RQF.pdf");
  assert.equal(r.files.length, 7);
});

test("walk: names the file it is about to open (so a slow one is visible) and saves partial results", async () => {
  const w = reader();
  const s = fakeSite();
  const seen = [];
  s.ctx.onProgress = (p) => seen.push(Object.assign({}, p));
  let partial = 0;
  s.ctx.onPartial = async () => { partial++; };
  await w.HTUTeams.walkSharePoint(s.ctx);
  const named = seen.filter((p) => p.phase === "read" && p.current);
  assert.equal(named.length, 7);
  assert.equal(named[0].current, "Section_5_Project_Assignments.xlsx");
  assert.equal(named[0].size, 14364);
  assert.equal(partial, 0, "only every 8 files; this site has 7");
  const { detailOf } = w.HTUTeams;
  assert.equal(detailOf({ phase: "read", done: 11, total: 53, current: "GDSC HTU _ Ramadan Tech Hub _ UX Design .pptx", size: 13631488 }), "File 12 of 53: GDSC HTU _ Ramadan Tech Hub _ U… (13 MB)");
  assert.equal(detailOf({ phase: "read", done: 0, total: 6 }), "File 1 of 6");
});

test("config: heavy files are capped lower and every file has a time limit", () => {
  assert.ok(SP.max_bytes <= 10 * 1048576, "PDF/Office parsing runs on the page's thread");
  assert.ok(SP.file_timeout_ms >= 10000 && SP.file_timeout_ms <= 120000);
  assert.ok(SP.stall_ms > SP.file_timeout_ms, "the watchdog waits longer than one file may take");
});
