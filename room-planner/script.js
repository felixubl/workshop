/* Room Planner. A plan is three lists in centimetres: rooms are polygons along
   the inside face of their walls, openings sit on one wall of one room at a
   distance from that wall's first corner, and furniture is a turned rectangle
   or ellipse. `buildSvg` draws the plan for the screen and for the export, so
   the file is the screen without the grid and the handles. */

const WALL = 10;
const DOOR = 80;
const WINDOW = 120;
const HIT = 8;
// tan 8°: a wall drawn this close to level or plumb is taken to be meant so.
const LOCK = 0.14;
const MIN_SCALE = 0.05;
const MAX_SCALE = 12;
const EXPORT_SCALE = 1;
const STORE = "room-planner";
const HISTORY = 200;

const HINTS = {
  select: "Drag to move. Drag empty space to pan. Pinch or Ctrl + scroll to zoom.",
  room: "Click each corner, then the first one again to close. Or drag a rectangle.",
  door: "Click a wall to put a door in it.",
  window: "Click a wall to put a window in it.",
  measure: "Drag between two points.",
};

const frame = document.getElementById("planFrame");
const svg = document.getElementById("plan");
const hintOut = document.getElementById("hint");
const fileError = document.getElementById("fileError");
const snapIn = document.getElementById("snap");
const modeButtons = Array.from(document.querySelectorAll("[data-use]"));
const addButtons = Array.from(document.querySelectorAll("[data-add]"));
const undoBtn = document.getElementById("undo");
const redoBtn = document.getElementById("redo");
const fileIn = document.getElementById("file");
const panels = {
  plan: document.getElementById("planPanel"),
  room: document.getElementById("roomPanel"),
  opening: document.getElementById("openingPanel"),
  item: document.getElementById("itemPanel"),
};
const roomList = document.getElementById("roomList");
const totalOut = document.getElementById("total");
const roomName = document.getElementById("roomName");
const roomArea = document.getElementById("roomArea");
const wallList = document.getElementById("wallList");
const openingTitle = document.getElementById("openingTitle");
const openingWidth = document.getElementById("openingWidth");
const openingAt = document.getElementById("openingAt");
const swingRow = document.getElementById("swingRow");
const swingButtons = Array.from(document.querySelectorAll("[data-swing]"));
const hingeBtn = document.getElementById("hinge");
const itemName = document.getElementById("itemName");
const itemWidth = document.getElementById("itemWidth");
const itemDepth = document.getElementById("itemDepth");
const itemTurn = document.getElementById("itemTurn");

let plan = { rooms: [], openings: [], items: [] };
let nextId = 1;
let picked = null;
let mode = "select";
let view = { x: 0, y: 0, scale: 1 };
let draft = null;
let ghost = null;
let tape = null;
let drag = null;
let litWall = null;
let wallInputs = [];
let undoStack = [];
let redoStack = [];
let before = null;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function f(n) {
  return String(Math.round(n * 100) / 100);
}

function xy(p) {
  return `${f(p[0])} ${f(p[1])}`;
}

function along(p, v, k) {
  return [p[0] + v[0] * k, p[1] + v[1] * k];
}

function dist(p, q) {
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}

function ring(pts) {
  return `M${pts.map(xy).join("L")}Z`;
}

function esc(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

function tenth(n) {
  return Math.round(n * 10) / 10;
}

function squareMetres(room) {
  return `${(Math.abs(area(room.pts)) / 10000).toFixed(2)} m²`;
}

function step() {
  const s = Number(snapIn.value);
  return Number.isFinite(s) && s > 0 ? s : 0;
}

function snap(v) {
  const s = step();
  return s ? Math.round(v / s) * s : tenth(v);
}

function snapPoint(p) {
  return [snap(p[0]), snap(p[1])];
}

/* ── geometry ───────────────────────────────────────────────────────────── */

function area(pts) {
  let s = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    s += p[0] * q[1] - q[0] * p[1];
  });
  return s / 2;
}

// A room may be traced either way round, so the inward normal takes its side
// from the sign of the area rather than from the order of the corners.
function wallsOf(room) {
  const turn = area(room.pts) < 0 ? -1 : 1;
  return room.pts.map((a, i) => {
    const b = room.pts[(i + 1) % room.pts.length];
    const len = dist(a, b);
    const d = len ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len] : [1, 0];
    return { i, a, b, len, d, n: [-d[1] * turn, d[0] * turn] };
  });
}

// The outside face of the walls, mitred at every corner. The miter is capped,
// so a sharp corner does not throw a spike across the sheet.
function outerFace(room) {
  const walls = wallsOf(room);
  return walls.map((w, i) => {
    const prev = walls[(i + walls.length - 1) % walls.length];
    const m = [prev.n[0] + w.n[0], prev.n[1] + w.n[1]];
    const k = Math.max(0.25, 1 + prev.n[0] * w.n[0] + prev.n[1] * w.n[1]);
    return [w.a[0] - (m[0] / k) * WALL, w.a[1] - (m[1] / k) * WALL];
  });
}

function onWall(p, w) {
  const t = clamp((p[0] - w.a[0]) * w.d[0] + (p[1] - w.a[1]) * w.d[1], 0, w.len);
  return { t, gap: dist(p, along(w.a, w.d, t)) };
}

function nearestWall(p, reach) {
  let best = null;
  plan.rooms.forEach((room) => {
    wallsOf(room).forEach((w) => {
      const hit = onWall(p, w);
      if (hit.gap <= reach && (!best || hit.gap < best.gap)) best = { room, w, t: hit.t, gap: hit.gap };
    });
  });
  return best;
}

function inside(p, pts) {
  let hit = false;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  });
  return hit;
}

// The middle of an L-shaped room can be outside it, so the label goes to the
// sampled point that is furthest from every wall, the most central on a tie.
function labelPoint(pts) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const x1 = Math.max(...xs);
  const y1 = Math.max(...ys);
  const walls = wallsOf({ pts });
  const middle = [(x0 + x1) / 2, (y0 + y1) / 2];
  let best = middle;
  let most = -1;
  for (let i = 1; i < 16; i++) {
    for (let j = 1; j < 16; j++) {
      const q = [x0 + ((x1 - x0) * i) / 16, y0 + ((y1 - y0) * j) / 16];
      if (!inside(q, pts)) continue;
      const gap = Math.min(...walls.map((w) => onWall(q, w).gap));
      if (gap > most + 0.5 || (gap > most - 0.5 && dist(q, middle) < dist(best, middle))) {
        most = Math.max(gap, most);
        best = q;
      }
    }
  }
  return best;
}

