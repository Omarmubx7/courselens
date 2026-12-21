# CourseLens — Student Guide

**Version 0.7.4 · Chrome extension for HTU eLearning (Moodle)**

---

## English

### What it does

CourseLens captures your course pages from HTU eLearning and exports them as Markdown, with the HTU and Pearson context pack attached. Paste the output into ChatGPT, Claude, or any AI to get help that actually knows your course.

It **never** sends your password, cookies, or personal data anywhere. Everything stays on your computer.

---

### Install

1. Go to `chrome://extensions` → enable **Developer mode** (top right).
2. Click **Load unpacked** → select the `extension/` folder inside this repo.
3. Pin the CourseLens icon in your Chrome toolbar.

---

### Export a single page

1. Open any page on `elearning.htu.edu.jo` (lecture, assignment, forum, etc.).
2. Click the CourseLens icon.
3. Click **Copy page for AI** — the Markdown is in your clipboard.
   - Or click **Download page (.md)** to save a file.
4. Paste into your AI.

---

### Crawl a whole course

1. Open the **course home page** (the one with all the sections listed).
2. Click the CourseLens icon → **Crawl course**.
3. Wait. The extension works through each page (≥ 1.5 s between requests). Progress shows in the popup and in the Chrome badge.
4. When done, click **Download course bundle (.md)** — one file with every page, every deadline, every attachment link, and all video links.

> **Tip:** You can close the popup; the crawl keeps running.

---

### Get lecture transcripts (Windows)

1. Click the CourseLens icon → **Transcript helper setup…**
2. Download the Windows installer and double-click it. No admin needed.
3. Click **Check my installation** to verify.
4. Re-crawl or use **Resume crawl** — transcripts appear in the bundle automatically.

---

### Export video links

1. After a crawl, click **Export video links (.txt)** in the popup.
2. Open `tools/transcripts/transcribe.py` with the list to generate transcripts locally.

---

### Student profile

Click **Student profile** (bottom right of the popup) to set your major, course codes, and language. The extension uses this to pick the right context pack for your AI.

---

### Connect to Claude Code / Claude Desktop (optional, Phase 4)

The local MCP bridge lets Claude Code and Claude Desktop read your crawled courses directly — no copy-paste needed.

1. Run `mcp-server/install.ps1 -ExtensionId <your-id>` (Windows) or `./mcp-server/install.sh <your-id>` (macOS/Linux).
2. In Options, click **Enable MCP Bridge**.
3. Add to your MCP client config:

```json
{
  "mcpServers": {
    "courselens": {
      "command": "node",
      "args": ["/path/to/courselens/mcp-server/server.js"]
    }
  }
}
```

4. Use tools: `list_courses`, `get_page`, `search_course`, `get_assignment_criteria`.

---

## Arabic / العربية

### ما الذي تفعله الإضافة؟

**CourseLens** تلتقط صفحات مساقاتك من موقع التعلم الإلكتروني لجامعة الحسين التقنية وتصدّرها بصيغة Markdown مع حزمة السياق الخاصة بـ HTU وبيرسون. يمكنك لصق الناتج في ChatGPT أو Claude أو أي ذكاء اصطناعي للحصول على مساعدة تعرف مساقك فعلاً.

**لا ترسل** كلمة مرورك أو ملفات تعريف الارتباط أو بياناتك الشخصية إلى أي مكان. كل شيء يبقى على جهازك.

---

### التثبيت

١. افتح `chrome://extensions` → فعّل **Developer mode** (وضع المطوّر، أعلى اليمين).  
٢. انقر **Load unpacked** → اختر مجلد `extension/` داخل هذا المستودع.  
٣. ثبّت أيقونة CourseLens في شريط أدوات Chrome.

---

### تصدير صفحة واحدة

١. افتح أي صفحة على `elearning.htu.edu.jo` (محاضرة، واجب، منتدى، إلخ).  
٢. انقر على أيقونة CourseLens.  
٣. انقر **Copy page for AI** — المحتوى بصيغة Markdown في الحافظة.  
   - أو انقر **Download page (.md)** لحفظ ملف.  
٤. الصق النتيجة في الذكاء الاصطناعي.

---

### زحف مساق كامل (Course Crawl)

١. افتح **الصفحة الرئيسية للمساق** (الصفحة التي تعرض جميع الوحدات).  
٢. انقر على أيقونة CourseLens ← **Crawl course**.  
٣. انتظر. تعمل الإضافة عبر كل صفحة (فاصل ≥ ١.٥ ثانية بين الطلبات). يظهر التقدم في النافذة المنبثقة وفي شارة Chrome.  
٤. عند الانتهاء، انقر **Download course bundle (.md)** — ملف واحد يحتوي كل الصفحات والمواعيد النهائية وروابط المرفقات وروابط الفيديوهات.

> **تلميح:** يمكنك إغلاق النافذة المنبثقة؛ الزحف يستمر في الخلفية.

---

### استخراج نصوص المحاضرات (Windows)

١. انقر على أيقونة CourseLens ← **Transcript helper setup…**  
٢. حمّل برنامج التثبيت لنظام Windows وانقر نقراً مزدوجاً عليه. لا تحتاج صلاحيات المدير.  
٣. انقر **Check my installation** للتحقق.  
٤. أعد الزحف أو استخدم **Resume crawl** — ستظهر النصوص في الحزمة تلقائياً.

---

### الملف الشخصي للطالب

انقر **Student profile** (أسفل يمين النافذة المنبثقة) لتعيين تخصصك ورموز مساقاتك ولغتك. تستخدم الإضافة هذه المعلومات لاختيار حزمة السياق المناسبة.

---

### الأسئلة الشائعة

**هل تصل الإضافة إلى كلمة المرور؟**  
لا. تُنفَّذ الطلبات داخل المتصفح باستخدام جلسة المستخدم الموجودة.

**هل تُرسَل بياناتي إلى الخارج؟**  
لا. كل شيء يُخزَّن محلياً في `chrome.storage.local`. لا خوادم، لا حسابات، لا رفع.

**ماذا أفعل إذا توقف الزحف؟**  
تأكد أنك مسجّل دخول على `elearning.htu.edu.jo`، ثم انقر **Resume crawl**. الصفحات المُلتقطة سابقاً لا تُعاد.

**هل يعمل على macOS/Linux؟**  
نعم لصفحات eLearning. المساعد المحلي للنصوص (Whisper) يعمل أيضاً على macOS/Linux عبر `install.sh`.
