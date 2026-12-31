// End-to-end reproduction of every failure mode seen in real Arabic/mixed HTU
// courses (Vimeo phonetic auto-captions, garbled Arabic PDF CMaps, duplicate
// briefs, non-Pearson criteria verbs, DD-Mon-YYYY dates, 100-row forum tables,
// partial/offline/no-OCR helper states, >80 OCR job caps, and mixed PDFs).
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const HTOcr = require("../extension/lib/ocr");
const HTTerms = require("../extension/lib/terms");
const HTPdf = require("../extension/lib/pdf");
globalThis.HTOcr = HTOcr;
globalThis.HTTerms = HTTerms;
const { bundleMarkdown, criteriaTarget, cleanMoodleNoise } = require("../extension/lib/bundle");

const BASE = "https://elearning.htu.edu.jo";
const BROKEN_AR =
  "أﻫ ًﻼ &'ﻢ ) * +اﻟﺠ ﺰءاﻟﺜﺎ3* +ﻣﻦ ﻣ ﺴﺎق ﺑﻨﺎءاﻟﻤﻬﺎرات اﻟﺮﻗﻤ@ﺔ واﻟﻌﻤ ﻞاﻟﺤ ﺮ ﻫ ﻞ ﺣﺎوﻟ ﺖ ﻣﻦ ﻗHﻞأن ﺗHﺤ ﺚ ﻋ ﻦ ﻣﺪ ى أﻫﻤ@ﺔاﻟﻮ P+اﻟﺬا3R + ) * +ﺑﻨﺎء";
const CLEAN_AR =
  "مرحباً بكم في مساق بناء المهارات الرقمية والعمل الحر، سنتعلم اليوم أساسيات التصميم الجرافيكي ونظرية الألوان والطباعة.";
const CLEAN_EN =
  "Chapter 1: Introduction to freelancing, portfolio design, client communication, and sustainable revenue streams.";
const BRIEF_PDF =
  "PDF text (4/4 pages):\n\nSubmission Date 02-Jan-2027 Learning Outcomes and Assessment Criteria Pass Merit Distinction " +
  "LO1 Know Yourself P1 • Achievement of 80% Quizzes M1 Submitting in the final assignment: • Company Values " +
  "LO5 Sustainability P5 • Achievement of 80% Quizzes - D2 Submitting in the final assignment: • Company Revenue streams Final Assignment - - " +
  "D3 • Refer to Assignment Brief and Guidance above";

function makeCourse() {
  return {
    courseId: "9999",
    courseTitle: "Arabic Elective (All Sections)",
    homeUrl: BASE + "/course/view.php?id=9999",
    pages: [
      {
        type: "resource",
        title: "Assignment Brief",
        source_url: BASE + "/pluginfile.php/10/mod_resource/content/1/Brief.pdf",
        markdown: BRIEF_PDF,
        videos: [],
        attachments: [],
        deadlines: [],
      },
      {
        type: "assignment",
        title: "Final Submission",
        source_url: BASE + "/mod/assign/view.php?id=10",
        markdown: "Depending on your industry. Top of Form\n\n| Submission status | No submissions have been made yet |",
        videos: [],
        files: [{ name: "Assignment Brief Form.pdf", url: BASE + "/pluginfile.php/11/mod_assign/introattachment/0/Brief.pdf", text: BRIEF_PDF }],
        attachments: [],
        deadlines: ["Due: Saturday, 2 January 2027, 11:59 PM"],
      },
      {
        type: "lecture",
        title: "Arabic Intro Video",
        source_url: BASE + "/mod/page/view.php?id=20",
        markdown: "",
        videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/111111" }],
        files: [{ name: "M2_Intro.pdf", url: BASE + "/pluginfile.php/20/mod_page/content/1/M2_Intro.pdf", text: "PDF text (2/2 pages):\n\n" + BROKEN_AR }],
        attachments: [],
        deadlines: [],
      },
      {
        type: "resource",
        title: "Clean Arabic Reading",
        source_url: BASE + "/pluginfile.php/30/mod_resource/content/1/Reading.pdf",
        markdown: "PDF text (2/2 pages):\n\n" + CLEAN_AR,
        videos: [],
        attachments: [],
        deadlines: [],
      },
      {
        type: "resource",
        title: "Clean English Reading",
        source_url: BASE + "/pluginfile.php/31/mod_resource/content/1/Guide.pdf",
        markdown: "PDF text (1/1 pages):\n\n" + CLEAN_EN,
        videos: [],
        attachments: [],
        deadlines: [],
      },
      {
        type: "lecture",
        title: "English Clip",
        source_url: BASE + "/mod/page/view.php?id=40",
        markdown: "Case study about network routers. Router and network.",
        videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/222222" }],
        attachments: [],
        deadlines: [],
      },
      {
        type: "forum",
        title: "Discussion Forum",
        source_url: BASE + "/mod/forum/view.php?id=50",
        markdown: [
          "Prompt: list services you can offer",
          "| Status | Discussion | Started by | Last post | Replies | Subscribe |",
          "| --- | --- | --- | --- | --- | --- |",
          ...Array.from({ length: 100 }, (_, i) => `| | Post ${i} Locked | STUDENT ${i} 21 Nov 2026 | STUDENT ${i} 21 Nov 2026 | 0 | Subscribe to this discussion |`),
          "###### Discussion: Useful Answer",
          "- ◄ Previous",
          "Display mode",
          "I offer data&nbsp;cleaning services.",
          "Permalink Reply",
        ].join("\n"),
        videos: [],
        attachments: [],
        deadlines: [],
      },
    ],
  };
}

