const test = require("node:test");
const assert = require("node:assert/strict");
const { load, makeDom, CFG } = require("./helpers");

const T = CFG.teams;
const CHANNEL_URL = "https://teams.microsoft.com/v2/";
const FILES_URL = "https://hatuniversity.sharepoint.com/sites/businessprocesssupport50fall27/_layouts/15/teamsfilebrowser.aspx";
const AT = "2026-12-11T20:00:00.000Z";
const plain = (v) => JSON.parse(JSON.stringify(v)); // objects from the jsdom window

function channel() {
  const { w } = load(CHANNEL_URL, "teams_channel.html", ["extension/content/teams.js"]);
  return { w, api: w.HTUTeams, doc: w.document };
}
function files() {
  const { w } = load(FILES_URL, "teams_files.html", ["extension/content/teams.js"]);
  return { w, api: w.HTUTeams, doc: w.document };
}

test("config: Teams hosts and selectors are in config, not in code", () => {
  assert.deepEqual(T.hosts, ["https://teams.microsoft.com/*", "https://teams.cloud.microsoft/*"]);
  assert.deepEqual(T.file_hosts, ["https://hatuniversity.sharepoint.com/*"]);
  assert.ok(T.post && T.body_prefix && T.files && T.files.row);
});

test("channel title gives the team and channel", () => {
  const { api, doc } = channel();
  assert.deepEqual(plain(api.channelFromTitle(doc.title, T)), { team: "Business Process Support-5-0-Fall/27", channel: "General" });
  assert.deepEqual(plain(api.channelFromTitle("My Team | General | Microsoft Teams", T)), { team: "My Team", channel: "General" });
  assert.equal(api.channelFromTitle("Chat | Microsoft Teams", T), null);
});

test("posts: author, time, body, bot cards, attachments and replies", () => {
  const { api, doc } = channel();
  const posts = api.parsePosts(doc, T, CHANNEL_URL);
  assert.equal(posts.length, 3);
  const [lab, guide, forecast] = posts;
  assert.equal(lab.author, "Assignments");
  assert.equal(lab.time, "Monday at 10:03 AM");
  assert.equal(lab.card, "Clustering Lab · Due Dec 7");
  assert.equal(lab.text, "");
  assert.equal(guide.author, "Person 1");
  assert.match(guide.text, /^Hello everyone,/);
  assert.match(guide.text, /1\. \*\*Data Generation:\*\*/);
  assert.deepEqual(plain(guide.attachments), ["Assignment_Guidelines.pdf"]);
  assert.equal(guide.replies.length, 1);
  assert.equal(guide.replies[0].time, "Monday at 3:10 PM");
  assert.match(guide.replies[0].text, /deadline for the practical part/);
  assert.doesNotMatch(guide.text, /Like reactions|Reply|View assignment/);
  assert.equal(forecast.card, "Forecasting Lab · Due Dec 10");
});

test("posts merge as the student scrolls (Teams only draws what is on screen)", () => {
  const { api } = channel();
  const a = [{ id: "3", text: "c" }, { id: "1", text: "a" }];
  const b = [{ id: "2", text: "b" }, { id: "3", text: "c edited" }];
  const merged = api.mergePosts(a, b);
  assert.deepEqual(plain(merged.map((p) => p.id)), ["1", "2", "3"]);
  assert.equal(merged[2].text, "c edited");
  assert.equal(api.mergePosts(merged, [], 2).length, 2, "keeps the newest when over the cap");
});

test("Shared tab: library title, folder path and file rows", () => {
  const { api, doc } = files();
  assert.deepEqual(plain(api.libraryFromTitle(doc.title, T.files)), { team: "Business Process Support-5-0-Fall/27", channel: "General" });
  const lib = api.parseFiles(doc, T.files);
  assert.deepEqual(plain(lib.folder), ["Documents", "General"]);
  assert.deepEqual(plain(lib.rows.map((r) => r.name)), [
    "Class Materials", "Busniess Process RQF.pdf", "Sec 5- Group 1.png", "Sec 5 -Group 2.png", "Section_5_Project_Assignments.xlsx",
  ]);
  assert.equal(lib.rows[0].type, "folder");
  assert.equal(lib.rows[1].type, "pdf");
  assert.match(lib.rows[1].modified, /^10\/5\/2026/);
  assert.match(lib.rows[1].by, /^Person \d+$/);
  assert.equal(lib.rows[4].type, "xlsx");
});