// Half the width and depth of the box a turned piece of furniture fills.
function reach(item) {
  const a = (item.turn * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  const hw = item.w / 2;
  const hd = item.d / 2;
  if (item.kind === "round") return [Math.hypot(hw * c, hd * s), Math.hypot(hw * s, hd * c)];
  return [hw * c + hd * s, hw * s + hd * c];
}

function isLevel(w) {
  return Math.abs(w.d[1]) < 1e-6;
}

function isPlumb(w) {
  return Math.abs(w.d[0]) < 1e-6;
}

function overlap(a0, a1, b0, b1) {
  return Math.min(a1, b1) - Math.max(a0, b0) > 0;
}

function closest(best, diff, tol) {
  return Math.abs(diff) < tol && (best === null || Math.abs(diff) < Math.abs(best)) ? diff : best;
}

// Furniture pulled flush against a straight wall when it comes close to one.
function pullToWalls(item, tol) {
  const [hx, hy] = reach(item);
  let bx = null;
  let by = null;
  plan.rooms.forEach((room) => {
    wallsOf(room).forEach((w) => {
      if (isLevel(w) && overlap(item.x - hx, item.x + hx, Math.min(w.a[0], w.b[0]), Math.max(w.a[0], w.b[0]))) {
        by = closest(by, w.a[1] - (item.y - hy), tol);
        by = closest(by, w.a[1] - (item.y + hy), tol);
      } else if (isPlumb(w) && overlap(item.y - hy, item.y + hy, Math.min(w.a[1], w.b[1]), Math.max(w.a[1], w.b[1]))) {
        bx = closest(bx, w.a[0] - (item.x - hx), tol);
        bx = closest(bx, w.a[0] - (item.x + hx), tol);
      }
    });
  });
  if (bx !== null) item.x += bx;
  if (by !== null) item.y += by;
}

// Two rooms side by side are one wall apart, so a dragged room is pulled to
// exactly that distance from a parallel wall of another room.
function pullToRooms(room, shift, orig, tol) {
  const moved = wallsOf({ pts: orig.map((p) => [p[0] + shift[0], p[1] + shift[1]]) });
  let bx = null;
  let by = null;
  plan.rooms.forEach((other) => {
    if (other.id === room.id) return;
    wallsOf(other).forEach((o) => {
      moved.forEach((m) => {
        if (isLevel(m) && isLevel(o) && overlap(Math.min(m.a[0], m.b[0]), Math.max(m.a[0], m.b[0]), Math.min(o.a[0], o.b[0]), Math.max(o.a[0], o.b[0]))) {
          by = closest(by, o.a[1] + WALL - m.a[1], tol);
          by = closest(by, o.a[1] - WALL - m.a[1], tol);
        } else if (isPlumb(m) && isPlumb(o) && overlap(Math.min(m.a[1], m.b[1]), Math.max(m.a[1], m.b[1]), Math.min(o.a[1], o.b[1]), Math.max(o.a[1], o.b[1]))) {
          bx = closest(bx, o.a[0] + WALL - m.a[0], tol);
          bx = closest(bx, o.a[0] - WALL - m.a[0], tol);
        }
      });
    });
  });
  return [shift[0] + (bx || 0), shift[1] + (by || 0)];
}

/* ── the list ───────────────────────────────────────────────────────────── */

function find(list, id) {
  return list.find((thing) => thing.id === id) || null;
}

function pickedThing() {
  if (!picked) return null;
  return find({ room: plan.rooms, opening: plan.openings, item: plan.items }[picked.kind], picked.id);
}

function placeOf(o) {
  const room = find(plan.rooms, o.room);
  const w = room && wallsOf(room)[o.wall];
  return w ? { room, w } : null;
}

function fitOn(o, w, centre, width) {
  o.width = Math.min(width, w.len);
  o.at = clamp(snap(centre - o.width / 2), 0, w.len - o.width);
}

// When a room changes shape, its doors and windows stay where they are in the
// room, on the same wall, rather than at the same distance from a corner that
// has moved.
function hold(room) {
  const walls = wallsOf(room);
  return plan.openings
    .filter((o) => o.room === room.id && walls[o.wall])
    .map((o) => ({ o, centre: along(walls[o.wall].a, walls[o.wall].d, o.at + o.width / 2), width: o.width }));
}

function rehang(room, held) {
  const walls = wallsOf(room);
  held.forEach(({ o, centre, width }) => {
    const w = walls[o.wall];
    o.width = Math.min(width, w.len);
    o.at = clamp(onWall(centre, w).t - o.width / 2, 0, w.len - o.width);
  });
}

/* ── history and storage ────────────────────────────────────────────────── */

function begin() {
  if (before === null) before = JSON.stringify(plan);
}

function settle() {
  if (before === null) return;
  const now = JSON.stringify(plan);
  if (now !== before) {
    undoStack.push(before);
    if (undoStack.length > HISTORY) undoStack.shift();
    redoStack = [];
    store(now);
  }
  before = null;
  syncHistory();
}

function change(fn) {
  begin();
  fn();
  settle();
  inspect();
  render();
}

function restore(json) {
  plan = JSON.parse(json);
  if (!pickedThing()) picked = null;
  store(json);
  syncHistory();
  inspect();
  render();
}

function undo() {
  settle();
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(plan));
  restore(undoStack.pop());
}

function redo() {
  settle();
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(plan));
  restore(redoStack.pop());
}

function syncHistory() {
  undoBtn.disabled = !undoStack.length;
  redoBtn.disabled = !redoStack.length;
}

function store(json) {
  try {
    localStorage.setItem(STORE, json);
  } catch (err) {
    /* A full or blocked store costs the autosave. Save still writes a file. */
  }
}

function stored() {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? normalise(JSON.parse(raw)) : null;
  } catch (err) {
    return null;
  }
}

// Whatever arrives from a file or from storage is rebuilt field by field, so a
// plan that loads is a plan every function here can draw.
function normalise(raw) {
  const num = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error("not a number");
    return n;
  };
  if (!raw || !Array.isArray(raw.rooms)) throw new Error("not a plan");
  const rooms = raw.rooms.map((r) => ({
    id: num(r.id),
    name: String(r.name ?? ""),
    pts: r.pts.map((p) => [num(p[0]), num(p[1])]),
  }));
  if (rooms.some((r) => r.pts.length < 3)) throw new Error("not a room");
  const corners = new Map(rooms.map((r) => [r.id, r.pts.length]));
  const openings = (raw.openings || [])
    .map((o) => ({
      id: num(o.id),
      kind: o.kind === "window" ? "window" : "door",
      room: num(o.room),
      wall: num(o.wall),
      at: num(o.at),
      width: Math.max(1, num(o.width)),
      hinge: o.hinge ? 1 : 0,
      swing: o.swing === "out" ? "out" : "in",
    }))
    .filter((o) => o.wall >= 0 && o.wall < (corners.get(o.room) || 0));
  const items = (raw.items || []).map((it) => ({
    id: num(it.id),
    kind: it.kind === "round" ? "round" : "rect",
    name: String(it.name ?? ""),
    x: num(it.x),
    y: num(it.y),
    w: Math.max(1, num(it.w)),
    d: Math.max(1, num(it.d)),
    turn: num(it.turn ?? 0),
  }));
  return { rooms, openings, items };
}

