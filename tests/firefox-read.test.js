// Firefox: a file read refused by a security wrapper goes to the background page.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

function freshFileText(runtimeUrl, sent) {
  globalThis.chrome = {
    runtime: {
      getURL: () => runtimeUrl,
      sendMessage: async (msg) => { sent.push(msg); return { markdown: "from background", pages: 1, pageCount: 1 }; },
    },
  };
  globalThis.HTPdf = { extractPdf: async () => { throw new Error('Permission denied to access property "autoAllocateChunkSize"'); } };
  globalThis.HTFiles = {
    kind: (n) => (/\.docx$/.test(n) ? "docx" : ""),
    extractFile: async () => { throw new Error('Permission denied to access property "constructor"'); },
  };
  const file = path.join(__dirname, "../extension/lib/filetext.js");
  delete require.cache[require.resolve(file)];
  return require(file);
}

test.afterEach(() => { delete globalThis.chrome; delete globalThis.HTPdf; delete globalThis.HTFiles; });

test("moz-extension address means Firefox even without content.fetch", () => {
  const ft = freshFileText("moz-extension://abc/", []);
  assert.equal(ft.IS_FIREFOX, true);
});

test("chrome-extension address is not Firefox", () => {
  const ft = freshFileText("chrome-extension://abc/", []);
  assert.equal(ft.IS_FIREFOX, false);
});

test("a refused PDF read retries in the background", async () => {
  const sent = [];
  const ft = freshFileText("chrome-extension://abc/", sent);
  const r = await ft.fileText(new Uint8Array([1, 2, 3]), "Brief.pdf");
  assert.match(r.text, /from background/);
  assert.equal(sent[0].action, "fileExtract");
  assert.equal(sent[0].kind, "pdf");
});

test("a refused Word read retries in the background with its kind", async () => {
  const sent = [];
  const ft = freshFileText("chrome-extension://abc/", sent);
  const r = await ft.fileText(new Uint8Array([1, 2, 3]), "Form.docx");
  assert.match(r.text, /from background/);
  assert.equal(sent[0].kind, "docx");
});
