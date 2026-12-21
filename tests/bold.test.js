"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const { watch } = require("../extension/lib/bold.js");

test("the facts a student needs are bold, the sentence stays the same", async () => {
  const dom = new JSDOM('<p id="s"></p><button id="go"></button>');
  const d = dom.window.document;
  watch(d.body);
  const said = "Copied 6 of 11 weeks. Paste it (Ctrl+V). Not in it yet: the words of 2 videos.";
  d.getElementById("s").textContent = said;
  d.getElementById("go").textContent = "Save as a file";
  await new Promise((r) => dom.window.setTimeout(r, 10));
  assert.equal(d.getElementById("s").textContent, said);
  assert.deepEqual(Array.from(d.querySelectorAll("#s b")).map((b) => b.textContent), ["6 of 11 weeks", "Ctrl+V", "Not in it yet", "2 videos"]);
  assert.equal(d.querySelector("#go b"), null);
});