function countIds() {
  const ids = [...plan.rooms, ...plan.openings, ...plan.items].map((thing) => thing.id);
  nextId = Math.max(nextId, 1 + Math.max(0, ...ids));
}

/* ── the drawing ────────────────────────────────────────────────────────── */

// One list of inks for the screen and the file. The screen reads the tokens
// live, so the plan follows the page's mode; the file gets their light values.
const PAINT = [
  ["ground", "fill:@sunk"],
  ["grid", "fill:none;stroke:@hair"],
  ["grid-m", "fill:none;stroke:@line"],
  ["floor", "fill:@surface"],
  ["wall", "fill:@edge;fill-rule:evenodd"],
  ["gap", "fill:@surface"],
  ["ink", "fill:none;stroke:@ink"],
  ["swing", "fill:none;stroke:@muted"],
  ["item", "fill:@tint;stroke:@ink"],
  ["name", "fill:@ink;font-family:@font-body"],
  ["dim", "fill:@muted;font-family:@font-mono"],
  ["pick", "fill:none;stroke:@plate-3"],
  ["pick-fill", "fill:@selection;stroke:@plate-3"],
  ["handle", "fill:@surface;stroke:@plate-3"],
  ["ghost", "fill:none;stroke:@plate-3"],
  ["hit", "fill:transparent;stroke:transparent"],
];

function paintCss(scope, resolve) {
  return PAINT.map(([cls, rule]) => `${scope}.${cls}{${rule.replace(/@([a-z0-9-]+)/g, (m, token) => resolve(token))}}`).join("\n");
}

// The light values are read from the token sheets' :root rules rather than by
// switching the page's mode for a moment, which would run every transition.
function lightTokens() {
  const found = {};
  const walk = (sheet) => {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch (err) {
      return;
    }
    Array.from(rules).forEach((rule) => {
      if (rule.styleSheet) walk(rule.styleSheet);
      else if (rule.selectorText === ":root") {
        Array.from(rule.style).forEach((name) => {
          if (name.startsWith("--pp-")) found[name] = rule.style.getPropertyValue(name).trim();
        });
      }
    });
  };
  Array.from(document.styleSheets).forEach(walk);
  const resolve = (value, depth) =>
    depth > 8 ? value : value.replace(/var\((--pp-[a-z0-9-]+)\)/g, (m, name) => resolve(found[name] ?? m, depth + 1));
  return (token) => resolve(found[`--pp-${token}`] ?? "", 0);
}

function text(cls, p, size, content, turn) {
  const rot = turn ? ` transform="rotate(${f(turn)} ${xy(p)})"` : "";
  return `<text class="${cls}" x="${f(p[0])}" y="${f(p[1])}" font-size="${f(size)}" text-anchor="middle" dominant-baseline="central"${rot}>${esc(content)}</text>`;
}

function line(cls, a, b, width) {
  return `<path class="${cls}" d="M${xy(a)}L${xy(b)}" stroke-width="${f(width)}"/>`;
}

function grid(box, scale) {
  const out = [];
  const lines = (gap, cls) => {
    const d = [];
    for (let x = Math.ceil(box[0] / gap) * gap; x <= box[0] + box[2]; x += gap) d.push(`M${f(x)} ${f(box[1])}V${f(box[1] + box[3])}`);
    for (let y = Math.ceil(box[1] / gap) * gap; y <= box[1] + box[3]; y += gap) d.push(`M${f(box[0])} ${f(y)}H${f(box[0] + box[2])}`);
    out.push(`<path class="${cls}" d="${d.join("")}" stroke-width="${f(1 / scale)}"/>`);
  };
  if (10 * scale >= 7) lines(10, "grid");
  lines(100 * scale >= 7 ? 100 : 1000, "grid-m");
  return out.join("");
}

function openingSvg(o, w, u) {
  const out = [-w.n[0], -w.n[1]];
  const p0 = along(w.a, w.d, o.at);
  const p1 = along(w.a, w.d, o.at + o.width);
  const e = u(0.6);
  const patch = [along(p0, w.n, e), along(p1, w.n, e), along(p1, out, WALL + e), along(p0, out, WALL + e)];
  const parts = [`<path class="gap" d="${ring(patch)}"/>`];
  parts.push(line("ink", p0, along(p0, out, WALL), u(1)), line("ink", p1, along(p1, out, WALL), u(1)));
  if (o.kind === "window") {
    [0, WALL / 2, WALL].forEach((k) => parts.push(line("ink", along(p0, out, k), along(p1, out, k), u(1))));
  } else {
    const side = o.swing === "out" ? out : w.n;
    const face = o.swing === "out" ? WALL : 0;
    const hinge = along(o.hinge ? p1 : p0, out, face);
    const shut = along(o.hinge ? p0 : p1, out, face);
    const tip = along(hinge, side, o.width);
    const cross = (tip[0] - hinge[0]) * (shut[1] - hinge[1]) - (tip[1] - hinge[1]) * (shut[0] - hinge[0]);
    parts.push(line("ink", hinge, tip, u(1.5)));
    parts.push(`<path class="swing" d="M${xy(tip)}A${f(o.width)} ${f(o.width)} 0 0 ${cross > 0 ? 1 : 0} ${xy(shut)}" stroke-width="${f(u(1))}"/>`);
  }
  return parts.join("");
}

function openingPatch(o, w, inward, outward) {
  const p0 = along(w.a, w.d, o.at);
  const p1 = along(w.a, w.d, o.at + o.width);
  const out = [-w.n[0], -w.n[1]];
  return ring([along(p0, w.n, inward), along(p1, w.n, inward), along(p1, out, outward), along(p0, out, outward)]);
}

