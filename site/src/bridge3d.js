// The signature scene: a suspension bridge drawn in red lines on paper.
// Seen from the front, each tower is the H of the logo. Course pages cross it
// and stack into one file on the far bank. Loaded lazily; everything is driven
// by two numbers from the page: build (0..1, the intro) and journey (0..2).
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

const RED = 0xd22334;
const INK = 0x121216;
const PAPER = 0xf2f3f5;
const TOWER_X = 18;
const TOP = 16.8;
const ANCHOR_X = 38;
const CABLE_Z = 2.2;

// Main span sags to y=2 between the towers; the side spans fall to the anchors.
function cableY(x) {
  const a = Math.abs(x);
  if (a <= TOWER_X) return 2 + (TOP - 0.8 - 2) * (x / TOWER_X) ** 2;
  return 0.6 + (TOP - 0.8 - 0.6) * ((ANCHOR_X - a) / (ANCHOR_X - TOWER_X)) ** 2;
}

function lines(segments, color, width, opacity = 1) {
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(segments);
  const material = new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity, fog: true });
  const mesh = new LineSegments2(geometry, material);
  mesh.userData.total = segments.length / 6;
  geometry.instanceCount = 0;
  return mesh;
}

function buildBridge() {
  const towers = [];
  // Both towers rise together, leg by leg, one unit at a time.
  for (let y = -8; y < TOP; y += 0.8) {
    for (const x of [-TOWER_X, TOWER_X]) for (const z of [-CABLE_Z, CABLE_Z]) towers.push(x, y, z, x, Math.min(TOP, y + 0.8), z);
  }
  for (const x of [-TOWER_X, TOWER_X]) for (const y of [-0.8, 9.5, TOP]) towers.push(x, y, -CABLE_Z, x, y, CABLE_Z);

  const deck = [];
  for (let x = -46; x < 46; x += 2) {
    for (const z of [-2.6, 2.6]) deck.push(x, 0, z, x + 2, 0, z);
    deck.push(x, 0, -2.6, x, 0, 2.6);
    deck.push(x, -0.9, 0, x + 1, 0, 0, x + 1, 0, 0, x + 2, -0.9, 0); // truss under the deck
  }

  const cables = [];
  for (let x = -ANCHOR_X; x < ANCHOR_X; x += 0.5) {
    for (const z of [-CABLE_Z, CABLE_Z]) cables.push(x, cableY(x), z, x + 0.5, cableY(x + 0.5), z);
  }

  const hangers = [];
  for (let x = -ANCHOR_X + 2; x <= ANCHOR_X - 2; x += 2) {
    if (Math.abs(Math.abs(x) - TOWER_X) < 0.5) continue;
    for (const z of [-CABLE_Z, CABLE_Z]) hangers.push(x, cableY(x), z, x, 0, z);
  }

  // Ruled "water" under the bridge and the two banks, like lines on paper.
  const ground = [];
  for (let z = -36; z <= 36; z += 3) ground.push(-80, -8, z, 80, -8, z);
  for (const s of [-1, 1]) for (let z = -20; z <= 20; z += 2.5) ground.push(s * 46, 0, z, s * 80, 0, z);

  return {
    towers: lines(towers, RED, 3.2),
    deck: lines(deck, RED, 1.6),
    cables: lines(cables, RED, 2.6),
    hangers: lines(hangers, RED, 1),
    ground: lines(ground, INK, 1, 0.12),
  };
}

