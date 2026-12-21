// The cartoon presenter, traced from the owner's photo (face coordinates = a 780x960 face crop).
import { writeFileSync } from "node:fs";

const LINE = "#2b1a16", SKIN = "#dfa37c", SHADE = "#c4835f", LIGHT = "#edbb96", HAIR = "#1f1614", HAIR2 = "#4a342c";
const RED = "#e0262f", RED2 = "#b81a24";
const s = (w = 6, c = LINE) => `stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const teeth = `<path d="M296 562 Q376 572 456 552 Q438 590 378 596 Q322 598 296 562Z" fill="#6e2a2c" ${s(5)}/>
  <path d="M305 564 Q376 573 448 556 Q436 578 378 582 Q326 584 305 564Z" fill="#fffaf4"/>
  <path d="M340 570v12M376 572v11M412 567v12" ${s(2, "#d9c9c0")}/>
  <path d="M306 590 Q378 628 448 582" fill="none" ${s(7, "#b9655c")}/>`;
const mouths = {
  closed: `<path d="M298 562 Q376 582 456 550 Q430 588 378 592 Q326 592 298 562Z" fill="#b9655c" ${s(5)}/><path d="M298 562 Q376 582 456 550" fill="none" ${s(5)}/>`,
  half: `<path d="M314 560 Q376 550 438 552 Q430 600 378 604 Q326 602 314 560Z" fill="#6e2a2c" ${s(5)}/><path d="M322 561 Q376 553 430 555 L424 570 Q376 574 330 572Z" fill="#fffaf4"/>`,
  happy: teeth,
  shock: `<ellipse cx="376" cy="594" rx="44" ry="52" fill="#6e2a2c" ${s(7, "#b9655c")}/>`,
};

export function avatar(mood = "happy", animated = false) {
  const lift = mood === "shock" ? -26 : mood === "talk" ? -8 : 0;
  const eye = (x, y) => `<g transform="translate(${x} ${y})">
    <path d="M-38 3 Q-6 ${mood === "shock" ? -34 : -24} 36 -2 Q4 ${mood === "shock" ? 28 : 18} -38 3Z" fill="#fffaf4"/>
    <circle cx="0" cy="-3" r="${mood === "shock" ? 17 : 15}" fill="#3b2016"/><circle cx="0" cy="-3" r="7" fill="#120a08"/><circle cx="6" cy="-9" r="4.5" fill="#fff"/>
    <path d="M-40 3 Q-6 ${mood === "shock" ? -38 : -28} 39 -2" fill="none" ${s(6)}/></g>`;
  let mouth = animated
    ? [mouths.closed, mouths.half, mouths.happy].map((m, i) => `<g class="m${i}" opacity="${i ? 0 : 1}">${m}</g>`).join("")
    : mouths[mood === "talk" ? "half" : mood];
  mouth = `<g transform="translate(376 570) scale(1.18 1.14) translate(-376 -570)">${mouth}</g>`;
  return `<g>
  <!-- shoulders, in the 800x1000 frame -->
  <path d="M62 1000 Q84 812 236 766 L322 722 Q405 812 494 690 L580 728 Q722 784 744 1000Z" fill="${RED}" ${s(8)}/>
  <path d="M236 766 Q212 870 214 1000M590 734 Q606 870 596 1000" fill="none" ${s(5, RED2)}/>
  <g transform="translate(486 866)"><path d="M0 28 Q42 -8 84 28 Q42 64 0 28Z" fill="#fff"/><circle cx="42" cy="28" r="16" fill="#17141a"/><circle cx="47" cy="23" r="5" fill="#fff"/></g>
  <g transform="translate(80 52) scale(.82)">
    <!-- neck -->
    <path d="M232 640 L240 840 Q300 952 392 956 Q520 930 622 786 L560 600Z" fill="${SKIN}" ${s()}/>
    <path d="M236 664 Q300 790 392 794 Q490 780 570 640 L566 720 Q490 850 392 862 Q296 858 238 760Z" fill="${SHADE}"/>
    <path d="M232 824 Q300 950 392 956 Q520 934 626 784" fill="none" ${s(26, RED2)}/>
    <!-- ears -->
    <path d="M186 430 Q140 396 138 448 Q146 540 176 582 Q196 602 204 578Z" fill="${SKIN}" ${s()}/>
    <path d="M152 450 Q172 452 176 500 Q180 530 190 548" fill="none" ${s(5, SHADE)}/>
    <path d="M596 402 Q650 350 668 398 Q674 440 644 512 Q622 556 594 548Z" fill="${SKIN}" ${s()}/>
    <path d="M648 402 Q624 408 622 446 Q626 476 610 500" fill="none" ${s(5, SHADE)}/>
    <!-- face -->
    <path d="M168 340 Q168 190 300 150 Q430 110 540 180 Q612 240 608 380 Q612 500 580 590 Q540 670 450 748 Q408 772 372 770 Q318 768 278 738 Q208 670 188 590 Q166 500 168 340Z" fill="${SKIN}" ${s()}/>
    <path d="M608 380 Q612 500 580 590 Q540 670 450 748 Q530 640 546 540 Q562 430 540 300Z" fill="${SHADE}" opacity=".55"/>
    <ellipse cx="348" cy="262" rx="112" ry="40" fill="${LIGHT}" opacity=".6"/>
    <ellipse cx="244" cy="490" rx="44" ry="26" fill="${LIGHT}" opacity=".7"/><ellipse cx="512" cy="468" rx="44" ry="26" fill="${LIGHT}" opacity=".7"/>
    <!-- short beard: thin on the cheeks, full on the chin -->
    <path d="M178 480 Q190 560 236 614 Q262 640 286 632 Q300 672 376 672 Q450 668 472 620 Q540 590 576 500 L600 430 Q606 510 580 590 Q540 670 450 748 Q408 772 372 770 Q318 768 278 738 Q208 670 188 590Z" fill="${HAIR}" opacity=".3"/>
    <path d="M214 604 Q262 672 300 690 Q372 716 450 684 Q500 650 556 586 Q522 678 450 742 Q408 770 372 768 Q318 766 280 736 Q240 690 214 604Z" fill="${HAIR}" opacity=".85"/>
    <path d="M348 626 Q376 640 406 622 Q396 662 376 664 Q356 662 348 626Z" fill="${HAIR}" opacity=".8"/>
    <!-- mustache -->
    <path d="M262 572 Q284 530 340 524 Q362 520 376 528 Q392 518 416 518 Q468 520 494 556 Q512 600 500 634 Q484 590 462 552 Q420 540 378 546 Q334 544 292 558 Q272 590 262 626 Q250 602 262 572Z" fill="${HAIR}" opacity=".62"/>
    ${mouth}
    <!-- hair: short faded sides, textured top swept up -->
    <path d="M170 410 Q138 300 152 228 Q166 140 250 92 Q270 58 322 52 Q352 26 402 40 Q444 28 478 56 Q540 62 566 108 Q622 150 626 236 Q640 310 606 410 L588 372 Q590 300 560 268 Q540 238 502 226 Q452 196 404 204 Q356 226 300 204 Q266 188 252 214 Q204 232 196 300 Q182 340 188 392Z" fill="${HAIR}" ${s(5, HAIR)}/>
    <path d="M168 300 Q176 340 186 392 L170 410 Q150 350 156 300ZM604 290 Q610 340 590 374 L606 410 Q630 350 626 280Z" fill="${HAIR2}"/>
    <path d="M232 160 Q272 96 338 90M262 182 Q316 108 410 82M318 184 Q384 116 478 104M392 180 Q450 134 532 140M470 190 Q520 168 568 186" fill="none" ${s(9, HAIR2)}/>
    <path d="M290 208 Q300 186 322 182 Q306 200 308 214ZM398 204 Q420 178 452 182 Q426 192 420 210Z" fill="${HAIR}"/>
    <!-- brows -->
    <g transform="translate(0 ${lift})">
      <path d="M204 336 Q238 304 344 322 L340 340 Q262 328 204 336Z" fill="${HAIR}" ${s(5, HAIR)}/>
      <path d="M394 316 Q480 278 534 306 Q480 306 398 336Z" fill="${HAIR}" ${s(5, HAIR)}/>
    </g>
    ${eye(268, 390)}${eye(464, 372)}
    <!-- nose -->
    <path d="M384 392 Q392 452 418 482 Q426 508 396 510" fill="none" ${s(6, SHADE)}/>
    <path d="M320 490 Q312 514 338 516 Q352 530 372 530 Q392 528 402 512 Q424 512 422 492" fill="none" ${s(6, "#8f5238")}/>
    <!-- browline glasses: heavy dark top, thin metal below -->
    <path d="M178 356 Q260 336 338 348 L332 400 Q322 446 270 450 Q208 452 196 418ZM390 344 Q470 316 544 328 L540 384 Q528 434 474 438 Q414 442 398 402Z" fill="#cfe8ff" fill-opacity=".10" ${s(5, "#8b8580")}/>
    <path d="M174 358 Q256 332 340 347M388 342 Q470 312 548 326" fill="none" ${s(17, "#141a2e")}/>
    <path d="M340 356 Q364 344 390 352" fill="none" ${s(7, "#8b8580")}/>
    <path d="M174 358 L164 392 L178 440M546 328 L604 372 L616 392" fill="none" ${s(11, "#141a2e")}/>
    <path d="M214 368 L240 364M420 356 L446 348" ${s(5, "#ffffff")} opacity=".75"/>
    <circle cx="188" cy="358" r="4" fill="#d7dbe6"/><circle cx="534" cy="329" r="4" fill="#d7dbe6"/>
  </g>
</g>`;
}

if (process.argv[1]?.endsWith("draw.mjs")) {
  const labels = ["happy", "talk", "shock"];
  writeFileSync(new URL("sheet.svg", import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 1060" width="1800" height="795"><rect width="2400" height="1060" fill="#f2f3f5"/>` +
    labels.map((m, i) => `<g transform="translate(${i * 800} 0)">${avatar(m)}<text x="400" y="1045" text-anchor="middle" font-family="monospace" font-size="36" fill="#8c8c98">${m}</text></g>`).join("") +
    `</svg>`);
}