// The two stretches of wall either side of an opening, measured inside the
// room. The first is what "From corner" holds.
function openingDims(o, w, u) {
  const parts = [];
  const off = u(28);
  [
    [0, o.at],
    [o.at + o.width, w.len],
  ].forEach(([t0, t1]) => {
    if (t1 - t0 < 0.5) return;
    const a = along(along(w.a, w.d, t0), w.n, off);
    const b = along(along(w.a, w.d, t1), w.n, off);
    parts.push(line("pick", a, b, u(1)));
    parts.push(line("pick", along(a, w.n, -u(5)), along(a, w.n, u(5)), u(1)));
    parts.push(line("pick", along(b, w.n, -u(5)), along(b, w.n, u(5)), u(1)));
    parts.push(text("dim", along(along(w.a, w.d, (t0 + t1) / 2), w.n, off + u(10)), u(11), String(tenth(t1 - t0)), readable(w.d)));
  });
  return parts.join("");
}

// Text along a wall reads left to right, or bottom to top on a plumb wall.
function readable(d) {
  let deg = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
  if (deg >= 89.99) deg -= 180;
  else if (deg < -90.01) deg += 180;
  return deg;
}

function itemSvg(it, cls, width, attrs) {
  const shape =
    it.kind === "round"
      ? `<ellipse rx="${f(it.w / 2)}" ry="${f(it.d / 2)}"/>`
      : `<rect x="${f(-it.w / 2)}" y="${f(-it.d / 2)}" width="${f(it.w)}" height="${f(it.d)}"/>`;
  return `<g class="${cls}" transform="translate(${xy([it.x, it.y])}) rotate(${f(it.turn)})" stroke-width="${f(width)}"${attrs}>${shape}</g>`;
}

// Labels are sized in screen pixels, so they are only drawn where they fit.
function itemLabel(it, u, scale) {
  const [hx, hy] = reach(it);
  const space = [2 * hx * scale - 8, 2 * hy * scale];
  const dims = `${tenth(it.w)} × ${tenth(it.d)}`;
  const name = it.name.trim();
  const nameFits = name && name.length * 6.4 < space[0] && space[1] >= 18;
  const sizeFits = dims.length * 6.6 < space[0] && space[1] >= (nameFits ? 36 : 18);
  const c = [it.x, it.y];
  const parts = [];
  if (nameFits) parts.push(text("name", sizeFits ? along(c, [0, 1], -u(8)) : c, u(12.5), name));
  if (sizeFits) parts.push(text("dim", nameFits ? along(c, [0, 1], u(9)) : c, u(11), dims));
  return parts.join("");
}

function roomLabels(room, u, scale) {
  const parts = [];
  wallsOf(room).forEach((w) => {
    if (w.len * scale < 40) return;
    const mid = along(along(w.a, w.d, w.len / 2), w.n, u(11));
    parts.push(text("dim", mid, u(11), String(tenth(w.len)), readable(w.d)));
  });
  const xs = room.pts.map((p) => p[0]);
  if ((Math.max(...xs) - Math.min(...xs)) * scale > 70) {
    const c = labelPoint(room.pts);
    if (room.name.trim()) parts.push(text("name", along(c, [0, 1], -u(9)), u(13.5), room.name.trim()));
    parts.push(text("dim", room.name.trim() ? along(c, [0, 1], u(9)) : c, u(11), squareMetres(room)));
  }
  return parts.join("");
}

function chromeSvg(u) {
  const marks = [];
  const hits = [];
  const thing = pickedThing();
  const dash = `stroke-dasharray="${f(u(5))} ${f(u(4))}"`;

  if (picked && picked.kind === "room" && thing) {
    const walls = wallsOf(thing);
    marks.push(`<path class="pick" d="${ring(thing.pts)}" stroke-width="${f(u(2))}"/>`);
    if (walls[litWall]) marks.push(line("pick", walls[litWall].a, walls[litWall].b, u(5)));
    const band = Math.max(WALL, u(14));
    walls.forEach((w) => {
      const off = [-w.n[0] * (band / 2), -w.n[1] * (band / 2)];
      hits.push(`<path class="hit" d="M${xy(along(w.a, off, 1))}L${xy(along(w.b, off, 1))}" stroke-width="${f(band)}" data-hit="wall:${w.i}"/>`);
    });
  }

  plan.openings.forEach((o) => {
    const at = placeOf(o);
    if (at) hits.push(`<path class="hit" d="${openingPatch(o, at.w, u(6), Math.max(WALL, u(8)) + u(6))}" data-hit="opening:${o.id}"/>`);
  });

  if (picked && picked.kind === "room" && thing) {
    const s = u(10);
    thing.pts.forEach((p, i) => {
      hits.push(`<rect class="handle" x="${f(p[0] - s / 2)}" y="${f(p[1] - s / 2)}" width="${f(s)}" height="${f(s)}" stroke-width="${f(u(1.5))}" data-hit="corner:${i}"/>`);
    });
  }
  if (picked && picked.kind === "item" && thing) marks.push(itemSvg(thing, "pick", u(2), ""));
  if (picked && picked.kind === "opening" && thing) {
    const at = placeOf(thing);
    if (at) {
      marks.push(`<path class="pick-fill" d="${openingPatch(thing, at.w, 0, WALL)}" stroke-width="${f(u(1.5))}"/>`);
      marks.push(openingDims(thing, at.w, u));
    }
  }

  if (ghost) {
    marks.push(`<g opacity="0.6">${openingSvg(ghost, ghost.w, u)}</g>`);
    marks.push(openingDims(ghost, ghost.w, u));
  }

  if (draft && draft.rect) {
    const [a, b] = draft.rect;
    const pts = [a, [b[0], a[1]], b, [a[0], b[1]]];
    marks.push(`<path class="ghost" d="${ring(pts)}" stroke-width="${f(u(1.5))}" ${dash}/>`);
    marks.push(text("dim", [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], u(12), `${tenth(Math.abs(b[0] - a[0]))} × ${tenth(Math.abs(b[1] - a[1]))}`));
  } else if (draft) {
    const pts = draft.at ? [...draft.pts, draft.at] : draft.pts;
    marks.push(`<path class="ghost" d="M${pts.map(xy).join("L")}" stroke-width="${f(u(1.5))}" ${dash}/>`);
    marks.push(`<circle class="handle" cx="${f(pts[0][0])}" cy="${f(pts[0][1])}" r="${f(u(5))}" stroke-width="${f(u(1.5))}"/>`);
    if (draft.at && pts.length > 1) {
      const a = pts[pts.length - 2];
      const len = dist(a, draft.at);
      if (len > 0.5) {
        const d = [(draft.at[0] - a[0]) / len, (draft.at[1] - a[1]) / len];
        const mid = along([(a[0] + draft.at[0]) / 2, (a[1] + draft.at[1]) / 2], [-d[1], d[0]], u(12));
        marks.push(text("dim", mid, u(12), String(tenth(len)), readable(d)));
      }
    }
  }

  if (tape) {
    const len = dist(tape.a, tape.b);
    marks.push(line("pick", tape.a, tape.b, u(1.5)));
    if (len > 0.5) {
      const d = [(tape.b[0] - tape.a[0]) / len, (tape.b[1] - tape.a[1]) / len];
      const n = [-d[1], d[0]];
      [tape.a, tape.b].forEach((p) => marks.push(line("pick", along(p, n, -u(6)), along(p, n, u(6)), u(1.5))));
      marks.push(text("dim", along([(tape.a[0] + tape.b[0]) / 2, (tape.a[1] + tape.b[1]) / 2], n, -u(12)), u(12), `${tenth(len)} cm`, readable(d)));
    }
  }

  return `${hits.join("")}<g pointer-events="none">${marks.join("")}</g>`;
}

