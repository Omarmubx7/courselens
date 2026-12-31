// The one setup page: asks one thing per screen the first time, then becomes
// the settings list, where each line opens that same screen again.
(function () {
  const $ = (id) => document.getElementById(id);
  const screen = $("screen");
  const WIZARD = ["name", "major", "site", "ai", "lang", "install", "done"];

  let ui = "en";
  let profile = {};
  let onboarded = false;
  let step = "";
  let single = false; // opened from the settings list: go back there afterwards

  const name = () => String(profile.name || "").trim();
  const aiName = () => HTAiSites.chosen(profile).map((id) => (HTAiSites.byId(id) || {}).name).filter(Boolean).join(", ");
  function t(key) {
    let s = HTSetupStrings[ui][key] || key;
    // No name given: drop the greeting around it ("study, {name}?" → "study?").
    if (!name()) s = s.replace(/(,| يا) \{name\}/, "");
    return s.replace("{name}", name())
      .replace("{ai}", aiName() || HTSetupStrings[ui].yourAi).replace("{file}", HTHelper.fileName);
  }

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kids.filter((x) => x !== null && x !== undefined && x !== false && x !== ""));
    return el;
  }
  const btn = (key, onclick, cls, id) => h("button", { type: "button", class: cls, id, onclick }, t(key));

  // Merge into the stored profile: never drop fields other code added.
  function save(patch) {
    return new Promise((res) => chrome.storage.sync.get("profile", (d) => {
      profile = Object.assign({}, d && d.profile, patch);
      chrome.storage.sync.set({ profile }, res);
    }));
  }

  // --- moving between screens -------------------------------------------------
  const AUTO_MS = 1800; // typing stopped, or the check passed: move on by itself
  const calm = !screen.animate || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  let moving = false;
  let timer = 0;

  // The old question slides away the way you are walking, the new one slides in.
  async function go(to) {
    if (moving) return;
    clearTimeout(timer);
    const from = WIZARD.indexOf(step);
    const way = (to === "home" || (from >= 0 && WIZARD.indexOf(to) < from) ? -1 : 1) * (ui === "ar" ? -1 : 1);
    const slide = (x) => "translateX(" + x * way + "px)";
    const animated = !calm && step && step !== to;
    if (animated) {
      moving = true;
      try {
        await screen.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: slide(-36) }], { duration: 170, easing: "ease-in", fill: "forwards" }).finished;
      } catch (e) { /* interrupted: just show the next one */ }
      moving = false;
    }
    step = to;
    problem = "";
    if (to === "done" && !onboarded) { onboarded = true; chrome.storage.local.set({ onboarded: true }); }
    if (to === "home") single = false;
    history.replaceState(null, "", location.pathname + (to === "home" ? "" : "#" + to));
    render();
    if (animated) {
      screen.getAnimations().forEach((a) => a.cancel());
      screen.animate([{ opacity: 0, transform: slide(56) }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" });
    }
    // Already installed: say so, then move on.
    if (to === "install" && !single && HTHelper.state.status === "ready") timer = setTimeout(next, AUTO_MS);
  }
  function next() { go(single ? "home" : WIZARD[WIZARD.indexOf(step) + 1]); }
  function back() { go(single ? "home" : WIZARD[WIZARD.indexOf(step) - 1]); }
  function open(to) { single = true; go(to); }

  function nav(...left) {
    const canBack = single || WIZARD.indexOf(step) > 0;
    return h("div", { class: "nav" }, ...left, canBack && btn("back", back, "link", "back"));
  }

  // --- the screens ------------------------------------------------------------
  function textScreen(field, q, p, hint) {
    const input = h("input", { class: "ask", id: "answer", dir: "auto", maxlength: 60, autocomplete: "off", "aria-labelledby": "q", placeholder: hint });
    input.value = profile[field] || "";
    const submit = h("button", { type: "submit", id: "next" });
    const label = () => { submit.textContent = t(single ? "save" : input.value.trim() ? "next" : "skip"); };
    input.addEventListener("input", () => {
      label();
      clearTimeout(timer);
      submit.classList.remove("counting");
      // Two letters or more and no trailing space: they have finished typing.
      if (input.value.trim().length < 2 || /\s$/.test(input.value)) return;
      void submit.offsetWidth; // restart the filling animation
      submit.style.setProperty("--auto", AUTO_MS + "ms");
      submit.classList.add("counting");
      timer = setTimeout(() => { if (input.isConnected) form.requestSubmit(); }, AUTO_MS);
    });
    label();
    const form = h("form", {
      onsubmit: async (e) => { e.preventDefault(); clearTimeout(timer); await save({ [field]: input.value.trim() }); next(); },
    }, h("h1", { id: "q" }, t(q)), h("p", { class: "lead" }, t(p)), input,
      nav(submit, h("span", { class: "enter-hint" }, t("enter"))));
    return { nodes: [form], focus: input };
  }

  function choiceScreen(field, q, p, options) {
    const buttons = options.map((o) => h("button", {
      type: "button", class: "alt", "data-value": o.value, "aria-pressed": String(profile[field] === o.value),
      onclick: async () => {
        buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === o.value)));
        await save({ [field]: o.value });
        if (!calm) await new Promise((r) => setTimeout(r, 200)); // let the choice be seen
        next();
      },
    }, o.label));
    const focus = buttons.find((b) => b.getAttribute("aria-pressed") === "true") || buttons[0];
    return { nodes: [h("h1", {}, t(q)), p && h("p", { class: "lead" }, t(p)), h("div", { class: "choices" }, ...buttons), nav()], focus };
  }

  // Several AIs can be on at once; each gets its own button after copying.
  function aiScreen() {
    const picked = new Set(HTAiSites.chosen(profile));
    const submit = h("button", { type: "button", id: "next", onclick: async () => {
      const ais = [...HTAiSites.SITES.map((s) => s.id), "other"].filter((id) => picked.has(id));
      await save({ ais, ai: ais[0] || "" });
      next();
    } });
    const label = () => { submit.textContent = t(single ? "save" : picked.size ? "next" : "skip"); };
    const options = HTAiSites.SITES.map((s) => ({ value: s.id, label: s.name })).concat([{ value: "other", label: t("aiOther") }]);
    const buttons = options.map((o) => h("button", {
      type: "button", class: "alt", "data-value": o.value, "aria-pressed": String(picked.has(o.value)),
      onclick: (e) => {
        if (!picked.delete(o.value)) picked.add(o.value);
        e.currentTarget.setAttribute("aria-pressed", String(picked.has(o.value)));
        label();
      },
    }, o.label));
    label();
    return { nodes: [h("h1", {}, t("aiQ")), h("p", { class: "lead" }, t("aiP")), h("div", { class: "choices" }, ...buttons), nav(submit)], focus: buttons[0] };
  }

  let problem = "";
  async function install(e) {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = t("preparing");
    problem = "";
    try { await HTHelper.download(); }
    catch (err) { console.error("installer:", err); problem = "failed"; }
    if (step === "install") render();
  }
  async function checkNow(e) {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = t("checking");
    const ok = await HTHelper.check();
    if (step !== "install") return;
    problem = ok ? "" : "notYet";
    render();
  }

  // Shown wherever the installer is offered: what it does, and the code itself.
  function trustBox() {
    const code = h("div", {});
    const read = h("details", {
      ontoggle: async () => {
        if (!read.open || code.childNodes.length) return;
        try {
          for (const [name, text] of Object.entries(await HTHelper.sources())) code.append(h("h3", { dir: "ltr" }, name), h("pre", { dir: "ltr" }, text));
        } catch (err) { console.error("sources:", err); code.textContent = t("failed"); }
      },
    }, h("summary", {}, t("trustRead")), code);
    return h("section", { class: "trust" }, h("h2", {}, t("trustQ")),
      h("ul", {}, ...["trust1", "trust2", "trust3"].map((k) => h("li", {}, t(k)))),
      read, h("a", { href: "https://github.com/Omarmubx7/courselens", target: "_blank", rel: "noopener" }, t("trustSrc")));
  }

  function installScreen() {
    const st = HTHelper.state.status;
    const oops = problem && h("p", { class: "problem", role: "alert" }, t(problem));
    if (st === "ready") {
      const ok = btn("cont", next, "", "next");
      return { nodes: [h("h1", { class: "good" }, "✓ " + t("readyQ")), h("p", { class: "lead" }, t("readyP")), nav(ok)], focus: ok };
    }
    if (st === "waiting") {
      const list = HTHelper.os === "windows" ? ["open1", "open2", "open3"] : ["openSh", "open3"];
      const check = btn("check", checkNow, "", "checkNow");
      return {
        nodes: [h("h1", {}, t("openQ")), h("ol", { class: "todo" }, ...list.map((k) => h("li", {}, t(k)))),
          h("p", { class: "watch", role: "status" }, t("watching")), oops,
          nav(check, btn("meanwhile", next, "alt", "next"), btn("again", install, "link", "again"))],
        focus: check,
      };
    }
    const b = h("button", { type: "button", id: "install", class: "huge", disabled: !HTHelper.validId, onclick: install }, t(st === "outdated" ? "updBtn" : "vidBtn"));
    // An older helper answers: same installer, it replaces the old one in place.
    if (st === "outdated") {
      return {
        nodes: [h("h1", {}, t("updQ")), b, h("p", { class: "lead" }, t("updP")), h("p", { class: "note" }, t("updNote")),
          !HTHelper.validId && h("p", { class: "problem" }, t("badId")), oops, nav(btn("later", next, "link", "next"))],
        focus: b,
      };
    }
    return {
      nodes: [h("h1", {}, t("vidQ")), b, h("p", { class: "lead" }, t("vidP")), h("p", { class: "note" }, t("vidNote")),
        HTHelper.os !== "windows" && h("p", { class: "note" }, t("vidPy")),
        !HTHelper.validId && h("p", { class: "problem" }, t("badId")), oops, nav(btn("later", next, "link", "next"))],
      focus: b,
    };
  }

  // The student's own eLearning (added in the "site" step) wins; HTU is the default.
  async function openElearning() {
    let url = "https://elearning.htu.edu.jo/my/";
    try {
      const v = (await chrome.storage.local.get(HTSite.KEY))[HTSite.KEY];
      if (Array.isArray(v) && v[0] && v[0].origin) url = v[0].origin + "/my/";
    } catch (e) { /* keep HTU */ }
    chrome.tabs.create({ url });
  }

  function siteScreen() {
    const input = h("input", { class: "ask", id: "answer", dir: "ltr", autocomplete: "off", "aria-labelledby": "q", placeholder: t("siteHint") });
    chrome.storage.local.get(HTSite.KEY, (d) => { const v = d && d[HTSite.KEY]; if (Array.isArray(v) && v[0] && !input.value) input.value = v[0].origin; });
    const submit = h("button", { type: "submit", id: "next" }, t(single ? "save" : "next"));
    const msg = h("p", { class: "problem", role: "alert" });
    const form = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        msg.textContent = "";
        const raw = input.value.trim();
        if (!raw) return next(); // HTU stays the default
        const origin = HTSite.normalizeOrigin(HTSite.fromShortName(raw));
        if (!origin) { msg.textContent = t("siteBad"); return; }
        if (HTSite.isHtu(origin)) { await chrome.storage.local.set({ [HTSite.KEY]: [] }); return next(); }
        let ok = false;
        try { ok = await chrome.permissions.request({ origins: [HTSite.matchPattern(origin)] }); } catch (err) { ok = false; }
        if (!ok) { msg.textContent = t("siteNo"); return; }
        await chrome.storage.local.set({ [HTSite.KEY]: [{ origin, name: HTSite.displayName(origin) }] });
        try { await chrome.runtime.sendMessage({ action: "sitesSync" }); } catch (err) { /* background wakes on next use */ }
        next();
      },
    }, h("h1", { id: "q" }, t("siteQ")), h("p", { class: "lead" }, t("siteP")), input, msg, nav(submit));
    return { nodes: [form], focus: input };
  }

  // A star first; the coffee and feedback links stay small.
  function backBox() {
    const link = (key, href, cls) => h("a", { href, class: cls, target: "_blank", rel: "noopener" }, t(key));
    return h("section", { class: "back" }, h("h2", {}, t("backQ")),
      link("backStar", "https://github.com/Omarmubx7/courselens", "star"),
      h("p", {}, link("backCoffee", "https://www.paypal.com/ncp/payment/PYM5UH4KYAL6N"), link("backFb", "https://courselens.mubx.dev/feedback")));
  }

  function doneScreen() {
    const el = btn("openEl", openElearning, "", "openElearning");
    return {
      nodes: [h("h1", {}, t("doneQ")),
        h("ol", { class: "todo" }, ...[HTHelper.isFirefox ? "pinF" : "pinC", "done2", "done3"].map((k) => h("li", {}, t(k)))),
        h("div", { class: "nav" }, el, btn("settings", () => go("home"), "link", "settings")),
        backBox()],
      focus: el,
    };
  }

  function homeScreen() {
    const st = HTHelper.state.status;
    const vid = t({ ready: "vOk", waiting: "vWait", missing: "vNo", outdated: "vOld" }[st] || "vCheck");
    const lang = { English: t("langEn"), Arabic: t("langAr"), "Arabic + English": t("langBoth") }[profile.language];
    const row = (k, v, to) => h("li", {}, h("span", { class: "k" }, t(k)), h("span", { class: "v", dir: "auto" }, v || t("notSet")),
      h("button", { type: "button", class: "link", id: "edit-" + to, "aria-label": t("change") + ": " + t(k), onclick: () => open(to) }, t("change")));
    return {
      nodes: [h("h1", {}, t(name() ? "homeQ" : "homeQ0")),
        (st === "missing" || st === "outdated") && h("button", { type: "button", id: "goInstall", class: "huge", onclick: () => open("install") }, t(st === "outdated" ? "updQ" : "vidQ")),
        h("ul", { class: "rows" },
          row("kVid", vid, "install"), row("kName", name(), "name"), row("kMajor", profile.major, "major"),
          row("kAi", aiName() || (HTAiSites.chosen(profile).includes("other") ? t("aiOther") : ""), "ai"), row("kLang", lang, "lang")),
        h("div", { class: "nav" }, btn("openEl", openElearning, "alt", "openElearning"), btn("how", () => go("done"), "link", "how"))],
    };
  }

  const SCREENS = {
    name: () => textScreen("name", "nameQ", "nameP"),
    major: () => textScreen("major", "majorQ", "majorP", t("majorHint")),
    site: siteScreen,
    ai: aiScreen,
    lang: () => choiceScreen("language", "langQ", "", [{ value: "English", label: t("langEn") }, { value: "Arabic", label: t("langAr") }, { value: "Arabic + English", label: t("langBoth") }]),
    install: installScreen,
    done: doneScreen,
    home: homeScreen,
  };

  function render() {
    document.documentElement.lang = ui;
    document.documentElement.dir = ui === "ar" ? "rtl" : "ltr";
    $("uiLang").textContent = HTSetupStrings[ui].other;
    $("uiLang").lang = ui === "ar" ? "en" : "ar";
    const s = SCREENS[step]();
    screen.replaceChildren(...s.nodes.filter(Boolean));
    if (step === "install" && HTHelper.state.status !== "ready") screen.append(trustBox());
    // The answer has the keyboard, so Enter moves on.
    (s.focus || screen).focus({ preventScroll: true });
    $("advanced").hidden = step !== "home";
    $("eye").style.visibility = single || step === "home" ? "hidden" : "visible";
    // Each step prints a bit more of the eye: the outline draws left to right,
    // then the iris and pupil grow to fill it by the last step.
    const p = Math.max(0, (WIZARD.indexOf(step) + 1) / WIZARD.length);
    const bar = $("crossed");
    if (bar) bar.style.transform = "scaleX(" + p + ")";
    const grow = Math.max(0, (p - 0.4) / 0.6);
    document.querySelectorAll("#eye .iris,#eye .pupil,#eye .glint").forEach((el) => {
      el.style.transform = "scale(" + grow + ")";
    });
  }

  // --- the CourseLens eye drawn along the bottom -------------------------------
  function drawEye() {
    const s = (tag, attrs, ...kids) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      el.append(...kids);
      return el;
    };
    const d = "M10 75Q200 -45 390 75Q200 195 10 75Z";
    $("eye").append(
      s("clipPath", { id: "crossing" }, s("rect", { id: "crossed", width: 400, height: 150 })),
      s("path", { d }),
      s("g", { class: "done", "clip-path": "url(#crossing)" }, s("path", { d, class: "tint" }), s("path", { d })),
      s("circle", { class: "iris", cx: 200, cy: 75, r: 40 }),
      s("circle", { class: "pupil", cx: 200, cy: 75, r: 17 }),
      s("circle", { class: "glint", cx: 213, cy: 62, r: 6 }));
  }

  $("uiLang").onclick = () => {
    ui = ui === "ar" ? "en" : "ar";
    chrome.storage.local.set({ welcomeLang: ui });
    render();
  };

  // The helper became ready (or not): refresh the screens that show it.
  HTHelper.onChange((status) => {
    if (status === "ready") problem = "";
    if (step === "install" || step === "home") render();
    if (step === "install" && status === "ready") { clearTimeout(timer); timer = setTimeout(next, AUTO_MS); }
  });

  drawEye();
  chrome.storage.sync.get("profile", (d) => {
    profile = (d && d.profile) || {};
    chrome.storage.local.get(["onboarded", "welcomeLang"], (l) => {
      onboarded = !!(l && l.onboarded);
      ui = (l && l.welcomeLang) || (/^ar/i.test(navigator.language || "") ? "ar" : "en");
      const want = location.hash.slice(1);
      single = onboarded && WIZARD.includes(want) && want !== "done";
      go(WIZARD.includes(want) ? want : onboarded ? "home" : "name");
      HTHelper.check();
    });
  });
})();
