// Which university site a page belongs to.
// HTU is built in (its packs, portal and Teams reader). Any other university
// is a Moodle site the student added themselves: they type its address once
// and approve that one site in the browser. Nothing here reads a cookie.
(function () {
  const HTU_HOST = /(^|\.)htu\.edu\.jo$/i;
  const KEY = "sites"; // chrome.storage.local: [{ origin, name }]

  function parse(url) {
    try { const u = new URL(String(url || "")); return u.protocol === "https:" ? u : null; } catch (e) { return null; }
  }
  const originOf = (url) => { const u = parse(url); return u ? u.origin : ""; };
  const isHtu = (url) => { const u = parse(url); return !!u && HTU_HOST.test(u.hostname); };

  // "https://elearning.zu.edu.jo/my/" -> "https://elearning.zu.edu.jo". "" if not a usable https address.
  // Bare "elearning.zu.edu.jo" is accepted too (students paste what they see).
  function normalizeOrigin(input) {
    let s = String(input || "").trim();
    if (!s) return "";
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
    const u = parse(s);
    if (!u || !u.hostname.includes(".") || /^\d+(\.\d+){3}$/.test(u.hostname)) return "";
    return u.origin;
  }

  // Short readable name for messages: "elearning.zu.edu.jo" -> "zu.edu.jo".
  function displayName(origin) {
    const u = parse(origin);
    if (!u) return "your university";
    return u.hostname.replace(/^(www|elearning|e-learning|lms|moodle|learn|edu)\./i, "");
  }

  const matchPattern = (origin) => origin + "/*";

  // Jordanian universities name their Moodle the same way: elearning.<uni>.edu.jo.
  // "" for HTU (built in) and for any other address.
  function detectUni(url) {
    const u = parse(url);
    return u && !isHtu(url) && /^elearning\.[a-z0-9-]+\.edu\.jo$/i.test(u.hostname) ? u.origin : "";
  }
  // What a student types: "zu" means elearning.zu.edu.jo.
  const fromShortName = (input) => {
    const s = String(input || "").trim();
    return /^[a-z][a-z0-9-]*$/i.test(s) ? "https://elearning." + s.toLowerCase() + ".edu.jo" : s;
  };

  const api = {
    KEY, originOf, isHtu, normalizeOrigin, displayName, matchPattern, detectUni, fromShortName,
    // sites = the saved list; true when the url is on HTU or on an added site.
    isKnown(url, sites) {
      if (isHtu(url)) return true;
      const o = originOf(url);
      return !!o && (sites || []).some((s) => s.origin === o);
    },
    // The context packs belong to HTU only: other universities get the neutral one.
    packsFor(url) {
      return isHtu(url)
        ? ["packs/htu-core.md", "packs/pearson-criteria.md"]
        : ["packs/generic-core.md"];
    },
  };
  globalThis.HTSite = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
