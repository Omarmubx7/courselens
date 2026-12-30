const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", "extension", f), "utf8");
function page(body) {
  const w = new JSDOM("<title>A page</title><body>" + body + "</body>", { url: "https://example.com/a", runScripts: "outside-only" }).window;
  w.eval(read("lib/html2md.js"));
  w.eval(read("content/page.js"));
  return w;
}
const LONG = "Routers forward packets between networks. ".repeat(10);

test("copy this page takes the article, not the menus, hidden text or typed values", () => {
  const w = page("<nav>Menu</nav><header>Logo</header><article><h1>Routing</h1><p>" + LONG + "</p><p hidden>secret</p><input value='typed'><textarea>draft</textarea></article><footer>Footer</footer>");
  const r = w.HTPage.read();
  assert.equal(r.title, "A page");
  assert.equal(r.url, "https://example.com/a");
  assert.match(r.markdown, /# Routing/);
  assert.doesNotMatch(r.markdown, /Menu|Logo|Footer|secret|typed|draft/);
});

test("copy this page takes only the selection when the student selected something", () => {
  const w = page("<p id='a'>Only this line.</p><p>Not this.</p>");
  w.getSelection().selectAllChildren(w.document.getElementById("a"));
  assert.equal(w.HTPage.read().markdown, "Only this line.");
});

test("a page with no article or main area is read from the body", () => {
  const w = page("<div><p>" + LONG + "</p></div><main>tiny</main>");
  assert.match(w.HTPage.read().markdown, /Routers forward packets/);
});

test("text the site hides with CSS is not copied", () => {
  const w = page("<style>.off{display:none}.ghost{visibility:hidden}</style><article><p>" + LONG + "</p><div class='off'>collapsed</div><p class='ghost'>invisible</p></article>");
  assert.doesNotMatch(w.HTPage.read().markdown, /collapsed|invisible/);
});