function buildSvg({ chrome, scale, box }) {
  const u = (n) => n / scale;
  const hit = (key) => (chrome ? ` data-hit="${key}"` : "");
  const out = [`<rect class="ground" x="${f(box[0])}" y="${f(box[1])}" width="${f(box[2])}" height="${f(box[3])}"/>`];
  if (chrome) out.push(grid(box, scale));
  plan.rooms.forEach((r) => out.push(`<path class="floor" d="${ring(r.pts)}"${hit(`room:${r.id}`)}/>`));
  plan.rooms.forEach((r) => out.push(`<path class="wall" d="${ring(r.pts)}${ring(outerFace(r))}"${hit(`room:${r.id}`)}/>`));
  plan.openings.forEach((o) => {
    const at = placeOf(o);
    if (at) out.push(openingSvg(o, at.w, u));
  });
  plan.items.forEach((it) => out.push(itemSvg(it, "item", u(1.25), hit(`item:${it.id}`))));
  const labels = plan.rooms.map((r) => roomLabels(r, u, scale)).concat(plan.items.map((it) => itemLabel(it, u, scale)));
  out.push(`<g pointer-events="none">${labels.join("")}</g>`);
  if (chrome) out.push(chromeSvg(u));
  return out.join("");
}

function size() {
  const box = svg.getBoundingClientRect();
  return [box.width || 1, box.height || 1];
}

function render() {
  const [W, H] = size();
  const box = [view.x, view.y, W / view.scale, H / view.scale];
  svg.setAttribute("viewBox", box.map(f).join(" "));
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg">${buildSvg({ chrome: true, scale: view.scale, box })}</svg>`,
    "image/svg+xml"
  );
  svg.replaceChildren(...Array.from(doc.documentElement.childNodes, (n) => document.importNode(n, true)));
  svg.setAttribute("aria-label", `Floor plan: ${plan.rooms.length} rooms, ${plan.openings.length} doors and windows, ${plan.items.length} pieces of furniture`);
}

/* ── the view ───────────────────────────────────────────────────────────── */

function toWorld(evt) {
  const box = svg.getBoundingClientRect();
  return [view.x + (evt.clientX - box.left) / view.scale, view.y + (evt.clientY - box.top) / view.scale];
}

function zoomAt(sx, sy, factor) {
  const wx = view.x + sx / view.scale;
  const wy = view.y + sy / view.scale;
  view.scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
  view.x = wx - sx / view.scale;
  view.y = wy - sy / view.scale;
  render();
}

function extent() {
  const xs = [];
  const ys = [];
  const grow = (p) => {
    xs.push(p[0]);
    ys.push(p[1]);
  };
  plan.rooms.forEach((r) => outerFace(r).forEach(grow));
  plan.items.forEach((it) => {
    const [hx, hy] = reach(it);
    grow([it.x - hx, it.y - hy]);
    grow([it.x + hx, it.y + hy]);
  });
  plan.openings.forEach((o) => {
    const at = placeOf(o);
    if (!at || o.kind !== "door" || o.swing !== "out") return;
    grow(along(along(at.w.a, at.w.d, o.at), at.w.n, -WALL - o.width));
    grow(along(along(at.w.a, at.w.d, o.at + o.width), at.w.n, -WALL - o.width));
  });
  if (!xs.length) return null;
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}

function fit() {
  const box = extent() || [0, 0, 600, 400];
  const [W, H] = size();
  const pad = 48;
  view.scale = clamp(Math.min((W - 2 * pad) / Math.max(box[2], 1), (H - 2 * pad) / Math.max(box[3], 1)), MIN_SCALE, MAX_SCALE);
  view.x = box[0] + box[2] / 2 - W / 2 / view.scale;
  view.y = box[1] + box[3] / 2 - H / 2 / view.scale;
  render();
}

/* ── editing ────────────────────────────────────────────────────────────── */

