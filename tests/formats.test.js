// OpenDocument, RTF, HTML, EPUB and ZIP readers (lib/office.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { kind, extractFile } = require("../extension/lib/office");

// Minimal zip writer (deflate, CRC left 0: the reader does not check it).
function makeZip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  Object.entries(files).forEach(([name, content]) => {
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const data = zlib.deflateRawSync(raw);
    const n = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    centrals.push(central, n);
    offset += 30 + n.length + data.length;
  });
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

test("new kinds are recognised", () => {
  assert.equal(kind("a/Notes.odt"), "odf");
  assert.equal(kind("Slides.ODP"), "odf");
  assert.equal(kind("x.rtf"), "rtf");
  assert.equal(kind("book.epub"), "epub");
  assert.equal(kind("lab.zip"), "zip");
  assert.equal(kind("page.htm"), "html");
  assert.equal(kind("thing.pka"), "");
});

test("OpenDocument text keeps headings, paragraphs and tables", async () => {
  const xml = '<office:document-content><office:body><office:text>' +
    '<text:h text:outline-level="1">Research Onion</text:h>' +
    '<text:p>Six<text:s/>layers &amp; <text:span>one core</text:span>.</text:p>' +
    '<table:table><table:table-row><table:table-cell><text:p>Layer</text:p></table:table-cell><table:table-cell><text:p>Choice</text:p></table:table-cell></table:table-row></table:table>' +
    '</office:text></office:body></office:document-content>';
  const r = await extractFile(makeZip({ "mimetype": "application/vnd.oasis.opendocument.text", "content.xml": xml }), "odf");
  assert.match(r.markdown, /^File text \(odf\):/);
  assert.match(r.markdown, /#### Research Onion/);
  assert.match(r.markdown, /Six layers & one core\./);
  assert.match(r.markdown, /\| Layer \| Choice \|/);
});

test("RTF control words are dropped, text and accents kept", async () => {
  const rtf = "{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}\\f0\\fs24 Hello\\par Caf\\'e9 \\b bold\\b0\\par {\\*\\generator Word;}End}";
  const r = await extractFile(new TextEncoder().encode(rtf), "rtf");
  assert.match(r.markdown, /Hello\nCafé bold\nEnd/);
  assert.doesNotMatch(r.markdown, /Arial|generator|\\/);
});

test("HTML without a DOM: scripts gone, headings and lists kept", async () => {
  const html = "<html><head><title>x</title><script>alert(1)</script></head><body><h2>Intro</h2><p>Hi &amp; welcome</p><ul><li>One</li><li>Two</li></ul></body></html>";
  const r = await extractFile(new TextEncoder().encode(html), "html");
  assert.match(r.markdown, /#### Intro/);
  assert.match(r.markdown, /Hi & welcome/);
  assert.match(r.markdown, /- One\n- Two/);
  assert.doesNotMatch(r.markdown, /alert/);
});

test("EPUB chapters follow the spine order", async () => {
  const zip = makeZip({
    "META-INF/container.xml": '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
    "OEBPS/book.opf": '<package><manifest><item id="b" href="two.xhtml"/><item id="a" href="one.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    "OEBPS/one.xhtml": "<html><body><p>Chapter one</p></body></html>",
    "OEBPS/two.xhtml": "<html><body><p>Chapter two</p></body></html>",
  });
  const r = await extractFile(zip, "epub");
  assert.match(r.markdown, /2 chapters/);
  assert.ok(r.markdown.indexOf("Chapter one") < r.markdown.indexOf("Chapter two"));
});

test("ZIP lists its files and reads the readable ones", async () => {
  const zip = makeZip({
    "lab/readme.txt": "Run main.py first",
    "lab/main.py": "print('hi')",
    "lab/topology.pka": Buffer.from([1, 2, 3]),
    "__MACOSX/._readme.txt": "junk",
  });
  const r = await extractFile(zip, "zip");
  assert.match(r.markdown, /Contents: 3 files/);
  assert.match(r.markdown, /- lab\/topology\.pka/);
  assert.match(r.markdown, /Run main\.py first/);
  assert.match(r.markdown, /print\('hi'\)/);
  assert.doesNotMatch(r.markdown, /MACOSX/);
});
