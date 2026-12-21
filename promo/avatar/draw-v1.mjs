// Draws the cartoon presenter as SVG: one face, swappable mouth/brows per expression.
import { writeFileSync } from "node:fs";

const INK = "#17141a", SKIN = "#e8b48c", SHADE = "#d39a72", HAIR = "#1c1518", RED = "#e0262f";
const s = (w = 9) => `stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const mouths = {
  happy: `<path d="M322 560 Q400 572 478 560 Q462 626 400 628 Q338 626 322 560Z" fill="#6b1d26" ${s(8)}/>
    <path d="M334 564 Q400 575 466 564 L458 584 Q400 594 342 584Z" fill="#fff"/>`,
  talk: `<ellipse cx="400" cy="586" rx="42" ry="34" fill="#6b1d26" ${s(8)}/><path d="M370 567 Q400 560 430 567 L425 576 Q400 572 375 576Z" fill="#fff"/>`,
  shock: `<ellipse cx="400" cy="594" rx="38" ry="52" fill="#6b1d26" ${s(8)}/>`,
};
const brows = {
  happy: ["M262 362 Q308 338 362 356", "M438 356 Q492 338 538 362"],
  talk: ["M262 360 Q310 344 362 362", "M438 348 Q492 324 540 350"],
  shock: ["M262 336 Q310 300 362 326", "M438 326 Q490 300 538 336"],
};

export function avatar(mood = "happy", animated = false) {
  const eyeR = mood === "shock" ? 17 : 13;
  const [bl, br] = brows[mood];
  return `<g>
  <!-- shirt -->
  <path d="M110 1000 Q120 800 250 760 L330 728 Q400 790 470 728 L550 760 Q680 800 690 1000Z" fill="${RED}" ${s()}/>
  <path d="M322 732 Q400 808 478 732" fill="none" ${s()}/>
  <g transform="translate(505 860)"><path d="M0 28 Q42 -8 84 28 Q42 64 0 28Z" fill="#fff"/><circle cx="42" cy="28" r="16" fill="${INK}"/><circle cx="47" cy="23" r="5" fill="#fff"/></g>
  <!-- neck -->
  <path d="M342 640 L338 736 Q400 788 462 736 L458 640Z" fill="${SHADE}" ${s()}/>
  <!-- ears -->
  <path d="M232 420 Q185 405 194 470 Q205 522 246 512" fill="${SKIN}" ${s()}/>
  <path d="M568 420 Q615 405 606 470 Q595 522 554 512" fill="${SKIN}" ${s()}/>
  <!-- head -->
  <path d="M232 340 Q232 200 400 200 Q568 200 568 340 L562 500 Q550 600 478 658 Q440 690 400 690 Q360 690 322 658 Q250 600 238 500Z" fill="${SKIN}" ${s()}/>
  <!-- beard -->
  <path d="M240 470 Q252 560 312 590 Q318 540 360 534 Q400 546 440 534 Q482 540 488 590 Q548 560 560 470 L562 500 Q550 600 478 658 Q440 690 400 690 Q360 690 322 658 Q250 600 238 500Z" fill="${HAIR}" opacity=".82"/>
  <path d="M340 544 Q372 526 400 538 Q428 526 460 544 Q430 556 400 550 Q370 556 340 544Z" fill="${HAIR}"/>
  <!-- hair -->
  <path d="M230 392 Q196 236 282 184 Q298 128 396 134 Q452 100 522 140 Q596 172 586 270 Q592 330 570 392 L550 312 Q536 268 500 262 Q420 290 322 262 Q276 262 254 306Z" fill="${HAIR}" ${s()}/>
  <path d="M330 190 Q400 150 490 170 M372 222 Q440 196 520 214" fill="none" stroke="#4a3a40" stroke-width="10" stroke-linecap="round"/>
  <!-- brows -->
  <path d="${bl}" fill="none" stroke="${HAIR}" stroke-width="20" stroke-linecap="round"/>
  <path d="${br}" fill="none" stroke="${HAIR}" stroke-width="20" stroke-linecap="round"/>
  <!-- eyes and glasses -->
  <circle cx="315" cy="415" r="${eyeR}" fill="${INK}"/><circle cx="485" cy="415" r="${eyeR}" fill="${INK}"/>
  <circle cx="320" cy="410" r="4" fill="#fff"/><circle cx="490" cy="410" r="4" fill="#fff"/>
  <path d="M252 388 H376 V438 Q374 464 346 466 H286 Q256 464 254 438Z M424 388 H548 L546 438 Q544 464 514 466 H454 Q426 464 424 438Z" fill="#bfe3ff" fill-opacity=".14" ${s(5)}/>
  <path d="M248 388 H378 M422 388 H552 M376 398 Q400 386 424 398 M250 392 L218 424 M550 392 L582 424" fill="none" ${s(13)}/>
  <!-- nose -->
  <path d="M404 432 Q392 488 378 500 Q398 520 424 504" fill="none" ${s(8)}/>
  ${animated ? [`<path d="M348 576 Q400 612 452 576 Q400 590 348 576Z" fill="#b4565c" ${s(7)}/>`, mouths.talk.replace(/ry="34"/, "ry=\"20\""), mouths.happy].map((m, i) => `<g class="m${i}" opacity="${i ? 0 : 1}">${m}</g>`).join("") : mouths[mood]}
</g>`;
}

if (process.argv[1]?.endsWith("draw.mjs")) {
const labels = ["happy", "talk", "shock"];
writeFileSync(new URL("sheet.svg", import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 1060" width="1800" height="795"><rect width="2400" height="1060" fill="#f2f3f5"/>` +
  labels.map((m, i) => `<g transform="translate(${i * 800} 0)">${avatar(m)}<text x="400" y="1045" text-anchor="middle" font-family="monospace" font-size="36" fill="#8c8c98">${m}</text></g>`).join("") +
  `</svg>`);
}