function setMode(next) {
  mode = next;
  drag = null;
  draft = null;
  ghost = null;
  if (mode !== "measure") tape = null;
  frame.dataset.using = mode;
  modeButtons.forEach((btn) => {
    const on = btn.dataset.use === mode;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
  hintOut.textContent = HINTS[mode];
  render();
}

function pick(kind, id) {
  picked = kind ? { kind, id } : null;
  litWall = null;
  inspect();
  render();
}

function makeRoom(pts) {
  change(() => {
    const room = { id: nextId++, name: `Room ${plan.rooms.length + 1}`, pts };
    plan.rooms.push(room);
    picked = { kind: "room", id: room.id };
  });
  setMode("select");
}

function draftPoint(p) {
  const q = snapPoint(p);
  const pts = draft.pts;
  const last = pts[pts.length - 1];
  const first = pts[0];
  const dx = q[0] - last[0];
  const dy = q[1] - last[1];
  if (Math.abs(dy) <= Math.abs(dx) * LOCK) q[1] = last[1];
  else if (Math.abs(dx) <= Math.abs(dy) * LOCK) q[0] = last[0];
  // Lined up with the first corner, so the closing wall comes out square too.
  if (pts.length >= 2) {
    const tol = HIT / view.scale;
    if (Math.abs(q[0] - first[0]) < tol) q[0] = first[0];
    if (Math.abs(q[1] - first[1]) < tol) q[1] = first[1];
  }
  return q;
}

// The second click of a double click lands on the corner the first one made,
// which is the other way to close a room.
function addCorner(p) {
  const q = draftPoint(p);
  const pts = draft.pts;
  const closing = dist(q, pts[0]) * view.scale < HIT * 1.5 || dist(q, pts[pts.length - 1]) < 0.5;
  if (pts.length >= 3 && closing) {
    closeDraft();
    return;
  }
  if (dist(q, pts[pts.length - 1]) < 0.5) return;
  pts.push(q);
  draft.at = q;
  render();
}

function closeDraft() {
  const pts = draft.pts;
  draft = null;
  if (pts.length >= 3 && Math.abs(area(pts)) >= 100) makeRoom(pts);
  else setMode("select");
}

function placeOpening(p) {
  const hit = nearestWall(p, (HIT * 5) / view.scale);
  if (!hit) return;
  const kind = mode;
  change(() => {
    const o = { id: nextId++, kind, room: hit.room.id, wall: hit.w.i, at: 0, width: 0, hinge: 0, swing: "in" };
    fitOn(o, hit.w, hit.t, kind === "door" ? DOOR : WINDOW);
    plan.openings.push(o);
    picked = { kind: "opening", id: o.id };
  });
  setMode("select");
}

function addItem(kind) {
  const [W, H] = size();
  let c = snapPoint([view.x + W / 2 / view.scale, view.y + H / 2 / view.scale]);
  while (plan.items.some((it) => dist([it.x, it.y], c) < 1)) c = [c[0] + 20, c[1] + 20];
  change(() => {
    const dims = kind === "round" ? [80, 80] : [100, 60];
    const item = { id: nextId++, kind, name: "", x: c[0], y: c[1], w: dims[0], d: dims[1], turn: 0 };
    plan.items.push(item);
    picked = { kind: "item", id: item.id };
  });
  setMode("select");
}

function duplicate() {
  const it = pickedThing();
  if (!it || picked.kind !== "item") return;
  const gap = Math.max(step(), 10) * 2;
  change(() => {
    const copy = { ...it, id: nextId++, x: it.x + gap, y: it.y + gap };
    plan.items.push(copy);
    picked = { kind: "item", id: copy.id };
  });
}

function turnItem(by) {
  const it = pickedThing();
  if (!it || picked.kind !== "item") return;
  change(() => {
    it.turn = (((it.turn + by) % 360) + 360) % 360;
  });
}

function removePicked() {
  if (!picked) return;
  const { kind, id } = picked;
  change(() => {
    if (kind === "room") {
      plan.rooms = plan.rooms.filter((r) => r.id !== id);
      plan.openings = plan.openings.filter((o) => o.room !== id);
    }
    if (kind === "opening") plan.openings = plan.openings.filter((o) => o.id !== id);
    if (kind === "item") plan.items = plan.items.filter((it) => it.id !== id);
    picked = null;
  });
}

// A wall set to a new length keeps its first corner. The wall after it moves
// out or in parallel to itself, so square corners stay square.
function setWallLength(room, i, len) {
  change(() => {
    const w = wallsOf(room)[i];
    const held = hold(room);
    const n = room.pts.length;
    [i + 1, i + 2].forEach((k) => {
      room.pts[k % n] = along(room.pts[k % n], w.d, len - w.len);
    });
    rehang(room, held);
  });
}

function nudge(move) {
  const thing = pickedThing();
  if (!thing) return;
  change(() => {
    if (picked.kind === "room") thing.pts = thing.pts.map((p) => [p[0] + move[0], p[1] + move[1]]);
    if (picked.kind === "item") {
      thing.x += move[0];
      thing.y += move[1];
    }
  });
}

/* ── the inspector ──────────────────────────────────────────────────────── */

// A name being typed is left alone; numbers are always shown as the plan has
// them, so a value that was clamped says so the moment it is entered.
function put(input, value) {
  if (input.type === "text" && document.activeElement === input) return;
  if (input.value !== String(value)) input.value = String(value);
}

function inspect() {
  const thing = pickedThing();
  if (!thing) picked = null;
  const kind = picked ? picked.kind : "plan";
  Object.entries(panels).forEach(([key, panel]) => {
    panel.hidden = key !== kind;
  });
  if (kind === "plan") showPlan();
  if (kind === "room") showRoom(thing);
  if (kind === "opening") showOpening(thing);
  if (kind === "item") showItem(thing);
}

function showPlan() {
  if (!plan.rooms.length) {
    roomList.innerHTML = '<p class="aside-note">No rooms yet.</p>';
    totalOut.textContent = "";
    return;
  }
  roomList.replaceChildren(
    ...plan.rooms.map((room) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "room-link";
      btn.innerHTML = '<span></span><span class="room-area"></span>';
      btn.firstChild.textContent = room.name.trim() || "Room";
      btn.lastChild.textContent = squareMetres(room);
      btn.addEventListener("click", () => pick("room", room.id));
      return btn;
    })
  );
  const sum = plan.rooms.reduce((s, r) => s + Math.abs(area(r.pts)), 0);
  totalOut.textContent = plan.rooms.length > 1 ? `Total ${(sum / 10000).toFixed(2)} m²` : "";
}

function showRoom(room) {
  put(roomName, room.name);
  roomArea.textContent = squareMetres(room);
  const walls = wallsOf(room);
  if (wallInputs.length !== walls.length || wallList.dataset.room !== String(room.id)) {
    wallList.dataset.room = String(room.id);
    wallInputs = walls.map((w) => {
      const row = document.createElement("label");
      row.className = "row";
      row.innerHTML = `<span>Wall ${w.i + 1}</span><input class="field" type="number" min="1" step="1">`;
      const input = row.querySelector("input");
      input.addEventListener("change", () => {
        const len = Number(input.value);
        const current = find(plan.rooms, picked && picked.id);
        if (current && Number.isFinite(len) && len >= 1) setWallLength(current, w.i, len);
        else inspect();
      });
      const light = (on) => {
        litWall = on ? w.i : null;
        render();
      };
      row.addEventListener("pointerenter", () => light(true));
      row.addEventListener("pointerleave", () => light(document.activeElement === input));
      input.addEventListener("focus", () => light(true));
      input.addEventListener("blur", () => light(false));
      return { row, input };
    });
    wallList.replaceChildren(...wallInputs.map((w) => w.row));
  }
  walls.forEach((w, i) => put(wallInputs[i].input, tenth(w.len)));
}

function showOpening(o) {
  const at = placeOf(o);
  openingTitle.textContent = o.kind === "door" ? "Door" : "Window";
  put(openingWidth, tenth(o.width));
  put(openingAt, tenth(o.at));
  if (at) {
    openingWidth.max = String(Math.floor(at.w.len));
    openingAt.max = String(Math.floor(at.w.len - o.width));
  }
  swingRow.hidden = o.kind !== "door";
  hingeBtn.hidden = o.kind !== "door";
  swingButtons.forEach((btn) => {
    const on = btn.dataset.swing === o.swing;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function showItem(it) {
  put(itemName, it.name);
  put(itemWidth, tenth(it.w));
  put(itemDepth, tenth(it.d));
  put(itemTurn, tenth(it.turn));
}

function bindNumber(input, apply) {
  input.addEventListener("change", () => {
    const thing = pickedThing();
    const v = Number(input.value);
    if (thing && input.value !== "" && Number.isFinite(v)) change(() => apply(thing, v));
    else inspect();
  });
}

function bindName(input) {
  input.addEventListener("input", () => {
    const thing = pickedThing();
    if (!thing) return;
    begin();
    thing.name = input.value;
    render();
  });
  input.addEventListener("change", () => {
    settle();
    inspect();
  });
}

bindName(roomName);
bindName(itemName);

bindNumber(openingWidth, (o, v) => {
  const at = placeOf(o);
  o.width = clamp(v, 10, at.w.len);
  o.at = clamp(o.at, 0, at.w.len - o.width);
});
bindNumber(openingAt, (o, v) => {
  o.at = clamp(v, 0, placeOf(o).w.len - o.width);
});
bindNumber(itemWidth, (it, v) => {
  it.w = clamp(v, 1, 100000);
});
bindNumber(itemDepth, (it, v) => {
  it.d = clamp(v, 1, 100000);
});
bindNumber(itemTurn, (it, v) => {
  it.turn = ((v % 360) + 360) % 360;
});

swingButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const o = pickedThing();
    if (!o) return;
    change(() => {
      o.swing = btn.dataset.swing;
    });
  });
});
hingeBtn.addEventListener("click", () => {
  const o = pickedThing();
  if (!o) return;
  change(() => {
    o.hinge = o.hinge ? 0 : 1;
  });
});

