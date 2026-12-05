const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "extension", "lib", "html2md.js"), "utf8");

function convert(html, baseUrl = "") {
  const dom = new JSDOM("<div id=\"root\">" + html + "</div>", { url: "https://elearning.htu.edu.jo/mod/page/view.php?id=1", runScripts: "outside-only" });
  dom.window.eval(SRC);
  return dom.window.htmlToMd(dom.window.document.getElementById("root"), { baseUrl });
}

test("headings, emphasis, paragraphs", () => {
  const md = convert("<h2>Title</h2><p>Plain <strong>bold</strong> and <em>italic</em>.</p>");
  assert.match(md, /^## Title/m);
  assert.match(md, /\*\*bold\*\*/);
  assert.match(md, /\*italic\*/);
});

test("links resolve against base URL", () => {
  const md = convert('<p><a href="/mod/page/view.php?id=2">Next</a></p>', "https://elearning.htu.edu.jo/mod/page/view.php?id=1");
  assert.match(md, /\[Next\]\(https:\/\/elearning\.htu\.edu\.jo\/mod\/page\/view\.php\?id=2\)/);
});

test("anchor and javascript links stay as text", () => {
  assert.equal(convert('<p><a href="#top">Top</a></p>'), "Top");
  assert.equal(convert('<p><a href="javascript:void(0)">Click</a></p>'), "Click");
});

test("lists, ordered lists and nesting", () => {
  const md = convert("<ul><li>One</li><li>Two</li></ul><ol><li>First</li><li>Second</li></ol>");
  assert.match(md, /- One/);
  assert.match(md, /- Two/);
  assert.match(md, /1\. First/);
  assert.match(md, /2\. Second/);
});

test("tables become pipe tables", () => {
  const md = convert("<table><tr><th>Name</th><th>Grade</th></tr><tr><td>Quiz</td><td>80</td></tr></table>");
  assert.match(md, /\| Name \| Grade \|/);
  assert.match(md, /\| Quiz \| 80 \|/);
  assert.match(md, /\| --- \| --- \|/);
});

test("code blocks and inline code", () => {
  const md = convert("<pre><code>const x = 1;</code></pre><p>Use <code>npm test</code>.</p>");
  assert.match(md, /```\nconst x = 1;\n```/);
  assert.match(md, /`npm test`/);
});

test("images and blockquotes", () => {
  const md = convert('<p><img src="/pic.png" alt="Diagram"></p><blockquote><p>Quoted</p></blockquote>', "https://elearning.htu.edu.jo/a/b");
  assert.match(md, /!\[Diagram\]\(https:\/\/elearning\.htu\.edu\.jo\/pic\.png\)/);
  assert.match(md, /> Quoted/);
});

test("script/style/nav/iframe are skipped", () => {
  const md = convert("<script>alert(1)</script><style>p{}</style><nav>NAV</nav><iframe src='x'></iframe><p>Keep</p>");
  assert.equal(md, "Keep");
});

test("horizontal rule", () => {
  assert.equal(convert("<p>A</p><hr><p>B</p>"), "A\n\n---\n\nB");
});
