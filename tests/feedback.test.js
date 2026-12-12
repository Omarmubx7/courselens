const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../feedback-worker/handler.mjs");
const post = (body, headers) => new Request("https://bridge.mubx.dev/api/feedback", {
  method: "POST", headers: Object.assign({ Origin: "https://bridge.mubx.dev" }, headers), body: typeof body === "string" ? body : JSON.stringify(body),
});
const env = { FEEDBACK_TO: "owner@example.com" };

test("a submission becomes one email with the Arabic text intact", async () => {
  const { handle, FROM } = await load();
  const sent = [];
  const res = await handle(post({ major: "CS", useful: "ممتاز", version: "0.9.30" }), env, async (...a) => sent.push(a));
  assert.equal(res.status, 200);
  const [from, to, raw] = sent[0];
  assert.equal(from, FROM);
  assert.equal(to, env.FEEDBACK_TO);
  const body = Buffer.from(raw.split("\r\n\r\n")[1], "base64").toString("utf8");
  assert.match(body, /useful: ممتاز/);
  assert.match(body, /version: 0\.9\.30/);
});

test("typed text cannot add email headers", async () => {
  const { handle } = await load();
  let raw = "";
  await handle(post({ want: "x\r\nBcc: someone@example.com" }), env, async (f, t, r) => { raw = r; });
  assert.doesNotMatch(raw, /Bcc:/);
});

test("empty, wrong-origin, oversized, bot and failed sends", async () => {
  const { handle } = await load();
  let sends = 0;
  const send = async () => { sends++; };
  assert.equal((await handle(post({ major: "CS" }), env, send)).status, 400);
  assert.equal((await handle(post({ want: "a" }, { Origin: "https://evil.example" }), env, send)).status, 403);
  assert.equal((await handle(post("x".repeat(20001)), env, send)).status, 413);
  assert.equal((await handle(post("not json"), env, send)).status, 400);
  assert.equal((await handle(post({ want: "a", website: "spam" }), env, send)).status, 200);
  assert.equal(sends, 0);
  const res = await handle(post({ want: "a" }), env, async () => { throw new Error("down"); });
  assert.equal(res.status, 502);
});

test("too many messages from one address are refused", async () => {
  const { handle } = await load();
  const res = await handle(post({ want: "a" }), Object.assign({ LIMIT: { limit: async () => ({ success: false }) } }, env), async () => {});
  assert.equal(res.status, 429);
});
