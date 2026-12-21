// Dev-only shim: lets popup.html / options.html run in a plain browser tab
// against fake extension data. Loaded only by `npm run dev` (tools/dev/server.js).
// Nothing here ships in the extension.
(function () {
  const seed = {
    profile: {
      ais: ["chatgpt", "claude", "gemini"],
      major: "Computer Science",
      courses: "networking-fall-27",
      courseNames: { "networking-fall-27": "Networking-Fall/27 (All sections)" },
      language: "English",
    },
    crawl: {
      courseId: "8356",
      courseTitle: "Networking-Fall/27 (All sections)",
      status: "done",
      transcriptCount: 1,
      pages: [
        {
          type: "course_home",
          title: "Networking-Fall/27",
          source_url: "https://elearning.htu.edu.jo/course/view.php?id=8356",
          markdown: "## Week (1) : Introduction to Networking\n\n- [Key Concepts in Networking](https://elearning.htu.edu.jo/mod/page/view.php?id=166948)\n\n## Week (2) : IPv4\n\n- [Internet Protocol Version 4 (IPv4) — Part 1](https://elearning.htu.edu.jo/mod/page/view.php?id=166950)\n\n## General\n\n- [Assignment Brief](https://elearning.htu.edu.jo/mod/resource/view.php?id=9999)",
          videos: [], attachments: [], deadlines: [],
        },
        {
          type: "lecture",
          title: "Key Concepts in Networking",
          course: "Networking-Fall/27",
          section: "Week (1) : Introduction to Networking",
          source_url: "https://elearning.htu.edu.jo/mod/page/view.php?id=166948",
          captured_at: new Date().toISOString(),
          markdown: "Switches forward frames by MAC address.\n\n- LAN\n- VLAN\n- Broadcast domain",
          videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/1098115072?h=30930f4e7c" }],
          attachments: [],
          deadlines: [],
        },
        {
          type: "lecture",
          title: "Internet Protocol Version 4 (IPv4) — Part 1",
          course: "Networking-Fall/27",
          section: "Week (1) : Introduction to Networking",
          source_url: "https://elearning.htu.edu.jo/mod/page/view.php?id=166950",
          captured_at: new Date().toISOString(),
          markdown: "IPv4 addressing: dotted-decimal, classes, private ranges.",
          videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/123456789" }],
          attachments: [],
          deadlines: [],
        },
        {
          type: "resource",
          title: "Assignment Brief",
          course: "Networking-Fall/27",
          section: "General",
          source_url: "https://elearning.htu.edu.jo/mod/resource/view.php?id=9999",
          captured_at: new Date().toISOString(),
          markdown: "> PDF resource. (PDF text inlining is not simulated in preview.)",
          videos: [],
          attachments: [{ name: "Assignment Brief.pdf", url: "https://elearning.htu.edu.jo/pluginfile.php/12345/brief.pdf" }],
          deadlines: ["2026-12-19\tSubmission: Assignment Brief"],
        },
      ],
      done: 3,
      total: 3,
      current: "",
      startedAt: new Date(Date.now() - 3600e3).toISOString(),
      updatedAt: new Date().toISOString(),
      error: "",
    },
    bundle: {
      courseId: "8356",
      builtAt: new Date().toISOString(),
      pages: 3,
      transcripts: 1,
      size: 48213,
      markdown: "---\ntype: course_bundle\ncourse: \"Networking-Fall/27 (All sections)\"\n---\n\n# Networking-Fall/27 (All sections)\n\n(preview stub — real bundle is built by the service worker)",
    },
    transcripts: {
      "tx:1098115072": { id: "1098115072", title: "Key Concepts in Networking", source: "whisper:small", text: "...." },
    },
  };
  seed.transcripts["tx:1098115072"].text =
    "أهلاً وسهلاً فيكم بأول فيديوهات لمادة نتوركينج. اليوم نحكي عن المفاتيح Switches وكيف تتعامل مع العناوين. " +
    "النتواركينج يعني ... (preview transcript sample — the real one is Arabic lecture audio)";

  const local = Object.assign({ "crawl:8356": seed.crawl, "bundle:8356": seed.bundle }, seed.transcripts);
  const sync = { profile: Object.assign({}, seed.profile) };

  function makeStore(initial) {
    const data = Object.assign({}, initial);
    const resolveGet = (keys) => {
      if (keys == null) return Object.assign({}, data);
      if (typeof keys === "string") return keys in data ? { [keys]: data[keys] } : {};
      if (Array.isArray(keys)) {
        const out = {};
        keys.forEach((k) => { if (k in data) out[k] = data[k]; });
        return out;
      }
      const out = {};
      for (const [k, def] of Object.entries(keys)) out[k] = k in data ? data[k] : def;
      return out;
    };
    // Chrome's storage API supports both callbacks and promises.
    return {
      get: (keys, cb) => { const out = resolveGet(keys); if (cb) cb(out); return Promise.resolve(out); },
      set: (obj, cb) => { Object.assign(data, obj); if (cb) cb(); return Promise.resolve(); },
      remove: (keys, cb) => { (Array.isArray(keys) ? keys : [keys]).forEach((k) => delete data[k]); if (cb) cb(); return Promise.resolve(); },
      clear: (cb) => { Object.keys(data).forEach((k) => delete data[k]); if (cb) cb(); return Promise.resolve(); },
    };
  }

  const noop = () => {};
  const chrome = {
    storage: {
      local: makeStore(local),
      sync: makeStore(sync),
      onChanged: { addListener: noop, removeListener: noop },
    },
    runtime: {
      getURL: (p) => "/" + String(p).replace(/^\//, ""),
      getManifest: () => ({ version: "dev" }),
      sendMessage: (msg) => {
        const m = msg || {};
        switch (m.action) {
          case "crawlGet": return Promise.resolve(clone(local["crawl:" + m.courseId] || null));
          case "bundleGet": return Promise.resolve(clone(local["bundle:" + m.courseId] || null));
          case "crawlWeeks": local["crawl:" + m.courseId].skipWeeks = m.skip; return Promise.resolve(clone(local["crawl:" + m.courseId]));
          case "transcribeCancel":
          case "bundleRebuild": return Promise.resolve(clone(local["crawl:" + m.courseId] || null));
          default: return Promise.resolve({ ok: true });
        }
      },
      openOptionsPage: () => { location.href = "/setup/index.html"; },
      onMessage: { addListener: noop, removeListener: noop },
      lastError: null,
    },
    tabs: {
      query: () => Promise.resolve([{ id: 1, url: new URLSearchParams(location.search).get("url") || "https://elearning.htu.edu.jo/course/view.php?id=8356" }]),
      sendMessage: () => Promise.resolve({ ok: true }),
    },
  };
  function clone(v) { return v == null ? null : JSON.parse(JSON.stringify(v)); }

  window.chrome = chrome;
  window.__htuDev = true;

  // Live reload pushed by the dev server.
  try {
    const es = new EventSource("/__dev/events");
    es.onmessage = (e) => { if (e.data !== "ready") location.reload(); };
    es.onerror = () => es.close();
  } catch (e) { /* SSE unsupported: manual refresh still works */ }

  console.log("[htu-dev] chrome.* stubbed; seeded course 8356. Save any file to reload.");
})();