test("Markdown: front-matter, posts in order, replies, file table, study framing", () => {
  const c = channel();
  const f = files();
  const team = c.api.channelFromTitle(c.doc.title, T);
  const cap = Object.assign({}, team, { url: CHANNEL_URL, posts: c.api.parsePosts(c.doc, T, CHANNEL_URL) });
  const lib = Object.assign({}, f.api.libraryFromTitle(f.doc.title, T.files), f.api.parseFiles(f.doc, T.files));
  const md = c.api.teamMarkdown(cap, [lib], AT);
  assert.match(md, /^---\ntype: teams-channel\nsource_url: https:\/\/teams\.microsoft\.com\/v2\/\ncaptured_at: 2026-12-11T20:00:00\.000Z\nteam: "Business Process Support-5-0-Fall\/27"\nchannel: "General"\nposts: 3\nfiles: 5\nvideos: 0\ntranscripts: 0\n---/);
  assert.match(md, /# Teams: Business Process Support-5-0-Fall\/27 · General/);
  assert.match(md, /### Assignments · Monday at 10:03 AM\n\n\*\*Assignment:\*\* Clustering Lab · Due Dec 7/);
  assert.match(md, /#### ↳ Person 1 · Monday at 3:10 PM/);
  assert.match(md, /Attached: Assignment_Guidelines\.pdf/);
  assert.ok(md.indexOf("Clustering Lab") < md.indexOf("Forecasting Lab"), "oldest first");
  assert.match(md, /### Documents \/ General\n\n\| Name \| Type \| Modified \| By \|/);
  assert.match(md, /\| Class Materials \| folder \|/);
  assert.match(md, /only to study/);
  assert.doesNotMatch(md, /<\/?(div|span|time|button)/i);
});

test("Markdown with nothing captured tells the student what to open", () => {
  const { api } = channel();
  const md = api.teamMarkdown({ team: "T", channel: "General", posts: [] }, [], AT);
  assert.match(md, /No posts captured yet/);
  assert.match(md, /Open the channel's Shared tab once/);
});

test("samples carry no real names or ids", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  ["teams_channel.html", "teams_files.html"].forEach((f) => {
    const s = fs.readFileSync(path.join(__dirname, "..", "samples", f), "utf8");
    assert.doesNotMatch(s, /19:(?!team@)[A-Za-z0-9_-]+@thread/);
    assert.doesNotMatch(s, /hatuniversity/);
    assert.doesNotMatch(s, /[\w.+-]+@(?!example\.edu)[\w-]+\.[a-z]{2,}/i);
    (process.env.HTU_SCRUB_NAMES || "").split(";").filter(Boolean).forEach((n) => assert.ok(!s.toLowerCase().includes(n.trim().toLowerCase()), "name leaked in " + f));
  });
});

test("the live part stays off without the extension APIs (tests, other pages)", () => {
  const { w } = makeDom(CHANNEL_URL, "<html><head><title>x</title></head><body></body></html>", ["extension/content/teams.js"]);
  assert.equal(w.__htuTeamsLive, undefined);
});

// --- From the owner's paste: no empty bullets, no channel label in replies --
function postHtml(mid, author, time, body, extra) {
  return `<div data-tid="channel-pane-message" data-mid="${mid}">
    <div id="message-body-${mid}">
      <div data-tid="post-message-subheader"><span id="author-${mid}">${author}</span><time data-tid="timestamp" id="timestamp-${mid}" aria-label="${time}">${time}</time></div>
      <div id="content-${mid}" data-tid="message-body">${body}</div>
    </div>${extra || ""}</div>`;
}

test("paste fixes: assignment cards drop the button text and empty bullets; replies drop the channel label", () => {
  const html = `<html><head><title>Teams and Channels | BPS | General | Microsoft Teams</title></head><body>
    <div data-tid="message-pane-body">
      ${postHtml(1, "Assignments", "Monday at 10:03 AM", `<div data-tid="adaptive-card"><p>Clustering Lab</p><p>Due Dec 7</p><button>View assignment</button><ul><li></li></ul></div>`)}
      ${postHtml(2, "Person 1", "Monday at 2:58 PM", `<p>Read the guide.</p><p>See more</p>`,
        `<div data-tid="response-surface">${postHtml(3, "Person 2", "Monday at 3:10 PM", `<p>Thanks, got it.</p><p>General</p>`)}</div>`)}
    </div></body></html>`;
  const { w } = makeDom(CHANNEL_URL, html, ["extension/content/teams.js"]);
  const posts = w.HTUTeams.parsePosts(w.document, T, CHANNEL_URL, "General");
  const card = posts.find((p) => p.id === "1");
  assert.equal(card.card, "Clustering Lab · Due Dec 7");
  assert.doesNotMatch(JSON.stringify(posts), /View assignment/);
  assert.doesNotMatch(JSON.stringify(posts), /\\n-\\n|"-"/);
  const reply = posts.find((p) => p.id === "2").replies[0];
  assert.equal(reply.text, "Thanks, got it.");
});

// --- Full history: paced scroll up until no older post appears -------------
test("full history: scrolls up in paced steps, merges older posts, stops at the top", async () => {
  const shown = postHtml(300, "Person 3", "Week 3", "<p>Third post.</p>") + postHtml(400, "Person 4", "Week 4", "<p>Fourth post.</p>");
  const html = `<html><head><title>Teams and Channels | BPS | General | Microsoft Teams</title></head><body>
    <div id="pane" style="overflow-y: auto; height: 400px">${shown}</div></body></html>`;
  const { w } = makeDom(CHANNEL_URL, html, ["extension/content/teams.js"]);
  const box = w.document.getElementById("pane");
  box.scrollTop = 1000;
  // Older posts arrive one batch per paced step (the oldest is revealed last).
  const pendingRaw = [postHtml(200, "Person 2", "Week 2", "<p>Second post.</p>"), postHtml(100, "Person 1", "Week 1", "<p>First post.</p>")];
  let delays = 0;
  const sleepAndReveal = async () => {
    delays++;
    if (pendingRaw.length) box.insertAdjacentHTML("afterbegin", pendingRaw.shift());
  };
  const steps = [];
  const r = await w.HTUTeams.loadHistory(w.document, T, CHANNEL_URL, {
    delayMs: 0, maxSteps: 50, sleep: sleepAndReveal, onStep: (p, s) => steps.push(s),
  });
  assert.equal(r.stopped, "top");
  assert.deepEqual(plain(r.posts.map((p) => p.id)), ["100", "200", "300", "400"]);
  assert.ok(delays >= 2 && delays <= 6, "a few paced steps, not a flood: " + delays);
  assert.ok(steps.length >= 2, "progress reported per step");
});

test("full history: cancel stops the walk and keeps what was read", async () => {
  const html = `<html><head><title>Teams and Channels | BPS | General | Microsoft Teams</title></head><body>
    <div id="pane" style="overflow-y: auto; height: 400px">${postHtml(300, "P", "t", "<p>Only.</p>")}</div></body></html>`;
  const { w } = makeDom(CHANNEL_URL, html, ["extension/content/teams.js"]);
  w.document.getElementById("pane").scrollTop = 1000;
  let n = 0;
  const r = await w.HTUTeams.loadHistory(w.document, T, CHANNEL_URL, {
    delayMs: 0, sleep: async () => {}, shouldStop: () => ++n > 1,
  });
  assert.equal(r.stopped, "cancelled");
  assert.equal(r.posts.length, 1);
});

test("full history: with no scroll box it reads once and says so", async () => {
  const { w } = makeDom(CHANNEL_URL, `<html><head><title>T | G | Microsoft Teams</title></head><body>${postHtml(9, "P", "t", "<p>x</p>")}</body></html>`, ["extension/content/teams.js"]);
  const r = await w.HTUTeams.loadHistory(w.document, T, CHANNEL_URL, { delayMs: 0, sleep: async () => {} });
  assert.equal(r.stopped, "no-scroll-box");
  assert.equal(r.posts.length, 1);
});

// --- Auto-start uses the same rule as the course crawl ----------------------
test("auto-start rule is shared: a new team starts, a fresh capture does not, a new version does", () => {
  const R = require("../extension/lib/auto-rule.js");
  const now = Date.parse("2026-12-11T12:00:00Z");
  assert.equal(R.shouldAutoStart(null, true, 24, now), true);
  assert.equal(R.shouldAutoStart(null, false, 24, now), false, "switch off");
  assert.equal(R.shouldAutoStart({ status: "done", updatedAt: new Date(now - 3600e3).toISOString(), extVersion: "0.9.20" }, true, 24, now, "0.9.20"), false);
  assert.equal(R.shouldAutoStart({ status: "done", updatedAt: new Date(now - 3600e3).toISOString(), extVersion: "0.9.19" }, true, 24, now, "0.9.20"), true);
  assert.equal(R.shouldAutoStart({ status: "cancelled", updatedAt: new Date(now).toISOString() }, true, 24, now), false, "a cancelled walk is not resumed by itself");
  assert.equal(R.shouldAutoStart({ status: "running", updatedAt: new Date(now - 10 * 60e3).toISOString() }, true, 24, now), true, "an interrupted walk is resumed");
});

// --- From the second paste: stale posts, header "replies", attachment buttons ---
test("old stored posts are tidied when the file is built (they are not re-read)", () => {
  const { api } = channel();
  const stale = { team: "T", channel: "General", url: CHANNEL_URL, posts: [
    { id: "1", author: "Assignments", time: "Monday", card: "Lab 5 - Data Explorations Using PowerBI · Due Nov 9 · View assignment", text: "-", attachments: [], replies: [] },
    { id: "2", author: "Person 1", time: "Friday", card: "", text: "Please find the slots.", attachments: ["Sec 5 -Group 2.png", "Default Thumbnail Preview", "More actions", "Share", "Sec 5- Group 1.png"],
      replies: [
        { id: "3", author: "Person 1", time: "Saturday", card: "", text: "General", attachments: [], replies: [] },
        { id: "4", author: "Person 1", time: "Sunday", card: "", text: "General\n\nThe feedback takes place in my office.", attachments: [], replies: [] },
      ] },
  ] };
  const md = api.teamMarkdown(stale, [], AT);
  assert.match(md, /\*\*Assignment:\*\* Lab 5 - Data Explorations Using PowerBI · Due Nov 9\n/);
  assert.doesNotMatch(md, /View assignment/);
  assert.doesNotMatch(md, /^-$/m);
  assert.match(md, /Attached: Sec 5 -Group 2\.png, Sec 5- Group 1\.png\n/);
  assert.doesNotMatch(md, /More actions|Default Thumbnail|, Share(,|\n)/);
  assert.doesNotMatch(md, /Saturday/, "an empty header reply is not a reply");
  assert.match(md, /#### ↳ Person 1 · Sunday\n\nThe feedback takes place in my office\./);
  assert.doesNotMatch(md, /^General$/m);
});

test("live page: a thread's own header (channel label only) is not read as a reply", () => {
  const html = `<html><head><title>Teams and Channels | BPS | General | Microsoft Teams</title></head><body>
    ${postHtml(5, "Person 1", "Thursday, November 26, 2026 8:28 AM", "<p>Next Monday and Thursday are for feedback.</p>",
      `<div data-tid="response-surface">${postHtml(6, "Person 1", "Thursday, November 26, 2026 8:28 AM", "<p>General</p>")}</div>`)}
    </body></html>`;
  const { w } = makeDom(CHANNEL_URL, html, ["extension/content/teams.js"]);
  const [post] = w.HTUTeams.parsePosts(w.document, T, CHANNEL_URL, "General");
  assert.equal(post.replies.length, 0);
  assert.match(post.text, /feedback/);
});

test("attachments keep real file names only", () => {
  const html = `<html><head><title>T | General | Microsoft Teams</title></head><body>
    ${postHtml(7, "Person 1", "Friday", "<p>See files.</p>",
      `<div id="attachments-7"><div aria-label="Sec 5 -Group 2.png"></div><div aria-label="Default Thumbnail Preview"></div><button aria-label="More actions"></button><button aria-label="Share"></button><a title="notes.pdf">notes.pdf</a></div>`)}
    </body></html>`;
  const { w } = makeDom(CHANNEL_URL, html, ["extension/content/teams.js"]);
  const [post] = w.HTUTeams.parsePosts(w.document, T, CHANNEL_URL, "General");
  assert.deepEqual(plain(post.attachments), ["Sec 5 -Group 2.png", "notes.pdf"]);
});

// --- Background tab: Teams stops loading older posts, which is not "the top" ----
test("full history: a hidden (background) tab does not end the walk early; it keeps trying until the step limit", async () => {
  const html = `<html><head><title>Teams and Channels | BPS | General | Microsoft Teams</title></head><body>
    <div id="pane" style="overflow-y: auto; height: 400px">${postHtml(300, "P", "t", "<p>Only.</p>")}</div></body></html>`;
  const { w } = makeDom(CHANNEL_URL, html, ["extension/content/teams.js"]);
  const box = w.document.getElementById("pane");
  box.scrollTop = 0; // already at the top, nothing new arrives
  const visible = await w.HTUTeams.loadHistory(w.document, T, CHANNEL_URL, { delayMs: 0, sleep: async () => {}, maxSteps: 20 });
  assert.equal(visible.stopped, "top", "a visible tab with nothing new is the top");
  const hidden = await w.HTUTeams.loadHistory(w.document, T, CHANNEL_URL, { delayMs: 0, sleep: async () => {}, maxSteps: 20, isHidden: () => true });
  assert.equal(hidden.stopped, "max-steps", "a hidden tab cannot tell, so it does not stop early");
});

// --- A meeting recording shared in a post (real page: Networking, General) -------
// Recordings live in the lecturer's OneDrive, not in the team's files: they only
// show as a "file chiclet" in the post. Sample: samples/teams_net_channel.html.
const fsx = require("node:fs");
const NET = fsx.readFileSync(require("node:path").join(__dirname, "..", "samples", "teams_net_channel.html"), "utf8");

function netPosts() {
  const { w } = makeDom("https://teams.cloud.microsoft/", NET, ["extension/content/teams.js"]);
  return { w, posts: plain(w.HTUTeams.parsePosts(w.document, T, "https://teams.cloud.microsoft/", "General")) };
}

test("recording post: the .mp4 is found, marked as a video, with where it lives", () => {
  const { posts } = netPosts();
  assert.equal(posts.length, 5);
  const rec = posts.find((p) => p.id === "1796646161369");
  assert.deepEqual(rec.attachments, ["NW AB-20261207_143213-Meeting Recording.mp4"]);
  assert.equal(rec.files.length, 1);
  assert.equal(rec.files[0].video, true);
  assert.equal(rec.files[0].where, "personal > person_one_htu_edu_jo");
  assert.equal(rec.files[0].host, "hatuniversity-my.sharepoint.com");
  assert.match(rec.files[0].url, /^https:\/\//, "the link is kept locally for later");
});

test("recording post: ordinary attachments are no longer doubled with their link", () => {
  const { posts } = netPosts();
  assert.deepEqual(posts.find((p) => p.id === "1796633851453").attachments, ["lab7decc.pkt"]);
  assert.deepEqual(posts.find((p) => p.id === "1796575394395").attachments, ["Lab_OSPF_Updated_Topology.pdf"]);
  assert.ok(posts.find((p) => p.id === "1796633851453").files.every((f) => !f.video), "no file here is a video");
});

test("recording post: the study file lists the video by name and place, with no link", () => {
  const { w, posts } = netPosts();
  const md = w.HTUTeams.teamMarkdown({ team: "Networking", channel: "General", url: "https://teams.cloud.microsoft/", posts }, [], "2026-12-12T00:00:00Z", null);
  assert.match(md, /^videos: 1$/m);
  assert.match(md, /Attached: NW AB-20261207_143213-Meeting Recording\.mp4\n\nVideo: NW AB-20261207_143213-Meeting Recording\.mp4 \(personal > person_one_htu_edu_jo\) — not transcribed yet/);
  assert.doesNotMatch(md, /https?:\/\/(?!teams\.cloud\.microsoft)/, "no share link goes into the export");
});

test("old stored posts with the doubled 'name + link' attachment are tidied too", () => {
  const { w } = netPosts();
  const md = w.HTUTeams.teamMarkdown({ team: "T", channel: "General", posts: [
    { id: "9", author: "P", time: "t", text: "x", card: "", replies: [], attachments: ["a.pdf", "a.pdf\nhttps://x/Documents/General/a.pdf"] }] }, [], "2026-12-12T00:00:00Z", null);
  assert.match(md, /Attached: a\.pdf\n/);
  assert.doesNotMatch(md, /https:\/\/x/);
});

test("the recon samples hold no sign-in token, form or share link", () => {
  for (const f of ["teams_net_channel.html", "teams_channel.html", "teams_files.html"]) {
    const raw = fsx.readFileSync(require("node:path").join(__dirname, "..", "samples", f), "utf8");
    assert.doesNotMatch(raw, /eyJ[\w-]{10,}\.|access_token|<form|sharepoint\.com\/:v:/i, f);
  }
});

const TRANSCRIPT = { "NW AB-20261207_143213-Meeting Recording.mp4": { lines: ["[0:09] Salaam alaikum.", "[0:32] OSPF uses areas."], note: "", at: "2026-12-12T00:00:00Z" } };

test("recording post: the transcript is printed under the video and counted in the front-matter", () => {
  const { w, posts } = netPosts();
  const md = w.HTUTeams.teamMarkdown({ team: "Networking", channel: "General", url: "https://teams.cloud.microsoft/", posts }, [], "2026-12-12T00:00:00Z", null, TRANSCRIPT);
  assert.match(md, /^transcripts: 1$/m);
  assert.match(md, /Video: NW AB-20261207_143213-Meeting Recording\.mp4 \(personal > person_one_htu_edu_jo\) — transcript below/);
  assert.match(md, /\*\*Transcript\*\* \(made by Teams itself[^\n]*\n\n\[0:09\] Salaam alaikum\.\n\[0:32\] OSPF uses areas\./);
  assert.doesNotMatch(md, /not transcribed/);
  assert.doesNotMatch(md, /https?:\/\/(?!teams\.cloud\.microsoft)/, "still no share link in the export");
});

test("recording post: a recording that could not be read says why, not just \"yet\"", () => {
  const { w, posts } = netPosts();
  const md = w.HTUTeams.teamMarkdown({ team: "N", channel: "General", posts }, [], "2026-12-12T00:00:00Z", null,
    { "NW AB-20261207_143213-Meeting Recording.mp4": { lines: [], error: "The recording asked you to sign in first." } });
  assert.match(md, /not transcribed: The recording asked you to sign in first\./);
  assert.match(md, /^transcripts: 0$/m);
});

test("recordingsIn lists each recording once, with its link, and respects the limit", () => {
  const { w, posts } = netPosts();
  const list = w.HTUTeams.recordingsIn(posts, 6);
  assert.equal(list.length, 1);
  assert.match(list[0].url, /^https:\/\//);
  assert.deepEqual(w.HTUTeams.recordingsIn(posts, 0).length, 1, "a zero limit falls back to the default");
  assert.equal(w.HTUTeams.recordingsIn([], 6).length, 0);
});
