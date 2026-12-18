// Turns one feedback form submission into one email. Pure (no Cloudflare imports)
// so `npm test` can run it. Nothing is stored.
import { htmlEmail, textEmail } from "./email.mjs";

export const FIELDS = ["major", "rating", "useful", "broken", "want", "version"];
const MAX_BODY = 20000;
const MAX_FIELD = 4000;
export const ORIGINS = ["https://courselens.mubx.dev", "https://bridge.mubx.dev"]; // old host stays until the redirect is retired
export const ORIGIN = ORIGINS[0];
export const FROM = "feedback@mubx.dev";

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const base64 = (text) => {
  let bin = "";
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/.{76}/g, "$&\r\n");
};

const part = (type, body, boundary) => ["--" + boundary, "Content-Type: " + type + "; charset=utf-8", "Content-Transfer-Encoding: base64", "", base64(body)].join("\r\n");

// Typed text never goes into a header: the subject only gets the rating's digit.
export function mime(to, values, id) {
  const boundary = "b-" + id;
  const rating = (/^[1-5]/.exec(values.rating || "") || [""])[0];
  return [
    "From: CourseLens <" + FROM + ">",
    "To: " + to,
    "Subject: CourseLens feedback" + (rating ? " (" + rating + "/5)" : ""),
    "Date: " + new Date().toUTCString(),
    "Message-ID: <" + id + "@mubx.dev>",
    "MIME-Version: 1.0",
    'Content-Type: multipart/alternative; boundary="' + boundary + '"',
    "",
    part("text/plain", textEmail(values), boundary),
    part("text/html", htmlEmail(values), boundary),
    "--" + boundary + "--",
    "",
  ].join("\r\n");
}

export async function handle(request, env, send) {
  if (request.method !== "POST") return reply(405, { ok: false, error: "POST only" });
  const origin = request.headers.get("Origin");
  if (origin && !ORIGINS.includes(origin)) return reply(403, { ok: false, error: "Wrong origin" });
  if (env.LIMIT) {
    const { success } = await env.LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
    if (!success) return reply(429, { ok: false, error: "Too many messages. Wait a minute." });
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply(413, { ok: false, error: "Too long" });
  let data;
  try { data = JSON.parse(raw); } catch (e) { data = null; }
  if (!data || typeof data !== "object") return reply(400, { ok: false, error: "Bad request" });
  if (data.website) return reply(200, { ok: true }); // hidden field: only bots fill it
  const value = (k) => (typeof data[k] === "string" ? data[k].trim().slice(0, MAX_FIELD) : "");
  if (!["rating", "useful", "broken", "want"].some(value)) return reply(400, { ok: false, error: "Write something first." });
  const values = Object.fromEntries(FIELDS.map((k) => [k, value(k)]));
  try { await send(FROM, env.FEEDBACK_TO, mime(env.FEEDBACK_TO, values, crypto.randomUUID())); }
  catch (e) { console.log("send failed: " + (e && e.message)); return reply(502, { ok: false, error: "Could not send. Try again later." }); }
  return reply(200, { ok: true });
}