// A course item as a sheet of paper, drawn on a canvas.
function sheetTexture(kind, title, dark) {
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 640;
  const g = c.getContext("2d");
  g.fillStyle = dark ? "#121216" : "#ffffff";
  g.fillRect(0, 0, 480, 640);
  g.fillStyle = "#d22334";
  g.fillRect(0, 0, 480, 14);
  g.font = "700 30px 'Archivo Variable', sans-serif";
  g.fillText(kind, 36, 74);
  g.fillStyle = dark ? "#ffffff" : "#121216";
  g.font = (dark ? "500 28px 'JetBrains Mono Variable', monospace" : "700 44px 'Archivo Variable', sans-serif");
  let y = 140;
  let line = "";
  for (const word of title.split(" ")) {
    const test = line ? line + " " + word : word;
    if (g.measureText(test).width > 400 && line) { g.fillText(line, 36, y); y += dark ? 40 : 52; line = word; } else line = test;
  }
  g.fillText(line, 36, y);
  g.fillStyle = dark ? "rgba(255,255,255,.22)" : "#e3e3e8";
  for (let i = 0; i < (dark ? 9 : 7); i++) g.fillRect(36, y + 50 + i * 40, i % 3 === 2 ? 240 : 408, 12);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const ITEMS = [
  ["PAGE", "Key Concepts in Networking"],
  ["PAGE", "Internet Protocol Version 4 (IPv4) Part 1"],
  ["PPT", "Networks Affect Our Lives"],
  ["PDF", "Assignment Brief"],
  ["TASK", "Task 1: Network types"],
];

// Camera stops: the whole bridge, the near bank, the deck, the far bank.
const STOPS = [
  { pos: [44, 19, 70], look: [-20, 6, 0] },
  { pos: [-60, 5.5, 13], look: [-22, 3, 0] },
  { pos: [-4, 6.5, 14], look: [16, 2.5, 0] },
  { pos: [38, 8.5, 17], look: [50, 3, 0] },
];

export function createBridge(canvas, { mobile = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(PAPER, 70, 150);
  const camera = new THREE.PerspectiveCamera(mobile ? 52 : 38, 1, 0.1, 400);

  const parts = buildBridge();
  Object.values(parts).forEach((m) => scene.add(m));

  const sheets = ITEMS.map(([kind, title]) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.5), new THREE.MeshBasicMaterial({ map: sheetTexture(kind, title), side: THREE.DoubleSide, transparent: true }));
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  const file = new THREE.Mesh(new THREE.PlaneGeometry(5, 6.6), new THREE.MeshBasicMaterial({ map: sheetTexture("networking-fall-27.md", "# Networking-Fall/27 (All sections)", true), side: THREE.DoubleSide, transparent: true }));
  file.position.set(50, 3.6, 0);
  file.rotation.y = -0.35;
  file.scale.setScalar(0.001);
  scene.add(file);

  const posCurve = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...s.pos)));
  const lookCurve = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...s.look)));
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const state = { build: 0, journey: 0 };
  const look = new THREE.Vector3();
  const materials = Object.values(parts).map((m) => m.material);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    materials.forEach((m) => m.resolution.set(w, h));
  }

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const ease = (v) => v * v * (3 - 2 * v);
  const lerp = (a, b, t) => a + (b - a) * t;

  function apply(time) {
    // Intro: towers, then deck, then cables, then hangers.
    const b = state.build;
    const share = (m, from, to) => { m.geometry.instanceCount = Math.round(m.userData.total * ease(clamp((b - from) / (to - from)))); };
    share(parts.towers, 0, 0.35);
    share(parts.deck, 0.2, 0.55);
    share(parts.cables, 0.4, 0.8);
    share(parts.hangers, 0.6, 1);
    share(parts.ground, 0, 0.6);

    // Journey 0..1 is the hero leaving, 1..2 is the crossing.
    const j = state.journey;
    const t = j <= 1 ? (j / 1) * (1 / 3) : 1 / 3 + ((j - 1) / 1) * (2 / 3);
    mouse.x = lerp(mouse.x, mouse.tx, 0.05);
    mouse.y = lerp(mouse.y, mouse.ty, 0.05);
    camera.position.copy(posCurve.getPoint(clamp(t)));
    camera.position.x += mouse.x * 2.2;
    camera.position.y += mouse.y * 1.2;
    if (mobile && j < 1) camera.position.z += 18 * (1 - j);
    look.copy(lookCurve.getPoint(clamp(t)));
    if (mobile && j < 1) look.x = lerp(0, look.x, j);
    camera.lookAt(look);

    const c = clamp(j - 1);
    sheets.forEach((s, i) => {
      const start = 0.04 + i * 0.11;
      const u = clamp((c - start) / 0.42);
      s.visible = u > 0 && c < 0.999 || u >= 1;
      const bob = Math.sin(time * 0.002 + i) * 0.08;
      if (u < 0.8) {
        const k = u / 0.8;
        s.position.set(lerp(-52, 42, k), 2.5 + bob + Math.sin(k * Math.PI) * 0.6, lerp(-0.6, 0.6, (i % 2)));
        s.rotation.set(0, lerp(0.5, -0.4, k), Math.sin(time * 0.0015 + i) * 0.04);
        s.scale.setScalar(1);
      } else {
        const k = ease((u - 0.8) / 0.2);
        s.position.set(lerp(42, 50, k), lerp(2.5, 0.1 + i * 0.07, k), lerp(0, 0, k));
        s.rotation.set(lerp(0, -Math.PI / 2, k), lerp(-0.4, 0, k), lerp(0, i * 0.06, k));
        s.scale.setScalar(lerp(1, 0.9, k));
      }
      s.material.opacity = 1 - clamp((c - 0.9) / 0.08);
    });
    const f = ease(clamp((c - 0.86) / 0.12));
    file.scale.setScalar(Math.max(0.001, f));
    file.position.y = 3.6 + Math.sin(time * 0.0012) * 0.1;
    renderer.render(scene, camera);
  }

  const onMouse = (e) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = -((e.clientY / window.innerHeight) * 2 - 1);
  };
  window.addEventListener("pointermove", onMouse, { passive: true });
  resize();

  return {
    set build(v) { state.build = v; },
    set journey(v) { state.journey = v; },
    render: apply,
    resize,
    dispose() {
      window.removeEventListener("pointermove", onMouse);
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
      renderer.dispose();
    },
  };
}
