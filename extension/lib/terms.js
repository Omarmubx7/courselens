// Puts English course terms back in transcripts. Speech-to-text writes many of
// them in Arabic letters ("راوتر"). The course's own slides say which English
// words to expect, and both spellings are compared by their consonants. No AI,
// no network: it runs while the study file is built.
(function () {
  // Letters that English words written in Arabic practically never use. A word
  // holding one is a real Arabic word and is left alone.
  const ARABIC_ONLY = /[عحقصضظذخةىؤئء]/;
  const AR = { "ب": "b", "پ": "b", "ت": "t", "ط": "t", "ث": "s", "ج": "j", "غ": "j", "د": "d", "ر": "r", "ز": "z", "س": "s", "ش": "S", "ف": "f", "ڤ": "f", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "ا": "", "أ": "", "إ": "", "آ": "", "و": "", "ي": "" };
  const COMMON = new Set("about above after again against also always another answer around assignment available based because been before being below best between both brief cannot case change check choose class come common could course create date demonstrate describe different discuss does done down during each either end enough evidence example explain file find first following form from full give good grade group have here high however identify image include including information into just keep know large last later learner learning least lecture less level like list little long look made main make many mean means merit might more most much must name need never next none note number often once only open other over page part pass pearson people point possible present provide question read real really report same section see seen several should show side since small some student such take task term than that their them then there these they thing this those though three through time title true turn type under unit until upon used user uses using very video want week well were what when where which while will with within without work would write your taken cont weaknesses someone certain slower outcome".split(" "));

  // Everyday Arabic words whose consonants happen to spell an English word.
  const ARABIC_WORDS = new Set("تكون يكون بكون نكون اكون كانت كان كنت بيانات البيانات بينات البينات بسيط بسيطة كبير كبيرة اكبر أكبر الكل كلهم تلات تلاتة تالت التالت تاني التاني بين بينهم بدون دون دايما دائما ممكن يمكن لازم كمان منه منها فيها فيهم عنا عندنا هاي هاد هون هناك بعدين قبل بعد مثلا يعني بس كيف ليش وين شو كتير قليل نفس غير كل بكل لكل مثل زي عشان مشان لانه لأنه انه إنه بانه اللي الي تبع تبعت تبعها يبعت بتبعت نبعت ابعت بيبعت مرسل المرسل مستقبل المستقبل نتأكد بارد بالن يمسكوا سمين اياتكم سيارتين".split(" "));

  const collapse = (s) => s.replace(/tS/g, "S").replace(/(.)\1+/g, "$1");

  function arabicKey(word) {
    if (ARABIC_ONLY.test(word)) return "";
    let out = "";
    for (const ch of word) {
      if (!(ch in AR)) return "";
      out += AR[ch];
    }
    return collapse(out);
  }

  function englishKey(word) {
    let s = word.toLowerCase()
      .replace(/(t|s|ss)ion/g, "Sn")
      .replace(/sh/g, "S").replace(/ch/g, "tS")
      .replace(/ph/g, "f").replace(/ck/g, "k").replace(/qu/g, "k")
      .replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/q/g, "k")
      .replace(/x/g, "ks").replace(/p/g, "b").replace(/v/g, "f").replace(/g/g, "j")
      .replace(/th/g, "s");
    s = s.replace(/[aeiouwy]/g, "");
    return collapse(s);
  }

  // The English words of the course text, by consonant key; the commonest wins.
  function glossary(text) {
    const counts = new Map();
    const clean = String(text || "").replace(/https?:\/\/\S+/g, " ");
    for (const m of clean.matchAll(/(?<![A-Za-z0-9_.\/-])[A-Za-z]{4,}(?![A-Za-z0-9_\/])/g)) {
      const w = m[0].toLowerCase();
      if (!COMMON.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
    }
    const byKey = new Map();
    [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).forEach(([w]) => {
      const key = englishKey(w);
      if (key.length >= 2 && !byKey.has(key)) byKey.set(key, w);
    });
    return byKey;
  }

  // Two-consonant keys match too much, so they need two long words.
  function lookup(byKey, key, arabic) {
    const word = byKey.get(key);
    if (!word || ARABIC_WORDS.has(arabic)) return "";
    // "أدرس" can be "address"; a word that starts with a consonant cannot.
    if (/^[اأإآ]/.test(arabic) !== /^[aeiou]/.test(word)) return "";
    if (key.length < 3 && !(arabic.length >= 5 && word.length >= 6)) return "";
    return arabic.length >= 4 ? word : "";
  }

  const PREFIX = /^(وال|بال|فال|كال|لل|ال)(?=.{3,})/;

  function restore(text, byKey) {
    if (!byKey || !byKey.size) return String(text || "");
    return String(text || "").replace(/[ء-يپڤ]+/g, (arabic) => {
      const prefix = (arabic.match(PREFIX) || [""])[0];
      const stem = arabic.slice(prefix.length);
      if (ARABIC_WORDS.has(arabic)) return arabic;
      const word = lookup(byKey, arabicKey(stem), stem);
      return word ? prefix + word : arabic;
    });
  }

  const api = { glossary, restore, arabicKey, englishKey };
  globalThis.HTTerms = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