["roomDelete", "openingDelete", "itemDelete"].forEach((id) => document.getElementById(id).addEventListener("click", removePicked));
document.getElementById("itemRotate").addEventListener("click", () => turnItem(90));
document.getElementById("itemDuplicate").addEventListener("click", duplicate);

/* ── the pointer ────────────────────────────────────────────────────────── */

const EDITS = new Set(["room", "wall", "corner", "item", "opening"]);

function capture(evt) {
  try {
    svg.setPointerCapture(evt.pointerId);
  } catch (err) {
    /* a pointer that has already gone */
  }
}

function startDrag(evt, props) {
  drag = { pointer: evt.pointerId, client: [evt.clientX, evt.clientY], from: toWorld(evt), moved: false, ...props };
}

svg.addEventListener("pointerdown", (evt) => {
  settle();
  if (evt.button === 1) {
    evt.preventDefault();
    capture(evt);
    startDrag(evt, { kind: "pan", view: [view.x, view.y] });
    return;
  }
  if (evt.button !== 0) return;
  capture(evt);
  const p = toWorld(evt);

  if (mode === "room") {
    if (draft && draft.pts) addCorner(p);
    else startDrag(evt, { kind: "press", a: snapPoint(p) });
    return;
  }
  if (mode === "door" || mode === "window") {
    placeOpening(p);
    return;
  }
  if (mode === "measure") {
    const a = snapPoint(p);
    tape = { a, b: a };
    startDrag(evt, { kind: "tape" });
    render();
    return;
  }

  const target = evt.target.closest("[data-hit]");
  if (!target) {
    if (picked) pick(null);
    startDrag(evt, { kind: "pan", view: [view.x, view.y] });
    return;
  }
  const [kind, key] = target.dataset.hit.split(":");
  const id = Number(key);
  if (kind === "wall" || kind === "corner") {
    const room = pickedThing();
    const orig = room.pts.map((q) => q.slice());
    startDrag(evt, { kind, room, i: id, orig, w: wallsOf({ pts: orig })[id], held: hold(room) });
    return;
  }
  if (!picked || picked.kind !== kind || picked.id !== id) pick(kind, id);
  const thing = pickedThing();
  if (kind === "room") startDrag(evt, { kind, room: thing, orig: thing.pts.map((q) => q.slice()) });
  if (kind === "item") startDrag(evt, { kind, item: thing, orig: [thing.x, thing.y] });
  if (kind === "opening") startDrag(evt, { kind, o: thing, width: thing.width });
});

function hover(p) {
  if (mode === "room" && draft && draft.pts) {
    draft.at = draftPoint(p);
    render();
  } else if (mode === "door" || mode === "window") {
    const hit = nearestWall(p, (HIT * 5) / view.scale);
    ghost = null;
    if (hit) {
      ghost = { kind: mode, w: hit.w, at: 0, width: 0, hinge: 0, swing: "in" };
      fitOn(ghost, hit.w, hit.t, mode === "door" ? DOOR : WINDOW);
    }
    render();
  }
}

svg.addEventListener("pointermove", (evt) => {
  const p = toWorld(evt);
  if (!drag) {
    hover(p);
    return;
  }
  if (evt.pointerId !== drag.pointer) return;
  if (!drag.moved) {
    if (Math.hypot(evt.clientX - drag.client[0], evt.clientY - drag.client[1]) < 3) return;
    drag.moved = true;
    if (EDITS.has(drag.kind)) begin();
    if (drag.kind === "press") drag.kind = "rect";
  }
  const shift = [snap(p[0] - drag.from[0]), snap(p[1] - drag.from[1])];
  const tol = HIT / view.scale;

  if (drag.kind === "pan") {
    view.x = drag.view[0] - (evt.clientX - drag.client[0]) / view.scale;
    view.y = drag.view[1] - (evt.clientY - drag.client[1]) / view.scale;
  } else if (drag.kind === "tape") {
    tape.b = snapPoint(p);
  } else if (drag.kind === "rect") {
    draft = { rect: [drag.a, snapPoint(p)] };
  } else if (drag.kind === "room") {
    const [dx, dy] = pullToRooms(drag.room, shift, drag.orig, tol);
    drag.room.pts = drag.orig.map((q) => [q[0] + dx, q[1] + dy]);
  } else if (drag.kind === "wall") {
    const k = snap((p[0] - drag.from[0]) * drag.w.n[0] + (p[1] - drag.from[1]) * drag.w.n[1]);
    const n = drag.orig.length;
    [drag.i, (drag.i + 1) % n].forEach((j) => {
      drag.room.pts[j] = along(drag.orig[j], drag.w.n, k);
    });
    rehang(drag.room, drag.held);
  } else if (drag.kind === "corner") {
    const n = drag.orig.length;
    const q = snapPoint(p);
    [drag.orig[(drag.i + n - 1) % n], drag.orig[(drag.i + 1) % n]].forEach((r) => {
      if (Math.abs(q[0] - r[0]) < tol) q[0] = r[0];
      if (Math.abs(q[1] - r[1]) < tol) q[1] = r[1];
    });
    drag.room.pts[drag.i] = q;
    rehang(drag.room, drag.held);
  } else if (drag.kind === "item") {
    drag.item.x = drag.orig[0] + shift[0];
    drag.item.y = drag.orig[1] + shift[1];
    pullToWalls(drag.item, tol);
  } else if (drag.kind === "opening") {
    const hit = nearestWall(p, Infinity);
    if (hit) {
      drag.o.room = hit.room.id;
      drag.o.wall = hit.w.i;
      fitOn(drag.o, hit.w, hit.t, drag.width);
    }
  }
  render();
  if (EDITS.has(drag.kind)) inspect();
});

