import "@fontsource/nunito/latin-800.css";
import "@fontsource/nunito/latin-900.css";
import "@fontsource/fredoka/latin-600.css";
import "./style.css";
import {
  createIcons,
  BookOpen,
  Plus,
  Minus,
  LocateFixed,
  X,
  Camera,
  ReceiptText,
  Pencil,
  Check,
  Trash2,
  Utensils,
} from "lucide";
import { journal } from "./journal.js";

const $ = (s) => document.querySelector(s);
const icons = () =>
  createIcons({
    icons: {
      BookOpen,
      Plus,
      Minus,
      LocateFixed,
      X,

      Camera,
      ReceiptText,
      Pencil,
      Check,
      Trash2,

      Utensils,
    },
    attrs: { "stroke-width": 2.5 },
  });
const map = $("#map");
const mapWidth = 1024,
  mapHeight = 683;
const pos = [512, 330];
const menu = journal(icons, pos, (saved) => {
  map.querySelectorAll(".label").forEach((el) => el.remove());

  markers = [];
  for (const p of saved) {
    p.door = grid.get(closest(p.door));
    const el = document.createElement("button");
    el.className = "label";
    el.setAttribute("aria-label", p.name);
    if (p.address) el.title = p.address;
    markers.push({ el, door: p.door });
    el.onclick = () => menu(p);
    map.append(el);
  }
  fitRestaurants();
});
let markers = [];
function layoutMarkers() {
  const size = Math.round(44 * Math.min(1.6, Math.sqrt(zoom)));
  map.style.setProperty("--marker-size", `${size}px`);
  const occupied = [];
  for (const { el, door } of markers) {
    const [x, y] = door.map((n) => n * scale);
    let offset = 0;
    while (
      occupied.some(
        ([a, b]) => Math.abs(a - x) < size && Math.abs(b - y - offset) < size,
      )
    )
      offset = offset <= 0 ? size - offset : -offset;
    occupied.push([x, y + offset]);
    el.style.left = `${x}px`;
    el.style.top = `${y + offset}px`;
  }
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
let zoom = 1,
  scale,
  left,
  top,
  drag,
  panX = 0,
  panY = 0;
icons();
const shore = [
  [196, 254],
  [226, 213],
  [265, 217],
  [299, 199],
  [321, 105],
  [355, 109],
  [382, 134],
  [518, 119],
  [637, 110],
  [682, 152],
  [715, 207],
  [718, 246],
  [696, 265],
  [716, 293],
  [712, 344],
  [733, 357],
  [719, 381],
  [738, 417],
  [764, 449],
  [728, 475],
  [793, 515],
  [765, 568],
  [721, 528],
  [687, 563],
  [705, 589],
  [677, 611],
  [590, 605],
  [507, 618],
  [390, 610],
  [330, 619],
  [253, 594],
  [222, 526],
  [215, 423],
];
const obstacles = [
  [340, 164, 366, 195],
  [597, 131, 623, 160],
  [250, 383, 276, 412],
  [530, 369, 556, 398],
  [667, 484, 692, 514],
  [277, 549, 302, 578],
];
function free([x, y]) {
  let inside = false;
  shore.forEach(([a, b], i) => {
    const [c, d] = shore[(i + 1) % shore.length];
    if (b > y != d > y && x < a + ((c - a) * (y - b)) / (d - b))
      inside = !inside;
  });
  return (
    inside &&
    !obstacles.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b)
  );
}
const grid = new Map();
for (let x = 0; x < mapWidth; x += 5)
  for (let y = 0; y < mapHeight; y += 5)
    if (free([x, y])) grid.set(x * 1000 + y, [x, y]);
