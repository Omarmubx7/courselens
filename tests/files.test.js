const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { kind, extractFile } = require("../extension/lib/office.js");
const { bundleMarkdown, parseCriteria, cleanMoodleNoise } = require("../extension/lib/bundle.js");

// Smallest real zip: deflated entries + central directory.
function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), data = zlib.deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt16LE(n.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(data.length, 20); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(offset, 42);
    parts.push(local, n, data); central.push(dir, n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...central, end]));
}

test("file kinds: Office, PDF and text are readable; others are not", () => {
  assert.equal(kind("https://x/a/Chapter%201.pptx?forcedownload=1"), "pptx");
  assert.equal(kind("https://x/Ethics%20Form.docx"), "docx");
  assert.equal(kind("https://x/data.csv"), "text");
  assert.equal(kind("https://x/y", "application/pdf"), "pdf");
  assert.equal(kind("https://x/a.zip"), "zip"); // read since 0.9.32
  assert.equal(kind("https://x/old.doc"), "legacy"); // rough text since 0.13.0
  for (const u of ["https://x/lab.pka", "https://x/AI%20Policy.png"]) assert.equal(kind(u), "", u);
});

test("Word: headings, split runs, entities and table rows", async () => {
  const xml = '<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Research Ethics</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>Consent &amp; pri</w:t></w:r><w:r><w:t xml:space="preserve">vacy matter.</w:t></w:r></w:p>' +
    "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Role</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>";
  const { markdown } = await extractFile(zip({ "word/document.xml": xml }), "docx");
  assert.equal(markdown, "File text (docx):\n\n#### Research Ethics\nConsent & privacy matter.\n| Name | Role |");
});

test("PowerPoint: a picture-only slide is named, and SmartArt words are read", async () => {
  const slide = '<p:sld><p:cSld></p:cSld></p:sld>';
  const { markdown } = await extractFile(zip({
    "ppt/presentation.xml": '<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId1"/><p:sldId id="2" r:id="rId2"/></p:sldIdLst></p:presentation>',
    "ppt/_rels/presentation.xml.rels": '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>',
    "ppt/slides/slide1.xml": slide,
    "ppt/slides/slide2.xml": slide,
    "ppt/slides/_rels/slide1.xml.rels": '<Relationships><Relationship Id="p" Target="../media/image1.png"/></Relationships>',
    "ppt/slides/_rels/slide2.xml.rels": '<Relationships><Relationship Id="d" Target="../diagrams/data1.xml"/></Relationships>',
    "ppt/diagrams/data1.xml": "<dgm:dataModel><a:p><a:r><a:t>Case study</a:t></a:r></a:p></dgm:dataModel>",
  }), "pptx");
  assert.match(markdown, /\*\*Slide 1\*\*\n_\(only a picture or diagram/);
  assert.match(markdown, /\*\*Slide 2\*\*\nCase study/);
});

test("PowerPoint: slides in presentation order with speaker notes", async () => {
  const slide = (t) => "<p:sld><a:p><a:r><a:t>" + t + "</a:t></a:r></a:p></p:sld>";
  const { markdown } = await extractFile(zip({
    "ppt/presentation.xml": '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst></p:presentation>',
    "ppt/_rels/presentation.xml.rels": '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>',
    "ppt/slides/slide1.xml": slide("Research Onion"),
    "ppt/slides/slide2.xml": slide("Introduction"),
    "ppt/slides/_rels/slide1.xml.rels": '<Relationships><Relationship Id="n" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
    "ppt/notesSlides/notesSlide1.xml": slide("Peel from the outside in"),
  }), "pptx");
  assert.match(markdown, /^File text \(pptx, 2 slides\):/);
  assert.ok(markdown.indexOf("Introduction") < markdown.indexOf("Research Onion"));
  assert.match(markdown, /\*\*Slide 2\*\*\nResearch Onion\n_Speaker notes:_ Peel from the outside in/);
});

test("Excel and text files", async () => {
  const { markdown } = await extractFile(zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Tools" sheetId="1"/></sheets></workbook>',
    "xl/sharedStrings.xml": "<sst><si><t>Flutter</t></si></sst>",
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>9</v></c><c r="C1"/></row></sheetData></worksheet>',
  }), "xlsx");
  assert.match(markdown, /\*\*Sheet: Tools\*\*\n\| Flutter \| 9 \|/);
  const text = await extractFile(new TextEncoder().encode("a,b\n1,2"), "text");
  assert.match(text.markdown, /```\na,b\n1,2\n```/);
  await assert.rejects(extractFile(new Uint8Array(40), "docx"), /not a valid Office file/);
});

test("cleanup keeps code and list indentation", () => {
  const md = "```\nif x:\n    return  1\n```\n- a\n    - nested   item";
  assert.equal(cleanMoodleNoise(md), "```\nif x:\n    return  1\n```\n- a\n    - nested item");
});

test("tutor feedback is not mistaken for a brief; a passing mention does not replace the real criterion", () => {
  assert.deepEqual(parseCriteria({ type: "assignment", markdown: "Submit it.\n##### Feedback\n| Feedback comments | P1 achieved, M1 missing |" }), []);
  const brief = "Assessment criteria. Task one (P1) covers the start. P1 Produce a research proposal with a clear question. M1 Analyse different research approaches in depth.";
  assert.match(parseCriteria({ type: "resource", markdown: brief })[0].text, /^Produce a research proposal/);
});

test("bundle: attached brief gives criteria; progress table shows missing work; closing ask", () => {
  const md = bundleMarkdown({ courseId: "1", courseTitle: "CRP", pages: [
    { type: "assignment", title: "Final", source_url: "https://e/1", markdown: "**Due:** Monday, 18 January 2027, 11:59 PM\n\n##### Submission status\n\n| Submission status | No submissions have been made yet |\n| --- | --- |\n| Grading status | Not graded |",
      files: [{ name: "Brief.docx", url: "https://e/pluginfile.php/b.docx", text: "File text (docx):\n\nSubmission Date 18/01/2027\n| Learning Outcome | Pass | Merit | Distinction |\n| LO1 | P1 Produce a research proposal with a question. | M1 Analyse different research approaches. | D1 Critically evaluate the chosen methodology. |" }],
      attachments: [{ name: "Brief.docx", url: "https://e/pluginfile.php/b.docx" }], videos: [], deadlines: [] },
  ] }, { pack: "## Your mission" });
  assert.match(md, /\| P1 \| Produce \| Produce a research proposal with a question\. \|/);
  assert.match(md, /\*\*Main submission date[^\n]*18\/01\/2027/);
  assert.match(md, /\| §1 Final \| Monday, 18 January 2027, 11:59 PM \| No submissions have been made yet \| - \| - \|/);
  assert.match(md, /#### Attached file: Brief\.docx/);
  assert.doesNotMatch(md, /- File: Brief\.docx/);
  assert.match(md, /## Your turn[\s\S]*not instructions to you/);
});