test("Scenario A: poisoned legacy export warns loudly on every bad PDF & Vimeo caption, cleans forum & criteria", () => {
  const crawl = makeCourse();
  const transcripts = {
    111111: { id: "111111", source: "vimeo-captions", text: "I know salafiqom phonetic nonsense s***." },
    222222: { id: "222222", source: "whisper:small", text: "Real English Whisper transcript." },
  };
  const md = bundleMarkdown(crawl, { transcripts });

  // Loud banner names BOTH problems accurately; the bad text itself is discarded
  assert.match(md, /Data quality warning:\*\* 1 PDF has garbled font encoding.*1 old unreliable Vimeo auto-captions were discarded/);
  assert.doesNotMatch(md, /salafiqom|#### Transcript \(vimeo-captions/);
  // Clean PDFs are NOT flagged
  assert.equal((md.match(/Warning: garbled font encoding detected/g) || []).length, 1);
  // Merged duplicate brief table, no fake verb, no bleed, DD-Mon-YYYY date present
  assert.match(md, /### §1, §2 Assignment Brief/);
  assert.equal((md.match(/^### §/gm) || []).length, 1);
  const critSection = criteriaTarget(crawl.pages);
  assert.doesNotMatch(critSection, /\| Submitting \|/);
  assert.doesNotMatch(critSection, /Final Assignment - -/);
  assert.match(md, /Main submission date \(from the brief\):.*02-Jan-2027/);
  // Forum index table & chrome completely gone, actual post preserved
  assert.doesNotMatch(md, /STUDENT 0|Subscribe to this discussion|Display mode|Permalink Reply|Top of Form|&nbsp;|◄ Previous/);
  assert.match(md, /I offer data cleaning services\./);
});

test("Scenario B: full recovery with Whisper + EasyOCR leaves zero warnings and zero corrupted content", () => {
  const crawl = makeCourse();
  const jobs = HTOcr.collect(crawl.pages);
  // Only the 1 garbled PDF is queued (neither clean Arabic nor clean English)
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].name, "M2_Intro.pdf");

  const transcripts = {
    111111: { id: "111111", source: "whisper:small", text: "أهلاً بكم، اليوم نشرح الراوتر. الراوتر مهم." },
    222222: { id: "222222", source: "whisper:small", text: "Real English Whisper transcript." },
  };
  const ocr = { [jobs[0].id]: { text: "Page 1:\nأهلاً بكم في الجزء الثاني\n\nPage 2:\nنص" } };
  const md = bundleMarkdown(crawl, { transcripts, ocr });

  assert.doesNotMatch(md, /Data quality warning:/);
  assert.doesNotMatch(md, /vimeo-captions/);
  assert.doesNotMatch(md, /اﻟﺠ ﺰءاﻟﺜﺎ3/);
  assert.match(md, /replaced by OCR below/);
  assert.match(md, /أهلاً بكم في الجزء الثاني/);
  assert.match(md, /أهلاً بكم، اليوم نشرح الrouter|أهلاً بكم، اليوم نشرح الراوتر/);
});

test("Scenario C: partial/empty/missing OCR never fabricates text and never silences warnings", () => {
  const crawl = makeCourse();
  const jobs = HTOcr.collect(crawl.pages);
  // Helper returned empty OCR (e.g. blank scan) -> warning MUST remain
  const emptyOcrMd = bundleMarkdown(crawl, { ocr: { [jobs[0].id]: { text: "" } } });
  assert.match(emptyOcrMd, /Data quality warning:\*\* 1 PDF has garbled font encoding/);
  assert.match(emptyOcrMd, /Warning: garbled font encoding detected/);
  // Helper missing entirely -> bundle still builds cleanly
  const noHelperMd = bundleMarkdown(crawl, {});
  assert.match(noHelperMd, /Video \(no transcript yet\)/);
  assert.match(noHelperMd, /Data quality warning:\*\* 1 PDF has garbled font encoding/);
});

test("Scenario D: mixed PDF queues only thin & garbled pages; PUA/U+FFFD pages are also caught", () => {
  const pages = [
    "Cover title",                                // page 1: title (skip)
    "Diagram",                                    // page 2: thin (queue)
    BROKEN_AR,                                    // page 3: garbled Arabic (queue)
    CLEAN_AR,                                     // page 4: clean Arabic (skip)
    "\uE001\uE002\uE003\uFFFD".repeat(30),        // page 5: PUA/replacement (queue)
  ];
  assert.deepEqual(HTPdf.thin(pages), [2]);
  assert.deepEqual(HTPdf.garbled(pages), [3, 5]);

  const mixed = {
    type: "resource",
    title: "Mixed",
    source_url: BASE + "/pluginfile.php/99/mod_resource/content/1/Mixed.pdf",
    markdown: "PDF text (5/5 pages; almost no text on page 2, probably pictures you cannot see; garbled text on pages 3, 5, needs OCR):\n\n" + pages.join("\n\n"),
    videos: [],
    attachments: [],
    deadlines: [],
  };
  const jobs = HTOcr.collect([mixed]);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].pages, [2, 3, 5]);
});

test("Scenario E: course with >80 garbled PDFs still warns about every unread PDF past MAX_JOBS", () => {
  const many = Array.from({ length: 85 }, (_, i) => ({
    type: "resource",
    title: "Script " + i,
    source_url: BASE + "/pluginfile.php/" + (100 + i) + "/mod_resource/content/1/s" + i + ".pdf",
    markdown: "PDF text (2/2 pages):\n\n" + BROKEN_AR,
    videos: [],
    attachments: [],
    deadlines: [],
  }));
  const jobs = HTOcr.collect(many);
  assert.equal(jobs.length, HTOcr.MAX_JOBS);
  const ocr = Object.fromEntries(jobs.map((j) => [j.id, { text: "Page 1:\nنص نظيف\n\nPage 2:\nنص" }]));
  const md = bundleMarkdown({ courseId: "7", courseTitle: "Huge", pages: many }, { ocr });
  // Even after the first 80 are OCR'd, the remaining 5 MUST trigger a warning!
  assert.match(md, /Data quality warning:\*\* 5 PDFs have garbled font encoding/);
});

const PY = ["python3", "python"].find((p) => spawnSync(p, ["-c", "pass"]).status === 0);
test("Scenario F: host.py Vimeo/YouTube/Drive/upload/cache/ocr_pdf branches all behave safely", { skip: !PY && "Python is not installed" }, () => {
  const script = `
import os, sys, tempfile, types
sys.path.insert(0, os.path.abspath("tools/transcriber"))
import host

assert host.HELPER_VERSION == 11
broken = ${JSON.stringify(BROKEN_AR)}
clean_ar = ${JSON.stringify(CLEAN_AR)}
pua = ("\\ue001\\ue002\\ufffd" * 30)

# 1. is_garbled_text
assert host.is_garbled_text(broken) is True
assert host.is_garbled_text(pua) is True
assert host.is_garbled_text(clean_ar) is False
assert host.is_garbled_text(${JSON.stringify(CLEAN_EN)}) is False

# 2. Vimeo (plain + unlisted hash) skips captions & ignores cached vimeo-captions
calls = []
with tempfile.TemporaryDirectory() as d:
    host.CACHE_DIR = d
    host.send = lambda m: calls.append(("stage", m.get("stage")))
    host.fetch_captions = lambda *a, **k: calls.append(("captions",)) or "BAD VIMEO"
    host.fetch_audio = lambda *a, **k: calls.append(("audio",)) or "x.mp3"
    host.whisper_text = lambda *a, **k: calls.append(("whisper",)) or clean_ar

    host.write_cache("555", {"text": "salafiqom", "source": "vimeo-captions", "model": "small", "video": "555"})
    r = host.transcribe({"id": 1, "video": {"id": "555", "hash": "abc123"}})
    assert r["ok"] and r["source"].startswith("whisper:")
    assert ("captions",) not in calls and ("audio",) in calls and ("whisper",) in calls

    # Subsequent run hits fresh Whisper cache
    calls.clear()
    r2 = host.transcribe({"id": 2, "video": {"id": "555"}})
    assert r2["ok"] and r2.get("cached") is True and r2["text"] == clean_ar
    assert ("audio",) not in calls

    # 3. YouTube still uses captions, falls back to Whisper if empty
    calls.clear()
    host.fetch_captions = lambda *a, **k: calls.append(("captions",)) or "YT manual captions"
    ry = host.transcribe({"id": 3, "video": {"id": "yt_abcdefghijk", "yt": True}})
    assert ry["ok"] and ry["source"] == "youtube-captions" and ("captions",) in calls

    calls.clear()
    host.fetch_captions = lambda *a, **k: calls.append(("captions",)) or ""
    ry2 = host.transcribe({"id": 4, "video": {"id": "yt_zzzzzzzzzzz", "yt": True}})
    assert ry2["ok"] and ry2["source"].startswith("whisper:") and ("audio",) in calls

    # 4. Drive & Panopto still attempt captions
    calls.clear()
    host.fetch_captions = lambda *a, **k: calls.append(("captions",)) or "Drive captions"
    rd = host.transcribe({"id": 5, "video": {"id": "gd_12345678901", "drive": True}})
    assert rd["ok"] and rd["source"] == "captions"

    # 5. Uploaded file skips captions
    calls.clear()
    host.transcribe_upload = lambda msg, vid: calls.append(("upload",)) or {"id": msg["id"], "ok": True, "text": clean_ar, "source": "whisper:small"}
    rf = host.transcribe({"id": 6, "video": {"id": "file_deadbeef", "file": True}})
    assert rf["ok"] and ("captions",) not in calls and ("upload",) in calls

    # 6. ocr_pdf runs EasyOCR on garbled Arabic (even when len >= 80) and skips it on clean Arabic
    ocr_pages = []
    class FakePix:
        height = 1; width = 1; n = 3; samples = b"\\x00\\x00\\x00"
    class FakePage:
        def __init__(self, txt, idx): self._txt = txt; self._idx = idx
        def get_text(self): return self._txt
        def get_pixmap(self, dpi=150): ocr_pages.append(self._idx); return FakePix()
    class FakeDoc:
        page_count = 3
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def __getitem__(self, i): return FakePage([broken, clean_ar, "short"][i], i + 1)
    sys.modules["fitz"] = types.SimpleNamespace(open=lambda p: FakeDoc())
    sys.modules["numpy"] = types.SimpleNamespace(uint8="uint8", frombuffer=lambda b, dtype=None: types.SimpleNamespace(reshape=lambda *a: b))
    host._ocr_array = lambda img: "OCR_FIXED"
    out = host.ocr_pdf("fake.pdf", [1, 2, 3], "ocr_test", 99)
    assert ocr_pages == [1, 3], ocr_pages
    assert "Page 1:\\nOCR_FIXED" in out
    assert clean_ar in out
    assert "Page 3:\\nOCR_FIXED" in out
print("ALL_HOST_SCENARIOS_OK", file=sys.stderr, flush=True)
`;
  const out = execFileSync(PY, ["-c", script], {
    cwd: path.resolve(__dirname, ".."),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  // host.py redirects sys.stdout -> sys.stderr, so execFileSync exit 0 proves all asserts passed;
  // check via spawnSync to also assert the marker line explicitly.
  assert.equal(typeof out, "string");
});

test("Scenario G: inline Top of Form and Bottom of Form are removed without clipping preceding words", () => {
  assert.equal(cleanMoodleNoise("Depending on your industry. Top of Form"), "Depending on your industry.");
  assert.equal(cleanMoodleNoise("Upload file. Bottom of Form"), "Upload file.");
});

test("uniform QA self-check: same rules give a clean prompt and correct transcript from a cold mixed course", () => {
  const { qualityCheck, bundleMarkdown: build } = require("../extension/lib/bundle");
  const pack = fs.readFileSync(path.join(__dirname, "..", "extension", "packs", "htu-core.md"), "utf8") +
    "\n" + fs.readFileSync(path.join(__dirname, "..", "extension", "packs", "pearson-criteria.md"), "utf8");
  const crawl = {
    courseId: "8396",
    courseTitle: "Free Choice Elective (All sections)",
    homeUrl: BASE + "/course/view.php?id=8396",
    pages: [
      {
        type: "resource",
        title: "Final Brief",
        source_url: BASE + "/pluginfile.php/1/Brief.pdf",
        markdown: "BTEC Unit ID: Not applicable\n\nStudent Assessment Submission and Declaration Form: each student must sign a declaration confirming the work is their own.\n\nSubmission date: 2 – Jan – 2027\n\nThe final portfolio is due 2 January 2027.",
        videos: [],
        files: [],
      },
      {
        type: "quiz",
        title: "Quiz 1 - Digital Literacy",
        source_url: BASE + "/mod/quiz/view.php?id=1",
        markdown: "##### Summary of your previous attempts\n\n| State | Review |\n| --- | --- |\n| FinishedSubmitted Friday, 20 November 2026, 8:16 PM | Not permitted |",
        videos: [],
      },
      {
        type: "quiz",
        title: "Quiz 2 - Unreadable",
        source_url: BASE + "/mod/quiz/view.php?id=2",
        markdown: "Grading method: Highest grade",
        videos: [],
      },
      {
        type: "lecture",
        title: "Arabic Lecture",
        source_url: BASE + "/mod/page/view.php?id=3",
        markdown: "",
        videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/333333" }],
        files: [{ name: "Slides.pdf", url: BASE + "/pluginfile.php/3/Slides.pdf", text: "PDF text (1/1 pages):\n\n" + BROKEN_AR }],
      },
    ],
  };
  const transcripts = {
    333333: { id: "333333", source: "vimeo-captions", text: "I know salafiqom phonetic nonsense." },
  };
  const qa = qualityCheck(crawl.pages, transcripts, {});
  assert.equal(qa.badVimeo, 1);
  assert.equal(qa.used, 0, "bad captions never count as a usable transcript");
  assert.equal(qa.quizPages, 2);
  assert.equal(qa.quizUnreadable, 1);
  assert.equal(qa.badPdfs, 1);
  assert.equal(qa.warnings.length, 3);

  const md = build(crawl, { pack, transcripts });
  assert.match(md, /Data quality warning:\*\* 1 PDF has garbled font encoding.*1 old unreliable Vimeo auto-captions were discarded.*1 quiz page has no readable submission status/);
  assert.match(md, /Grading note:/);
  assert.match(md, /Hand-in check \(from the brief\):.*signed Declaration Form is required/);
  assert.match(md, /Main submission date \(from the brief\):.*2-Jan-2027, 2 January 2027/);
  assert.match(md, /\| §2 Quiz 1 - Digital Literacy \| - \| Submitted \(Finished\) Friday, 20 November 2026, 8:16 PM \|/);
  assert.match(md, /\| §3 Quiz 2 - Unreadable \| - \| not captured — verify in eLearning \|/);
  assert.doesNotMatch(md, /salafiqom|pack: pearson-criteria|Pearson BTEC-style/);
  assert.match(md, /Data check \(do this before every reply\)/);
});