function closest(pt) {
  let best = Infinity,
    key;
  for (const [k, v] of grid) {
    const d = dist(pt, v);
    if (d < best) {
      best = d;
      key = k;
    }
  }
  return key;
}
const clamp = (n, max) => Math.max(-max, Math.min(n, max));
const maxZoom = 3.5;
let autoFit = true;
function overviewScale() {
  return Math.min(
    innerWidth / 740,
    innerHeight / (mapHeight + (innerWidth < 700 ? 170 : 20)),
  );
}
function fitRestaurants() {
  autoFit = true;
  zoom = 1;
  panX = panY = 0;
  if (markers.length) {
    const xs = markers.map((m) => m.door[0]);
    const ys = markers.map((m) => m.door[1]);
    const west = Math.min(...xs),
      east = Math.max(...xs);
    const north = Math.min(...ys),
      south = Math.max(...ys);
    const base = overviewScale();
    const fit = Math.min(
      (innerWidth - 152) / Math.max(1, east - west),
      (innerHeight - 320) / Math.max(1, south - north),
    );
    zoom = Math.max(1, Math.min(2.5, fit / base));
    panX = ((mapWidth - west - east) / 2) * base * zoom;
    panY = ((mapHeight - north - south) / 2) * base * zoom + 20;
  }
  camera();
}
function camera() {
  const w = innerWidth,
    h = innerHeight;
  scale = overviewScale() * zoom;
  const width = mapWidth * scale,
    height = mapHeight * scale;
  const padding = Math.min(1, zoom - 1);
  const x = clamp(panX, Math.max(0, (width - w) / 2, width * 0.3 * padding));
  const y = clamp(panY, Math.max(0, (height - h) / 2, height * 0.4 * padding));
  panX = x;
  panY = y;
  left = (w - width) / 2 + x;
  top = (h - height) / 2 + y;
  map.style.cssText = `width:${width}px;height:${height}px;transform:translate(${left}px,${top}px)`;
  $("#minus").disabled = zoom <= 1;
  $("#plus").disabled = zoom >= maxZoom;
  layoutMarkers();
}
function adjust(delta, x = innerWidth / 2, y = innerHeight / 2) {
  autoFit = false;
  const before = zoom;
  zoom = Math.min(maxZoom, Math.max(1, zoom + delta));
  const factor = zoom / before;
  panX = panX * factor + (x - innerWidth / 2) * (1 - factor);
  panY = panY * factor + (y - innerHeight / 2) * (1 - factor);
  if (zoom === 1) panX = panY = 0;
  camera();
}
$("#plus").onclick = () => adjust(0.25);
$("#minus").onclick = () => adjust(-0.25);
$("#center").onclick = fitRestaurants;
window.onresize = () => (autoFit ? fitRestaurants() : camera());
map.onwheel = (e) => {
  e.preventDefault();
  const speed = e.ctrlKey ? 0.01 : e.deltaMode ? 0.04 : 0.002;
  adjust(-e.deltaY * speed, e.clientX, e.clientY);
};
const pointers = new Map();
map.onpointerdown = (e) => {
  if (e.target.closest("button")) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  drag = pointers.size === 1 ? [e.clientX, e.clientY, panX, panY] : null;
  map.setPointerCapture(e.pointerId);
};
map.onpointermove = (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const next = [e.clientX, e.clientY];
  pointers.set(e.pointerId, next);
  if (pointers.size === 2) {
    const other = [...pointers.values()].find((p) => p !== next);
    const ratio = dist(next, other) / Math.max(1, dist(prev, other));
    adjust(
      zoom * (ratio - 1),
      (next[0] + other[0]) / 2,
      (next[1] + other[1]) / 2,
    );
    return;
  }
  if (!drag) return;
  autoFit = false;
  panX = drag[2] + e.clientX - drag[0];
  panY = drag[3] + e.clientY - drag[1];
  camera();
};
map.onpointercancel = (e) => {
  pointers.delete(e.pointerId);
  drag = null;
};
map.onpointerup = (e) => {
  if (!pointers.delete(e.pointerId) || !drag) return;
  const click = dist(drag, [e.clientX, e.clientY]) < 7;
  drag = null;
  if (!click) return;
  const pt = [(e.clientX - left) / scale, (e.clientY - top) / scale];
  if (!free(pt)) return;
  pos.splice(0, 2, ...pt);
  $("#add").click();
};
camera();
