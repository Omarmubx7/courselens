// Welcome guide: opens once after install (and from the popup's "How to use").
// Saves two choices into the profile: which AI chat to open and the answer language.
(function () {
  const $ = (id) => document.getElementById(id);
  const AR = {
    title: "أهلاً بك في HTU Bridge",
    sub: "مساقك كامل من HTU بضغطة واحدة، جاهز للذكاء الاصطناعي اللي بتستخدمه. أربع خطوات سريعة.",
    pinH: "ثبّت HTU Bridge على شريط الأدوات",
    pin1: "اضغط على أيقونة قطعة البزل 🧩 أعلى يمين المتصفح.",
    pin2: "اضغط الدبوس 📌 جنب HTU Bridge (في فايرفوكس: ⚙ جنبه ← Pin to Toolbar).",
    pinNote: "هيك أيقونة HTU Bridge دايماً على بعد ضغطة.",
    aiH: "أي ذكاء اصطناعي بتستخدم؟",
    aiP: "بعد ما تنسخ المساق، HTU Bridge بيفتحلك إياه وانت بس بتلصق.",
    langH: "الإجابات بـ",
    both: "الاثنين",
    capH: "افتح مساق. وخلص.",
    cap1: "سجّل دخول على eLearning وافتح أي مساق.",
    cap2: "HTU Bridge بيقرأه لحاله: المحاضرات، ملفات PDF، ووصف الواجب. النسبة بتظهر على الأيقونة.",
    cap3: "بتقدر تكمل دراسة أو تسكّر الصفحة؛ أول مرة بياخذ كم دقيقة.",
    openEl: "افتح eLearning",
    copyH: "انسخ، الصق، واسأل",
    copy1: "اضغط أيقونة HTU Bridge ← الزر الأحمر الكبير <b>Copy course for AI</b>.",
    copy2: "اضغط <b>Open my AI</b>، والصق بـ <kbd>Ctrl</kbd> + <kbd>V</kbd> (ماك: <kbd>⌘</kbd> + <kbd>V</kbd>) وأرسل.",
    copy3: "الذكاء الاصطناعي بيعطيك ملخص قصير، وبعدين بيسألك شو بدك:",
    m1: "1 · اشرحلي موضوع", m1d: "أي محاضرة، بكلام بسيط.",
    m2: "2 · خطة للـ Distinction", m2d: "كل معيار، خطوة بخطوة.",
    m3: "3 · واجه الممتحن", m3d: "الصق مسودتك؛ وخذ تقييم صارم وصريح.",
    m4: "4 · اختبرني", m4d: "أسئلة تدريب من مساقك.",
    copyNote: "الذكاء الاصطناعي بيساعدك تفهم وتحسّن شغلك. ما بيكتبلك الواجب.",
    moreH: "كمان في HTU Bridge",
    more1: "<b>خطة الفصل</b>: كل المواعيد النهائية من كل مساقاتك بالترتيب. الأيقونة ← Copy semester plan for AI.",
    more2: "<b>البحث عن الشعب في SIS</b>: بصفحة قائمة المساقات، الصق أرقام مساقاتك وخذ كل الشعب المطروحة بملف واحد لجدولك.",
    more3: "<b>أي صفحة في SIS</b> (الجدول، الخطة، العلامات): الأيقونة ← Copy SIS page for AI.",
    more4: "<b>نصوص فيديوهات المحاضرات</b> (اختياري): أداة مجانية بتحوّل الفيديو لنص على جهازك.",
    setupBtn: "إعداد نصوص الفيديو (اختياري)",
    finish: "جاهز: افتح eLearning",
    privacy: "خصوصي: بدون حساب، وما في شي بينرفع. HTU Bridge ما بيشوف كلمة السر. مساقاتك بتضل على جهازك.",
    saved: "تم الحفظ ✓",
    aiOther: "غيره / بفتحه بنفسي",
  };
  const EN = {};
  document.querySelectorAll("[data-t]").forEach((el) => { EN[el.dataset.t] = el.innerHTML; });
  EN.saved = "Saved ✓";
  EN.aiOther = "Other / I'll open it myself";

  // The strings are our own fixed text; parsing them keeps <b>/<kbd> without innerHTML.
  function setMarkup(el, html) {
    el.replaceChildren(...new DOMParser().parseFromString(html, "text/html").body.childNodes);
  }

  function setLang(lang) {
    const dict = lang === "ar" ? AR : EN;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-t]").forEach((el) => { if (dict[el.dataset.t]) setMarkup(el, dict[el.dataset.t]); });
    $("langEn").setAttribute("aria-pressed", String(lang !== "ar"));
    $("langAr").setAttribute("aria-pressed", String(lang === "ar"));
    try { chrome.storage.local.set({ welcomeLang: lang }); } catch (e) { /* preview */ }
  }

  function getProfile() {
    return new Promise((res) => chrome.storage.sync.get("profile", (d) => res((d && d.profile) || {})));
  }
  async function saveProfile(patch) {
    const profile = Object.assign(await getProfile(), patch);
    await new Promise((res) => chrome.storage.sync.set({ profile }, res));
    const lang = document.documentElement.lang === "ar" ? AR : EN;
    $("saved").textContent = lang.saved;
    return profile;
  }
  function press(container, attr, value) {
    container.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[attr] === value)));
  }

  // AI choices
  const aiBox = $("aiChoices");
  HTAiSites.SITES.forEach((s) => {
    const b = document.createElement("button");
    b.className = "alt";
    b.dataset.ai = s.id;
    b.textContent = s.name;
    b.onclick = async () => { press(aiBox, "ai", s.id); await saveProfile({ ai: s.id }); };
    aiBox.appendChild(b);
  });
  const other = document.createElement("button");
  other.className = "alt";
  other.dataset.ai = "other";
  other.dataset.t = "aiOther";
  other.textContent = EN.aiOther;
  other.onclick = async () => { press(aiBox, "ai", "other"); await saveProfile({ ai: "other" }); };
  aiBox.appendChild(other);

  // Answer language
  const langBox = $("langChoices");
  langBox.querySelectorAll("button").forEach((b) => {
    b.onclick = async () => { press(langBox, "lang", b.dataset.lang); await saveProfile({ language: b.dataset.lang }); };
  });

  const openEl = () => chrome.tabs.create({ url: "https://elearning.htu.edu.jo/my/" });
  $("openElearning").onclick = openEl;
  $("finish").onclick = openEl;
  $("openSetup").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("install/index.html") });
  $("langEn").onclick = () => setLang("en");
  $("langAr").onclick = () => setLang("ar");

  // Restore earlier choices; mark the guide as seen so the popup stops offering it.
  getProfile().then((p) => {
    if (p.ai) press(aiBox, "ai", p.ai);
    if (p.language) press(langBox, "lang", p.language);
  });
  chrome.storage.local.get("welcomeLang", (d) => setLang((d && d.welcomeLang) || (/^ar/i.test(navigator.language || "") ? "ar" : "en")));
  chrome.storage.local.set({ onboarded: true });
  if (location.hash === "#ai") $("stepAi").scrollIntoView({ block: "center" });
})();
