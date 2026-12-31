// Puts English course terms back in transcripts. Speech-to-text writes many of
// them in Arabic letters ("راوتر"). The course's own slides say which English
// words to expect, and both spellings are compared by their consonants. No AI,
// no network: it runs while the study file is built.
(function () {
  // Letters that English words written in Arabic practically never use. A word
  // holding one is a real Arabic word and is left alone.
  const ARABIC_ONLY = /[عحقصضظذخةىؤئء]/;
  const AR = { "ب": "b", "پ": "b", "ت": "t", "ط": "t", "ث": "s", "ج": "j", "غ": "j", "د": "d", "ر": "r", "ز": "s", "س": "s", "ش": "S", "ف": "f", "ڤ": "f", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "ا": "", "أ": "", "إ": "", "آ": "", "و": "", "ي": "" };
  const COMMON = new Set("about above after again against also always another answer around assignment available based because been before being below best between both brief cannot case change check choose class come common could course create date demonstrate describe different discuss does done down during each either end enough evidence example explain file find first following form from full give good grade group have here high however identify image include including information into just keep know large last later learner learning least lecture less level like list little long look made main make many mean means merit might more most much must name need never next none note number often once only open other over page part pass pearson people point possible present provide question read real really report same section see seen several should show side since small some student such take task term than that their them then there these they thing this those though three through time title true turn type under unit until upon used user uses using very video want week well were what when where which while will with within without work would write your taken cont weaknesses someone certain slower outcome various makes rather sent covered btec ensure language picture finite".split(" "));

  // Everyday Arabic words whose consonants happen to spell an English word.
  const ARABIC_WORDS = new Set("تكون يكون بكون نكون اكون كانت كان كنت بيانات البيانات بينات البينات بسيط بسيطة كبير كبيرة اكبر أكبر الكل كلهم تلات تلاتة تالت التالت تاني التاني بين بينهم بدون دون دايما دائما ممكن يمكن لازم كمان منه منها فيها فيهم عنا عندنا هاي هاد هون هناك بعدين قبل بعد مثلا يعني بس كيف ليش وين شو كتير قليل نفس غير كل بكل لكل مثل زي عشان مشان لانه لأنه انه إنه بانه اللي الي تبع تبعت تبعها يبعت بتبعت نبعت ابعت بيبعت مرسل المرسل مستقبل المستقبل نتأكد بارد بالن مسار مسارات المسارات أسالي فلوس بيتك ثالث الثالث ثلاث يمسكوا سمين اياتكم سيارتين".split(" ").concat(
    "أدرس السلام سلام عليكم الأنماط أنماط انماط أكثر اكثر الأكثر الفيديو فيديو يمكننا يمكنني يمكنك يمكن بدلا بدلاً نغير تغير يتغير نغيّر ليست ليس تريد نريد أريد يريد أردنا اردنا مكان المكان كميات كمية الكمية تتكرر يتكرر تكرار سبيل نترك تترك يترك ترك مرتين مرة المرة توليد نسبيا نسبياً غريب يملك تملك نملك الأسباب اسباب أسباب سبب البريد بريد توجد يوجد نوجد كلمة كلمات الكلمات الإنتاج إنتاج انتاج بالإنتاج يجلب ترون فواتير فستكون سيكون ستكون سنقوم نقوم يقوم تقوم كثير كثيرا كبيرة قليلة طريقة الطريقة طرق مثال سؤال جواب شرح نشرح منتج المنتج منتجات سوف حيث حين بينما لذلك لكن ولكن أيضا ايضا فقط دائما أحيانا احيانا جدا هذا هذه ذلك تلك الذي التي الذين نحن أنتم انتم هناك هنالك عندما لدينا لديك لديه منكم لكم معنا معكم نفسه نفسها بعض البعض جميع الجميع أول اول ثاني آخر اخر مركز المركز مزود يتميز تتميز المنزل المنزلي منزل تركز تتكون زادت مرات ومرات نميز أربط نجرب السنوات غيرنا تغيرت أكانت يتشارك الإنترنت يتكون".split(" ")));

  // A spelling as consonants (key), remembering where a vowel sits between them:
  // vowels[i] is true when one follows the i-th consonant.
  function shape(letters) {
    const cons = [], vowels = [];
    for (const ch of letters) {
      if (ch === "*") { if (cons.length) vowels[cons.length - 1] = true; continue; }
      const last = cons[cons.length - 1];
      if (ch === "S" && last === "t") { cons[cons.length - 1] = "S"; continue; }
      if (ch !== last) cons.push(ch);
    }
    return { key: cons.join(""), vowels };
  }

  function arabicShape(word) {
    // A hamza inside a word ("فإنت", "تأكد") only happens in real Arabic.
    if (ARABIC_ONLY.test(word) || /.[أإآ]/.test(word)) return shape("");
    let out = "";
    for (const ch of word) {
      if (!(ch in AR)) return shape("");
      out += AR[ch] || "*";
    }
    return shape(out);
  }

  function englishShape(word) {
    return shape(word.toLowerCase()
      .replace(/(t|s|ss)ion/g, "Son")
      .replace(/(?<=[aeiou])gh/g, "").replace(/sh/g, "S").replace(/ch/g, "tS")
      .replace(/ph/g, "f").replace(/ck/g, "k").replace(/qu/g, "k")
      .replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/q/g, "k")
      .replace(/x/g, "ks").replace(/p/g, "b").replace(/v/g, "f").replace(/g/g, "j")
      .replace(/th/g, "s").replace(/z/g, "s")
      .replace(/[aeiouwy]/g, "*"));
  }

  const arabicKey = (word) => arabicShape(word).key;
  const englishKey = (word) => englishShape(word).key;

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
  function lookup(byKey, arabic) {
    const heard = arabicShape(arabic);
    const key = heard.key;
    const word = byKey.get(key);
    if (!word || ARABIC_WORDS.has(arabic)) return "";
    // A word that starts with a vowel is written with alef; a consonant is not.
    if (/^[اأإآ]/.test(arabic) !== /^[aeiou]/.test(word)) return "";
    if (key.length < 3 && !(arabic.length >= 5 && word.length >= 6)) return "";
    // "website" starts with a w sound, "البوست" does not.
    if (/^w(?!r)/.test(word) !== /^و/.test(arabic)) return "";
    // A long vowel in the Arabic needs a vowel at the same place: "سنوات" is not "sent".
    const written = englishShape(word).vowels;
    if (heard.vowels.some((v, i) => v && !written[i])) return "";
    return arabic.length >= 4 ? word : "";
  }

  const PREFIX = /^(وال|بال|فال|كال|لل|ال)(?=.{3,})/;

  function restore(text, byKey) {
    if (!byKey || !byKey.size) return String(text || "");
    // One Arabic word, allowing for "and" in front and the Arabic plural at the end.
    function english(arabic) {
      if (ARABIC_WORDS.has(arabic)) return "";
      const prefix = (arabic.match(PREFIX) || [""])[0];
      const stem = arabic.slice(prefix.length);
      if (ARABIC_WORDS.has(stem)) return "";
      // "كيبلات" is cables, not the longer word its consonants also spell.
      const one = /^.{4,}ات$/.test(stem) && lookup(byKey, stem.slice(0, -2));
      if (one) return prefix + one + (one.endsWith("s") ? "" : "s");
      const word = lookup(byKey, stem);
      if (word) return prefix + word;
      if (/^و.{4,}/.test(arabic)) {
        const rest = english(arabic.slice(1));
        if (rest) return "و" + rest;
      }
      return "";
    }

    return String(text || "").replace(/[ء-ي\u064B-\u0652پڤ]+/g, (arabic) => english(arabic) || arabic);
  }

  // Speech-to-text sometimes gets stuck and writes one phrase over and over.
  const LOOP = /(?<=^|\s)(\S+(?: \S+){0,19}?)(?: \1){3,}(?=\s|$)/g;
  const unloop = (text) => String(text || "").replace(LOOP, "$1");

  const api = { unloop, glossary, restore, arabicKey, englishKey };
  globalThis.HTTerms = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
