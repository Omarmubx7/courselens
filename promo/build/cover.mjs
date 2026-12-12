// Reel cover (English), 1080x1920. Everything that matters sits in the middle 1080x1080,
// so it survives the profile-grid crop. Run from promo/: node build/cover.mjs
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const tiles = Array.from({ length: 165 }, () => "<i></i>").join("");
const eye = "M-440 0Q0-430 440 0Q0 430-440 0Z";
writeFileSync("en/cover.html", `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Archivo;src:url(assets/fonts/archivo-latin-wght-normal.woff2);font-weight:100 900}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;background:#0b0b0f;overflow:hidden;position:relative;font-family:Archivo;color:#fff}
#w{position:absolute;left:-130px;top:-40px;width:1340px;height:2000px;display:grid;grid-template-columns:repeat(11,1fr);grid-template-rows:repeat(15,1fr);gap:16px;transform:rotate(-4deg)}
#w i{background:#24242d;border-radius:16px;position:relative}#w i:after{content:"";position:absolute;left:50%;top:50%;margin:-19px 0 0 -11px;border:solid transparent;border-width:19px 0 19px 30px;border-left-color:#d22334}
.f{position:absolute;inset:0}
#v{background:radial-gradient(900px 780px at 50% 50%,rgba(11,11,15,.97) 45%,rgba(11,11,15,.78) 75%,rgba(11,11,15,.42))}
#g{background:radial-gradient(620px 480px at 50% 49%,rgba(229,50,63,.6),transparent 72%)}
h1{position:absolute;left:0;width:1080px;text-align:center;font-weight:880;letter-spacing:-.05em;line-height:1;white-space:nowrap}
svg{position:absolute;left:40px;top:640px;width:1000px;height:600px;overflow:visible;filter:drop-shadow(0 0 50px rgba(229,50,63,.55))}
#b{position:absolute;left:0;width:1080px;top:1396px;display:flex;justify-content:center;align-items:center;gap:22px;font:780 56px Archivo;letter-spacing:-.03em}#b img{width:78px}
</style><div id="w">${tiles}</div><div id="v" class="f"></div><div id="g" class="f"></div>
<h1 style="top:478px;font-size:166px">165 videos.</h1>
<svg viewBox="-500 -300 1000 600"><defs><clipPath id="c"><path d="${eye}"/></clipPath><radialGradient id="r"><stop offset="0" stop-color="#ff5a66"/><stop offset=".65" stop-color="#d22334"/><stop offset="1" stop-color="#8f0f25"/></radialGradient></defs>
<path d="${eye}" fill="#fff"/><g clip-path="url(#c)"><g stroke="#d22334" stroke-width="5" fill="none" opacity=".55" stroke-linecap="round"><path d="M-430 5C-370-10-350 20-290 5M-352 8C-330 34-300 34-270 52M-340 0C-310-30-280-25-250-50M430-5C370 12 350-18 290-5M352-4C330-34 305-32 270-54M340 4C315 32 285 28 255 48"/></g>
<circle r="190" fill="url(#r)"/><circle r="104" fill="#0b0b0f"/><path d="M-30-50L58 0L-30 50Z" fill="#fff" stroke="#fff" stroke-width="14" stroke-linejoin="round"/><circle cx="88" cy="-96" r="32" fill="#fff"/></g>
<path d="${eye}" fill="none" stroke="#fff" stroke-width="26" stroke-linejoin="round"/></svg>
<h1 style="top:1238px;font-size:122px;color:#ff4656">Exam tomorrow.</h1>
<div id="b"><img src="assets/logo.svg">HTU Bridge</div>`);
const { default: pp } = await import(pathToFileURL(join(process.env.PUPPETEER_CORE, "lib/puppeteer/puppeteer-core.js")).href);
const b = await pp.launch({ executablePath: process.env.CHROME, pipe: true, headless: "shell", args: ["--allow-file-access-from-files", "--hide-scrollbars"] });
const p = await b.newPage(); await p.setViewport({ width: 1080, height: 1920 });
await p.goto(pathToFileURL(join(process.cwd(), "en/cover.html")).href, { waitUntil: "load" });
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: "out/htu-bridge-cover-en.png" }); await b.close();