function release(evt) {
  if (!drag || evt.pointerId !== drag.pointer) return;
  try {
    svg.releasePointerCapture(drag.pointer);
  } catch (err) {
    /* released with the pointer */
  }
  const done = drag;
  drag = null;
  if (done.kind === "press") {
    draft = { pts: [done.a], at: done.a };
    render();
  } else if (done.kind === "rect" && draft && draft.rect) {
    const [a, b] = draft.rect;
    draft = null;
    if (Math.abs(b[0] - a[0]) >= 20 && Math.abs(b[1] - a[1]) >= 20) {
      const x0 = Math.min(a[0], b[0]);
      const y0 = Math.min(a[1], b[1]);
      const x1 = Math.max(a[0], b[0]);
      const y1 = Math.max(a[1], b[1]);
      makeRoom([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    } else render();
  } else if (EDITS.has(done.kind) && done.moved) {
    settle();
    inspect();
  }
}

svg.addEventListener("pointerup", release);
svg.addEventListener("pointercancel", release);
svg.addEventListener("pointerleave", () => {
  if (ghost && !drag) {
    ghost = null;
    render();
  }
});

svg.addEventListener(
  "wheel",
  (evt) => {
    evt.preventDefault();
    const unit = evt.deltaMode === 1 ? 16 : 1;
    if (evt.ctrlKey || evt.metaKey) {
      const box = svg.getBoundingClientRect();
      zoomAt(evt.clientX - box.left, evt.clientY - box.top, Math.exp(-clamp(evt.deltaY * unit, -60, 60) * 0.01));
    } else {
      view.x += (evt.deltaX * unit) / view.scale;
      view.y += (evt.deltaY * unit) / view.scale;
      render();
    }
  },
  { passive: false }
);

new ResizeObserver(() => render()).observe(svg);

/* ── the toolbar and the keyboard ───────────────────────────────────────── */

modeButtons.forEach((btn) => btn.addEventListener("click", () => setMode(btn.dataset.use)));
addButtons.forEach((btn) => btn.addEventListener("click", () => addItem(btn.dataset.add)));
undoBtn.addEventListener("click", undo);
redoBtn.addEventListener("click", redo);
snapIn.addEventListener("change", () => {
  snapIn.value = String(clamp(Math.round(Number(snapIn.value)) || 0, 0, 100));
});

function zoomCentre(factor) {
  const [W, H] = size();
  zoomAt(W / 2, H / 2, factor);
}

document.getElementById("zoomIn").addEventListener("click", () => zoomCentre(1.25));
document.getElementById("zoomOut").addEventListener("click", () => zoomCentre(0.8));
document.getElementById("fit").addEventListener("click", fit);

document.getElementById("clear").addEventListener("click", () => {
  tape = null;
  change(() => {
    plan = { rooms: [], openings: [], items: [] };
    picked = null;
  });
});

function download(name, type, body) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

document.getElementById("save").addEventListener("click", () => {
  download("room-plan.json", "application/json", `${JSON.stringify({ app: "room-planner", version: 1, ...plan })}\n`);
});

document.getElementById("open").addEventListener("click", () => fileIn.click());

fileIn.addEventListener("change", async () => {
  const file = fileIn.files && fileIn.files[0];
  fileIn.value = "";
  if (!file) return;
  try {
    const next = normalise(JSON.parse(await file.text()));
    fileError.hidden = true;
    tape = null;
    change(() => {
      plan = next;
      picked = null;
    });
    countIds();
    fit();
  } catch (err) {
    fileError.hidden = false;
  }
});

document.getElementById("export").addEventListener("click", () => {
  const ext = extent() || [0, 0, 100, 100];
  const pad = 30;
  const box = [ext[0] - pad, ext[1] - pad, ext[2] + 2 * pad, ext[3] + 2 * pad];
  const body = buildSvg({ chrome: false, scale: EXPORT_SCALE, box });
  const doc =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(box[2] * EXPORT_SCALE)}" height="${f(box[3] * EXPORT_SCALE)}" viewBox="${box.map(f).join(" ")}">` +
    `<style>${paintCss("", lightTokens())}</style>${body}</svg>`;
  download("room-plan.svg", "image/svg+xml", `<?xml version="1.0" encoding="UTF-8"?>\n${doc}\n`);
});

document.addEventListener("keydown", (evt) => {
  const el = document.activeElement;
  const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
  const mod = evt.metaKey || evt.ctrlKey;
  const key = evt.key.toLowerCase();
  if (typing) return;
  if (mod && (key === "z" || key === "y")) {
    evt.preventDefault();
    if (key === "y" || evt.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && key === "d") {
    evt.preventDefault();
    duplicate();
    return;
  }
  if (mod || evt.altKey) return;

  if (evt.key === "Escape") {
    if (mode !== "select") setMode("select");
    else if (picked) pick(null);
    return;
  }
  if (draft && draft.pts) {
    if (evt.key === "Enter") closeDraft();
    if (evt.key === "Backspace" || evt.key === "Delete") {
      evt.preventDefault();
      draft.pts.pop();
      if (!draft.pts.length) draft = null;
      render();
    }
    return;
  }
  if (evt.key === "Delete" || evt.key === "Backspace") {
    evt.preventDefault();
    removePicked();
    return;
  }
  if (key === "r") {
    turnItem(90);
    return;
  }
  const k = (step() || 1) * (evt.shiftKey ? 10 : 1);
  const move = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[evt.key];
  if (!move || !picked) return;
  evt.preventDefault();
  nudge(move);
});

/* ── start ──────────────────────────────────────────────────────────────── */

const screenInks = document.createElement("style");
screenInks.textContent = paintCss("#plan ", (token) => `var(--pp-${token})`);
document.head.appendChild(screenInks);

plan = stored() || {
  rooms: [{ id: 1, name: "Room 1", pts: [[0, 0], [400, 0], [400, 300], [0, 300]] }],
  openings: [],
  items: [],
};
countIds();
syncHistory();
setMode("select");
inspect();
fit();
