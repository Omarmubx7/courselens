// How one submission looks in the inbox. Email apps ignore <style> blocks and
// modern layout, so this is tables and inline styles.
const RED = "#b92433";
const ANSWERS = [["useful", "Most useful"], ["broken", "Broken or confusing"], ["want", "Wants added"]];

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const stars = (rating) => { const n = Number((/^[1-5]/.exec(rating) || [0])[0]); return n ? "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n) : ""; };

export function textEmail(v) {
  return ["HTU Bridge feedback", "", "Rating: " + (v.rating || "not given"), "Major: " + (v.major || "not given"), "Version: " + (v.version || "website"), ""]
    .concat(ANSWERS.flatMap(([k, label]) => [label + ":", v[k] || "(left empty)", ""])).join("\n");
}

export function htmlEmail(v) {
  const meta = [["Major", v.major || "Not given"], ["Version", v.version || "Sent from the website"]]
    .map(([k, val]) => '<tr><td style="padding:2px 16px 2px 0;color:#64748b">' + k + '</td><td dir="auto" style="padding:2px 0;font-weight:600">' + esc(val) + "</td></tr>").join("");
  const blocks = ANSWERS.filter(([k]) => v[k]).map(([k, label]) =>
    '<p style="margin:20px 0 6px;font-weight:700;color:' + RED + '">' + label + "</p>" +
    '<div dir="auto" style="background:#fdf3f4;border-radius:10px;padding:12px 14px;white-space:pre-wrap;word-break:break-word">' + esc(v[k]) + "</div>").join("");
  const rating = stars(v.rating || "");
  return '<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f6f1f1;font:15px/1.55 Segoe UI,Arial,sans-serif;color:#172033">' +
    '<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;border-collapse:collapse">' +
    '<tr><td style="background:' + RED + ';color:#ffffff;padding:18px 22px;border-radius:14px 14px 0 0">' +
    '<div style="font-size:19px;font-weight:700">New feedback</div><div style="font-size:13px;opacity:.85">HTU Bridge</div></td></tr>' +
    '<tr><td style="background:#ffffff;padding:20px 22px;border-radius:0 0 14px 14px">' +
    (rating ? '<div style="font-size:24px;letter-spacing:3px;color:#e0a100">' + rating + '</div><div style="margin-bottom:12px;color:#64748b">' + esc(v.rating) + "</div>" : "") +
    '<table role="presentation" style="border-collapse:collapse;font-size:14px">' + meta + "</table>" + blocks +
    "</td></tr></table></body></html>";
}
