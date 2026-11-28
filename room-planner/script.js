/* Room Planner. A plan is three lists in centimetres: rooms are polygons along
   the inside face of their walls, openings sit on one wall of one room at a
   distance from that wall's first corner, and furniture is a turned piece from
   the catalogue. `buildSvg` draws the plan for the screen and for the export,
   so the file is the screen without the grid and the handles. */

const WALL = 10;
const DOOR = 80;
const WINDOW = 120;
const HIT = 8;
// tan 8°: a wall drawn this close to level or plumb is taken to be meant so.
const LOCK = 0.14;
// sin 10°: a neighbour this close to in line with a dragged wall cannot slide
// along itself to meet it, so it gets a new corner instead.
const IN_LINE = 0.17;
const MIN_SCALE = 0.05;
const MAX_SCALE = 12;
const EXPORT_SCALE = 1;
const PNG_SCALE = 2;
const TURN_STEP = 15;
const CLEAR_MAX = 600;
const GLIDE_MS = 220;
const STORE = "room-planner";
const HISTORY = 200;

const HINTS = {
  select: "Drag to move. Drag empty space to pan, Shift + drag to pick several. Pinch or Ctrl + scroll to zoom.",
  room: "Click each corner, then the first one again to close. Or drag a rectangle.",
  door: "Click a wall to put a door in it.",
  window: "Click a wall to put a window in it.",
  measure: "Drag between two points.",
};

const PICKED_HINTS = {
  room: "Drag a wall or a corner. Click a + to add a corner, double-click a corner to remove it.",
  opening: "Drag it along its wall or onto another wall.",
  item: "Drag the circle to turn it and the squares to resize it. Hold Alt to place it without snapping.",
  items: "Drag one to move them all. Shift + click adds or removes a piece.",
};

const frame = document.getElementById("planFrame");
const svg = document.getElementById("plan");
const hintOut = document.getElementById("hint");
const fileError = document.getElementById("fileError");
const snapIn = document.getElementById("snap");
const modeButtons = Array.from(document.querySelectorAll("[data-use]"));
const undoBtn = document.getElementById("undo");
const redoBtn = document.getElementById("redo");
const fileIn = document.getElementById("file");
const panels = {
  plan: document.getElementById("planPanel"),
  room: document.getElementById("roomPanel"),
  opening: document.getElementById("openingPanel"),
  item: document.getElementById("itemPanel"),
  group: document.getElementById("groupPanel"),
};
const roomList = document.getElementById("roomList");
const totalOut = document.getElementById("total");
const roomName = document.getElementById("roomName");
const roomArea = document.getElementById("roomArea");
const wallList = document.getElementById("wallList");
const openingTitle = document.getElementById("openingTitle");
const openingWidth = document.getElementById("openingWidth");
const openingAt = document.getElementById("openingAt");
const leafRow = document.getElementById("leafRow");
const leafButtons = Array.from(document.querySelectorAll("[data-leaf]"));
const swingRow = document.getElementById("swingRow");
const swingButtons = Array.from(document.querySelectorAll("[data-swing]"));
const hingeBtn = document.getElementById("hinge");
const itemName = document.getElementById("itemName");
const itemWidth = document.getElementById("itemWidth");
const itemDepth = document.getElementById("itemDepth");
const itemTurn = document.getElementById("itemTurn");
const itemNote = document.getElementById("itemNote");
const groupTitle = document.getElementById("groupTitle");
const shelves = document.getElementById("shelves");
const findIn = document.getElementById("find");
const libraryEmpty = document.getElementById("libraryEmpty");
const still = window.matchMedia("(prefers-reduced-motion: reduce)");

let plan = { rooms: [], openings: [], items: [] };
let nextId = 1;
let picked = null;
let mode = "select";
let view = { x: 0, y: 0, scale: 1 };
let draft = null;
let ghost = null;
let tape = null;
let drag = null;
let carry = null;
let guides = [];
let free = false;
let litWall = null;
let wallInputs = [];
let undoStack = [];
let redoStack = [];
let before = null;
let clip = [];
let pastes = 0;
let glide = 0;
let aim = null;
let lastPress = null;
let pinch = null;
const touches = new Map();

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

// Alt held while dragging places by hand, past the grid and every magnet.
function step() {
  const s = Number(snapIn.value);
  return !free && Number.isFinite(s) && s > 0 ? s : 0;
}

function snap(v) {
  const s = step();
  return s ? Math.round(v / s) * s : tenth(v);
}

function snapPoint(p) {
  return [snap(p[0]), snap(p[1])];
}

function wrapTurn(deg) {
  return ((deg % 360) + 360) % 360;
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

function nearestWall(p, reachOut) {
  let best = null;
  plan.rooms.forEach((room) => {
    wallsOf(room).forEach((w) => {
      const hit = onWall(p, w);
      if (hit.gap <= reachOut && (!best || hit.gap < best.gap)) best = { room, w, t: hit.t, gap: hit.gap };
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

// Where two lines cross, each given by a point and a direction.
function meet(p, dp, q, dq) {
  const s = ((q[0] - p[0]) * dq[1] - (q[1] - p[1]) * dq[0]) / (dp[0] * dq[1] - dp[1] * dq[0]);
  return along(p, dp, s);
}

// The middle of an L-shaped room can be outside it, so the label goes to the
// sampled point that is furthest from every wall, the most central on a tie.
// Points `ok` turns down are only used when every point is turned down.
function labelPoint(pts, ok) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const x1 = Math.max(...xs);
  const y1 = Math.max(...ys);
  const walls = wallsOf({ pts });
  const middle = [(x0 + x1) / 2, (y0 + y1) / 2];
  const best = [middle, middle];
  const most = [-1, -1];
  for (let i = 1; i < 16; i++) {
    for (let j = 1; j < 16; j++) {
      const q = [x0 + ((x1 - x0) * i) / 16, y0 + ((y1 - y0) * j) / 16];
      if (!inside(q, pts)) continue;
      const gap = Math.min(...walls.map((w) => onWall(q, w).gap));
      (ok(q) ? [0, 1] : [1]).forEach((k) => {
        if (gap > most[k] + 0.5 || (gap > most[k] - 0.5 && dist(q, middle) < dist(best[k], middle))) {
          most[k] = Math.max(gap, most[k]);
          best[k] = q;
        }
      });
    }
  }
  return most[0] >= 0 ? best[0] : best[1];
}

// A label of half-size (hw, hh) at c that no piece of furniture is under.
function clearOf(blocks, c, hw, hh) {
  return !blocks.some((b) => Math.abs(c[0] - b[0]) < hw + b[2] && Math.abs(c[1] - b[1]) < hh + b[3]);
}

function spin(it) {
  const a = (it.turn * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
}

// A point given across and along a piece, from its centre, placed on the plan.
function fromPiece(it, lx, ly) {
  const [c, s] = spin(it);
  return [it.x + lx * c - ly * s, it.y + lx * s + ly * c];
}

function toPiece(it, p) {
  const [c, s] = spin(it);
  const dx = p[0] - it.x;
  const dy = p[1] - it.y;
  return [dx * c + dy * s, -dx * s + dy * c];
}

// Half the width and depth of the box a turned piece of furniture fills.
function reach(item) {
  const [c0, s0] = spin(item);
  const c = Math.abs(c0);
  const s = Math.abs(s0);
  const hw = item.w / 2;
  const hd = item.d / 2;
  if (piece(item.kind).round) return [Math.hypot(hw * c, hd * s), Math.hypot(hw * s, hd * c)];
  return [hw * c + hd * s, hw * s + hd * c];
}

function middleOf(items) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  items.forEach((it) => {
    const [hx, hy] = reach(it);
    x0 = Math.min(x0, it.x - hx);
    y0 = Math.min(y0, it.y - hy);
    x1 = Math.max(x1, it.x + hx);
    y1 = Math.max(y1, it.y + hy);
  });
  return [(x0 + x1) / 2, (y0 + y1) / 2];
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
// Says which axes it was pulled on, so nothing else pulls it there again.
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
  return [bx !== null, by !== null];
}

// Edges and middles line up with other pieces nearby. Returns the lines they
// now share, which are drawn for as long as they hold.
function alignToItems(item, tol, held, skip) {
  const lines = [];
  const pairs = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
    [0, 0],
  ];
  [0, 1].forEach((axis) => {
    if (held[axis]) return;
    const half = reach(item)[axis];
    const pos = axis ? item.y : item.x;
    let best = null;
    plan.items.forEach((o) => {
      if (skip(o)) return;
      const r = reach(o)[axis];
      const at = axis ? o.y : o.x;
      pairs.forEach(([mine, theirs]) => {
        const diff = at + theirs * r - (pos + mine * half);
        if (Math.abs(diff) < tol && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { diff, at: at + theirs * r, o };
      });
    });
    if (!best) return;
    if (axis) item.y += best.diff;
    else item.x += best.diff;
    const cross = 1 - axis;
    const ends = [item, best.o].flatMap((t) => {
      const r = reach(t)[cross];
      const c = cross ? t.y : t.x;
      return [c - r, c + r];
    });
    const lo = Math.min(...ends);
    const hi = Math.max(...ends);
    lines.push(axis ? [[lo, best.at], [hi, best.at]] : [[best.at, lo], [best.at, hi]]);
  });
  return lines;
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

/* ── collisions and clearances ──────────────────────────────────────────── */

function rectPoly(x, y, w, d) {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + d],
    [x, y + d],
  ];
}

function ovalPoly(w, d) {
  return Array.from({ length: 16 }, (_, i) => [(w / 2) * Math.cos((i * Math.PI) / 8), (d / 2) * Math.sin((i * Math.PI) / 8)]);
}

// A piece's floor as convex outlines on the plan.
function partsOf(it) {
  const p = piece(it.kind);
  const local = p.parts ? p.parts(it.w, it.d) : [p.round ? ovalPoly(it.w, it.d) : rectPoly(-it.w / 2, -it.d / 2, it.w, it.d)];
  return local.map((poly) => poly.map(([x, y]) => fromPiece(it, x, y)));
}

// Two convex outlines are apart when, along some edge's normal of either one,
// their shadows run no more than `tol` into each other.
function apart(P, Q, tol) {
  for (const poly of [P, Q]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-9) continue;
      const ax = (a[1] - b[1]) / len;
      const ay = (b[0] - a[0]) / len;
      let p0 = Infinity;
      let p1 = -Infinity;
      let q0 = Infinity;
      let q1 = -Infinity;
      P.forEach((p) => {
        const k = p[0] * ax + p[1] * ay;
        p0 = Math.min(p0, k);
        p1 = Math.max(p1, k);
      });
      Q.forEach((q) => {
        const k = q[0] * ax + q[1] * ay;
        q0 = Math.min(q0, k);
        q1 = Math.max(q1, k);
      });
      if (p1 - q0 <= tol || q1 - p0 <= tol) return true;
    }
  }
  return false;
}

function touching(As, Bs) {
  return As.some((P) => Bs.some((Q) => !apart(P, Q, 0.5)));
}

// The solid stretches of every wall, as blocks, with the doors and windows
// left open.
function wallBlocks() {
  const blocks = [];
  plan.rooms.forEach((room) => {
    wallsOf(room).forEach((w) => {
      const cuts = plan.openings
        .filter((o) => o.room === room.id && o.wall === w.i)
        .map((o) => [o.at, o.at + o.width])
        .sort((a, b) => a[0] - b[0]);
      const out = [-w.n[0], -w.n[1]];
      let t = 0;
      const solid = [];
      cuts.forEach(([a, b]) => {
        if (a > t) solid.push([t, a]);
        t = Math.max(t, b);
      });
      if (w.len > t) solid.push([t, w.len]);
      solid.forEach(([a, b]) => {
        const p = along(w.a, w.d, a);
        const q = along(w.a, w.d, b);
        blocks.push([p, q, along(q, out, WALL), along(p, out, WALL)]);
      });
    });
  });
  return blocks;
}

// A door's leaves, each as the corner it turns on, where it shuts and where
// its edge is when it stands open.
function leavesOf(o, w) {
  if (o.kind !== "door" || o.leaf === "sliding" || o.leaf === "none") return [];
  const out = [-w.n[0], -w.n[1]];
  const side = o.swing === "out" ? out : w.n;
  const face = o.swing === "out" ? WALL : 0;
  const p0 = along(along(w.a, w.d, o.at), out, face);
  const p1 = along(along(w.a, w.d, o.at + o.width), out, face);
  if (o.leaf === "double") {
    const mid = along(p0, w.d, o.width / 2);
    return [p0, p1].map((hinge) => ({ hinge, shut: mid, tip: along(hinge, side, o.width / 2), r: o.width / 2 }));
  }
  const hinge = o.hinge ? p1 : p0;
  return [{ hinge, shut: o.hinge ? p0 : p1, tip: along(hinge, side, o.width), r: o.width }];
}

function sector({ hinge, shut, tip, r }) {
  const a0 = Math.atan2(shut[1] - hinge[1], shut[0] - hinge[0]);
  let da = Math.atan2(tip[1] - hinge[1], tip[0] - hinge[0]) - a0;
  if (da > Math.PI) da -= 2 * Math.PI;
  if (da < -Math.PI) da += 2 * Math.PI;
  const pts = [hinge];
  for (let k = 0; k <= 8; k++) pts.push([hinge[0] + r * Math.cos(a0 + (da * k) / 8), hinge[1] + r * Math.sin(a0 + (da * k) / 8)]);
  return pts;
}

function swingsOf(o) {
  const at = placeOf(o);
  return at ? leavesOf(o, at.w).map(sector) : [];
}

function nameOf(it) {
  return it.name.trim() || "another piece";
}

// What every piece runs into: another piece, a wall, or the sweep of a door.
// Rugs lie under things, so they run into nothing.
function clashes() {
  const found = new Map();
  const doors = new Set();
  const note = (it, why) => {
    const list = found.get(it.id) || [];
    if (!list.includes(why)) list.push(why);
    found.set(it.id, list);
  };
  const solid = plan.items.filter((it) => !piece(it.kind).under).map((it) => ({ it, parts: partsOf(it), box: reach(it) }));
  solid.forEach((A, i) => {
    solid.slice(i + 1).forEach((B) => {
      if (Math.abs(A.it.x - B.it.x) >= A.box[0] + B.box[0] || Math.abs(A.it.y - B.it.y) >= A.box[1] + B.box[1]) return;
      if (!touching(A.parts, B.parts)) return;
      note(A.it, `Overlaps ${nameOf(B.it)}.`);
      note(B.it, `Overlaps ${nameOf(A.it)}.`);
    });
  });
  const walls = wallBlocks();
  solid.forEach(({ it, parts }) => {
    if (touching(parts, walls)) note(it, "Stands in a wall.");
  });
  plan.openings.forEach((o) => {
    const swept = swingsOf(o);
    solid.forEach(({ it, parts }) => {
      if (!touching(parts, swept)) return;
      note(it, "Blocks a door.");
      doors.add(o.id);
    });
  });
  return { found, doors };
}

function obstacles(skip) {
  const segs = [];
  plan.rooms.forEach((r) => r.pts.forEach((p, i) => segs.push([p, r.pts[(i + 1) % r.pts.length]])));
  plan.items.forEach((o) => {
    if (skip(o) || piece(o.kind).under) return;
    partsOf(o).forEach((poly) => poly.forEach((p, i) => segs.push([p, poly[(i + 1) % poly.length]])));
  });
  return segs;
}

// How far each side of a piece is from the nearest wall or piece straight in
// front of it, measured square to that side. A side that touches something
// shows nothing.
function clearances(it, skip) {
  const segs = obstacles(skip).map(([p, q]) => [toPiece(it, p), toPiece(it, q)]);
  const found = [];
  [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
  ].forEach(([axis, sign]) => {
    const half = axis ? it.d / 2 : it.w / 2;
    // A wall the side runs along, flush with the next side, is not in front.
    const span = (axis ? it.w / 2 : it.d / 2) - 1;
    let best = null;
    segs.forEach(([p, q]) => {
      const s0 = p[axis] * sign;
      const s1 = q[axis] * sign;
      const t0 = p[1 - axis];
      const t1 = q[1 - axis];
      let lo = 0;
      let hi = 1;
      if (Math.abs(t1 - t0) < 1e-9) {
        if (Math.abs(t0) > span) return;
      } else {
        const ka = (-span - t0) / (t1 - t0);
        const kb = (span - t0) / (t1 - t0);
        lo = Math.max(0, Math.min(ka, kb));
        hi = Math.min(1, Math.max(ka, kb));
        if (lo > hi) return;
      }
      const sa = s0 + (s1 - s0) * lo;
      const sb = s0 + (s1 - s0) * hi;
      if (Math.max(sa, sb) < half - 0.5) return;
      const ta = t0 + (t1 - t0) * lo;
      const tb = t0 + (t1 - t0) * hi;
      let gap = Math.min(sa, sb) - half;
      let t = sa < sb ? ta : tb;
      if (gap < -0.5) gap = 0;
      else if (Math.abs(sa - sb) < 0.5) t = clamp(0, Math.min(ta, tb), Math.max(ta, tb));
      if (!best || gap < best.gap) best = { gap, t };
    });
    if (!best || best.gap < 0.5 || best.gap > CLEAR_MAX) return;
    const at = (s) => (axis ? [best.t, sign * s] : [sign * s, best.t]);
    found.push({ a: fromPiece(it, ...at(half)), b: fromPiece(it, ...at(half + best.gap)), gap: best.gap });
  });
  return found;
}

/* ── the catalogue ──────────────────────────────────────────────────────── */

function detail(d) {
  return `<path class="detail" d="${d}"/>`;
}

function seg(x0, y0, x1, y1) {
  return `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`;
}

function oval(cx, cy, rx, ry, cls = "detail") {
  return `<ellipse class="${cls}" cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}"/>`;
}

function block(x, y, w, h, r, cls = "detail") {
  return `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(r)}"/>`;
}

// Seams that split a run of seat or doors into parts about 65 cm wide.
function seams(a0, a1, b0, b1, upright) {
  const n = Math.max(1, Math.round((a1 - a0) / 65));
  let d = "";
  for (let i = 1; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    d += upright ? seg(b0, a, b1, a) : seg(a, b0, a, b1);
  }
  return d;
}

function cornerSeat(w, d) {
  return Math.min(95, w * 0.5, d * 0.6);
}

function tankDepth(d) {
  return Math.min(20, d * 0.3);
}

// Each piece is drawn about its own centre with its back along the top edge,
// so a sofa or a bed pushed against a top wall needs no turn.
const PIECES = {
  rect: {},
  round: { round: true },
  sofa: {
    art(w, d) {
      const back = Math.min(20, d * 0.24);
      const arm = Math.min(18, w * 0.12);
      const x0 = -w / 2 + arm;
      const x1 = w / 2 - arm;
      const y0 = -d / 2 + back;
      return detail(`M${f(x0)} ${f(d / 2)}V${f(y0)}H${f(x1)}V${f(d / 2)}${seams(x0, x1, y0, d / 2)}`);
    },
  },
  corner: {
    shape(w, d) {
      const s = cornerSeat(w, d);
      return `<path d="M${f(-w / 2)} ${f(-d / 2)}H${f(w / 2)}V${f(-d / 2 + s)}H${f(-w / 2 + s)}V${f(d / 2)}H${f(-w / 2)}Z"/>`;
    },
    parts(w, d) {
      const s = cornerSeat(w, d);
      return [rectPoly(-w / 2, -d / 2, w, s), rectPoly(-w / 2, -d / 2, s, d)];
    },
    art(w, d) {
      const s = cornerSeat(w, d);
      const back = Math.min(20, s * 0.24);
      const arm = Math.min(18, s * 0.2);
      const ix = -w / 2 + back;
      const iy = -d / 2 + back;
      const sx = -w / 2 + s;
      const sy = -d / 2 + s;
      const rx = w / 2 - arm;
      const by = d / 2 - arm;
      return detail(
        `M${f(rx)} ${f(sy)}V${f(iy)}H${f(ix)}V${f(by)}H${f(sx)}` +
          `M${f(sx)} ${f(iy)}V${f(sy)}H${f(ix)}${seams(sx, rx, iy, sy)}${seams(sy, by, ix, sx, true)}`
      );
    },
  },
  bed: {
    art(w, d) {
      const m = Math.min(8, w * 0.06);
      const ph = Math.min(30, d * 0.16);
      const n = w >= 120 ? 2 : 1;
      const pw = (w - (n + 1) * m) / n;
      let out = "";
      for (let i = 0; i < n; i++) out += block(-w / 2 + m + i * (pw + m), -d / 2 + m, pw, ph, Math.min(6, ph * 0.3), "pad");
      const fold = -d / 2 + 2 * m + ph;
      const c = Math.max(0, Math.min(35, w * 0.3, (d / 2 - fold) * 0.8));
      return out + detail(`M${f(-w / 2)} ${f(fold)}H${f(w / 2)}${seg(w / 2 - c, fold, w / 2, fold + c)}`);
    },
  },
  chair: {
    art(w, d) {
      const back = Math.min(10, d * 0.2);
      return detail(seg(-w / 2, -d / 2 + back, w / 2, -d / 2 + back));
    },
  },
  deskChair: {
    round: true,
    art(w, d) {
      return oval(0, d * 0.06, w * 0.34, d * 0.34) + detail(`M${f(-w * 0.32)} ${f(-d * 0.3)}Q0 ${f(-d * 0.48)} ${f(w * 0.32)} ${f(-d * 0.3)}`);
    },
  },
  cabinet: {
    art(w, d) {
      const y = d / 2 - Math.min(5, d * 0.12);
      return detail(`M${f(-w / 2)} ${f(y)}H${f(w / 2)}${seams(-w / 2, w / 2, y, d / 2)}`);
    },
  },
  wardrobe: {
    art(w, d) {
      const y = d / 2 - Math.min(5, d * 0.1);
      let p = `M${f(-w / 2)} ${f(y)}H${f(w / 2)}M${f(-w / 2 + 6)} 0H${f(w / 2 - 6)}`;
      for (let x = -w / 2 + 14; x <= w / 2 - 14; x += 12) p += seg(x - 3, -d * 0.3, x + 3, d * 0.3);
      return detail(p);
    },
  },
  shelf: {
    art(w, d) {
      const n = Math.max(1, Math.round(w / 40));
      let p = seg(-w / 2, -d / 2 + Math.min(3, d * 0.1), w / 2, -d / 2 + Math.min(3, d * 0.1));
      for (let i = 1; i < n; i++) p += seg(-w / 2 + (w * i) / n, -d / 2, -w / 2 + (w * i) / n, d / 2);
      return detail(p);
    },
  },
  tv: {
    art(w, d) {
      return PIECES.cabinet.art(w, d) + block(-w * 0.38, -d / 2 + d * 0.18, w * 0.76, Math.min(6, d * 0.16), 0, "pad");
    },
  },
  nightstand: {
    art(w, d) {
      const r = Math.min(w, d) * 0.24;
      return oval(0, 0, r, r) + oval(0, 0, r * 0.35, r * 0.35);
    },
  },
  rug: {
    under: true,
    art(w, d) {
      const m = Math.min(10, w * 0.07, d * 0.07);
      return block(-w / 2 + m, -d / 2 + m, w - 2 * m, d - 2 * m, 0);
    },
  },
  plant: {
    round: true,
    art(w, d) {
      let out = oval(0, 0, w * 0.15, d * 0.15);
      for (let i = 0; i < 7; i++) {
        out += `<ellipse class="detail" rx="${f(w * 0.16)}" ry="${f(d * 0.07)}" transform="rotate(${f((i * 360) / 7)}) translate(${f(w * 0.3)} 0)"/>`;
      }
      return out;
    },
  },
  lamp: {
    round: true,
    art(w, d) {
      return oval(0, 0, w * 0.16, d * 0.16) + detail(`${seg(-w * 0.25, -d * 0.25, w * 0.25, d * 0.25)}${seg(-w * 0.25, d * 0.25, w * 0.25, -d * 0.25)}`);
    },
  },
  hob: {
    art(w, d) {
      const r = Math.min(w, d) * 0.15;
      return [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]
        .map(([sx, sy]) => oval((sx * w) / 4, (sy * d) / 4, r, r))
        .join("");
    },
  },
  sink: {
    art(w, d) {
      const m = Math.min(6, w * 0.08);
      const top = Math.min(14, d * 0.25);
      return block(-w / 2 + m, -d / 2 + top, w - 2 * m, d - top - m, Math.min(6, w * 0.08)) + oval(0, (top - m) / 2, 2.5, 2.5) + oval(0, -d / 2 + top / 2, 2, 2, "pad");
    },
  },
  fridge: {
    art(w, d) {
      const y = d / 2 - Math.min(5, d * 0.1);
      return detail(`M${f(-w / 2)} ${f(y)}H${f(w / 2)}${seg(-w / 2, -d / 2, w / 2, y)}`);
    },
  },
  washer: {
    art(w, d) {
      const r = Math.min(w, d) * 0.32;
      return oval(0, d * 0.04, r, r) + oval(0, d * 0.04, r * 0.6, r * 0.6);
    },
  },
  bath: {
    art(w, d) {
      const m = Math.min(7, d * 0.1);
      return block(-w / 2 + m, -d / 2 + m, w - 2 * m, d - 2 * m, Math.min((d - 2 * m) * 0.45, 30)) + oval(-w / 2 + m + 12, 0, 2.5, 2.5);
    },
  },
  shower: {
    art(w, d) {
      const m = 3;
      return detail(`${seg(-w / 2 + m, -d / 2 + m, w / 2 - m, d / 2 - m)}${seg(-w / 2 + m, d / 2 - m, w / 2 - m, -d / 2 + m)}`) + oval(0, 0, 3.5, 3.5, "pad");
    },
  },
  toilet: {
    shape(w, d) {
      const t = tankDepth(d);
      const rx = w * 0.45;
      const ry = (d - t) / 2;
      const cy = t / 2;
      return `<path d="M${f(-w / 2)} ${f(-d / 2)}H${f(w / 2)}V${f(-d / 2 + t)}H${f(-w / 2)}ZM${f(-rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(-rx)} ${f(cy)}Z"/>`;
    },
    art(w, d) {
      const t = tankDepth(d);
      const ry = (d - t) / 2;
      return oval(0, t / 2 + ry * 0.12, w * 0.27, ry * 0.6);
    },
  },
  basin: {
    art(w, d) {
      return oval(0, d * 0.06, w * 0.36, d * 0.32) + oval(0, -d / 2 + 5, 2, 2, "pad");
    },
  },
  radiator: {
    art(w, d) {
      let p = "";
      for (let x = -w / 2 + 5; x < w / 2 - 2; x += 5) p += seg(x, -d / 2 + 1.5, x, d / 2 - 1.5);
      return detail(p);
    },
  },
};

// Typical sizes in centimetres, width across the front and depth from back to
// front. Box and Round carry no name, so their label is just their size.
const SHELVES = [
  [
    "Living",
    [
      ["sofa", "Sofa", 220, 95],
      ["sofa", "Small sofa", 160, 90],
      ["corner", "Corner sofa", 260, 180],
      ["sofa", "Armchair", 85, 85],
      ["rect", "Coffee table", 110, 60],
      ["round", "Side table", 45, 45],
      ["tv", "TV unit", 180, 45],
      ["shelf", "Bookcase", 80, 35],
      ["rug", "Rug", 200, 300],
      ["plant", "Plant", 50, 50],
      ["lamp", "Floor lamp", 40, 40],
    ],
  ],
  [
    "Bedroom",
    [
      ["bed", "Bed", 90, 200],
      ["bed", "Bed", 140, 200],
      ["bed", "Bed", 160, 200],
      ["bed", "Bed", 180, 200],
      ["nightstand", "Nightstand", 45, 40],
      ["wardrobe", "Wardrobe", 200, 60],
      ["cabinet", "Dresser", 120, 50],
      ["rect", "Desk", 140, 70],
      ["deskChair", "Desk chair", 60, 60],
    ],
  ],
  [
    "Dining",
    [
      ["rect", "Dining table", 160, 90],
      ["round", "Round table", 110, 110],
      ["chair", "Chair", 45, 50],
      ["cabinet", "Sideboard", 180, 45],
    ],
  ],
  [
    "Kitchen",
    [
      ["rect", "Counter", 240, 60],
      ["sink", "Sink", 80, 60],
      ["hob", "Cooker", 60, 60],
      ["fridge", "Fridge", 60, 65],
      ["cabinet", "Dishwasher", 60, 60],
      ["rect", "Island", 180, 90],
    ],
  ],
  [
    "Bathroom",
    [
      ["bath", "Bathtub", 170, 75],
      ["shower", "Shower", 90, 90],
      ["toilet", "Toilet", 40, 65],
      ["basin", "Washbasin", 60, 45],
      ["washer", "Washing machine", 60, 60],
    ],
  ],
  [
    "Shapes",
    [
      ["rect", "", 100, 60],
      ["round", "", 80, 80],
      ["radiator", "Radiator", 100, 10],
    ],
  ],
];

function piece(kind) {
  return PIECES[kind] || PIECES.rect;
}

function titleOf([kind, name]) {
  return name || (kind === "round" ? "Round" : "Box");
}

function sizeText(kind, w, d) {
  return piece(kind).round && w === d ? `Ø ${tenth(w)}` : `${tenth(w)} × ${tenth(d)}`;
}

/* ── the list ───────────────────────────────────────────────────────────── */

function find(list, id) {
  return list.find((thing) => thing.id === id) || null;
}

function pickedThing() {
  if (!picked || picked.kind === "items") return null;
  return find({ room: plan.rooms, opening: plan.openings, item: plan.items }[picked.kind], picked.id);
}

function pickedItems() {
  if (!picked) return [];
  if (picked.kind === "item") return plan.items.filter((it) => it.id === picked.id);
  if (picked.kind === "items") return plan.items.filter((it) => picked.ids.includes(it.id));
  return [];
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

// A new corner `t` along wall `i`. Doors and windows past it move to the new
// wall that starts there.
function insertCorner(room, i, t) {
  const w = wallsOf(room)[i];
  const held = hold(room);
  held.forEach(({ o, centre }) => {
    if (o.wall > i || (o.wall === i && onWall(centre, w).t > t)) o.wall += 1;
  });
  room.pts.splice(i + 1, 0, along(w.a, w.d, t));
  rehang(room, held);
}

// The two walls either side of corner `j` become one.
function removeCorner(room, j) {
  const n = room.pts.length;
  if (n <= 3) return;
  const held = hold(room);
  const merged = j === 0 ? n - 2 : j - 1;
  held.forEach(({ o }) => {
    if (o.wall === j || o.wall === (j + n - 1) % n) o.wall = merged;
    else if (o.wall > j) o.wall -= 1;
  });
  room.pts.splice(j, 1);
  rehang(room, held);
}

// Corners dragged onto each other are one corner.
function tidy(room) {
  for (let j = room.pts.length - 1; j >= 0 && room.pts.length > 3; j--) {
    if (dist(room.pts[j], room.pts[(j + room.pts.length - 1) % room.pts.length]) < 0.5) removeCorner(room, j);
  }
}

function carriedBy(room) {
  return plan.items.filter((it) => inside([it.x, it.y], room.pts)).map((it) => ({ it, at: [it.x, it.y] }));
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
      leaf: ["double", "sliding", "none"].includes(o.leaf) ? o.leaf : "single",
    }))
    .filter((o) => o.wall >= 0 && o.wall < (corners.get(o.room) || 0));
  const items = (raw.items || []).map((it) => ({
    id: num(it.id),
    kind: Object.hasOwn(PIECES, it.kind) ? it.kind : "rect",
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
// Lettering carries a rim of the floor's colour, so it reads over lines.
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
  ["detail", "fill:none;stroke:@ink"],
  ["pad", "fill:@surface;stroke:@ink"],
  ["name", "fill:@ink;font-family:@font-body;paint-order:stroke;stroke:@surface;stroke-linejoin:round"],
  ["dim", "fill:@muted;font-family:@font-mono;paint-order:stroke;stroke:@surface;stroke-linejoin:round"],
  ["pick", "fill:none;stroke:@plate-3"],
  ["pick-fill", "fill:@selection;stroke:@plate-3"],
  ["handle", "fill:@surface;stroke:@plate-3"],
  ["ghost", "fill:none;stroke:@plate-3"],
  ["clash", "stroke:@ink"],
  ["hatch", "fill:none;stroke:@muted"],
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
  return `<text class="${cls}" x="${f(p[0])}" y="${f(p[1])}" font-size="${f(size)}" stroke-width="${f(size * 0.28)}" text-anchor="middle" dominant-baseline="central"${rot}>${esc(content)}</text>`;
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
    return parts.join("");
  }
  leavesOf(o, w).forEach(({ hinge, shut, tip, r }) => {
    const cross = (tip[0] - hinge[0]) * (shut[1] - hinge[1]) - (tip[1] - hinge[1]) * (shut[0] - hinge[0]);
    parts.push(line("ink", hinge, tip, u(1.5)));
    parts.push(`<path class="swing" d="M${xy(tip)}A${f(r)} ${f(r)} 0 0 ${cross > 0 ? 1 : 0} ${xy(shut)}" stroke-width="${f(u(1))}"/>`);
  });
  // Two panels in the wall's thickness, one passing behind the other.
  if (o.leaf === "sliding") {
    const t = WALL * 0.25;
    const run = o.width * 0.55;
    [
      [p0, w.d, WALL * 0.2],
      [p1, [-w.d[0], -w.d[1]], WALL * 0.55],
    ].forEach(([from, dir, depth]) => {
      const a = along(from, out, depth);
      const b = along(a, dir, run);
      parts.push(`<path class="pad" d="${ring([a, b, along(b, out, t), along(a, out, t)])}" stroke-width="${f(u(1))}"/>`);
    });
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

function pieceSvg(kind, w, d, u) {
  const p = piece(kind);
  let shape = `<rect x="${f(-w / 2)}" y="${f(-d / 2)}" width="${f(w)}" height="${f(d)}"/>`;
  if (p.shape) shape = p.shape(w, d);
  else if (p.round) shape = `<ellipse rx="${f(w / 2)}" ry="${f(d / 2)}"/>`;
  return [shape, p.art ? `<g stroke-width="${f(u(0.8))}">${p.art(w, d)}</g>` : ""];
}

function placing(it) {
  return `translate(${xy([it.x, it.y])}) rotate(${f(it.turn)})`;
}

function itemSvg(it, u, attrs) {
  const [shape, art] = pieceSvg(it.kind, it.w, it.d, u);
  return `<g class="item" transform="${placing(it)}" stroke-width="${f(u(1.25))}"${attrs}>${shape}${art}</g>`;
}

function outlineSvg(it, cls, width, attrs) {
  return `<g class="${cls}" transform="${placing(it)}" stroke-width="${f(width)}"${attrs}>${pieceSvg(it.kind, it.w, it.d, () => 0)[0]}</g>`;
}

// Labels are sized in screen pixels, so they are only drawn where they fit.
function itemLabel(it, u, scale) {
  const [hx, hy] = reach(it);
  const space = [2 * hx * scale - 8, 2 * hy * scale];
  const dims = sizeText(it.kind, it.w, it.d);
  const name = it.name.trim();
  const nameFits = name && name.length * 6.4 < space[0] && space[1] >= 18;
  const sizeFits = dims.length * 6.6 < space[0] && space[1] >= (nameFits ? 36 : 18);
  const c = [it.x, it.y];
  const parts = [];
  if (nameFits) parts.push(text("name", sizeFits ? along(c, [0, 1], -u(8)) : c, u(12.5), name));
  if (sizeFits) parts.push(text("dim", nameFits ? along(c, [0, 1], u(9)) : c, u(11), dims));
  return parts.length ? `<g pointer-events="none">${parts.join("")}</g>` : "";
}

// A wall's length slides along the wall, off the middle if a piece stands
// there, to the first place that is clear.
function roomLabels(room, u, scale, blocks) {
  const parts = [];
  wallsOf(room).forEach((w) => {
    if (w.len * scale < 40) return;
    const label = String(tenth(w.len));
    const long = u(label.length * 3.4 + 3);
    const [hw, hh] = isLevel(w) ? [long, u(7)] : isPlumb(w) ? [u(7), long] : [long, long];
    const spots = [0.5, 0.35, 0.65, 0.2, 0.8].filter((t) => Math.min(t, 1 - t) * w.len > long + u(6));
    const at = (t) => along(along(w.a, w.d, w.len * t), w.n, u(11));
    const t = spots.find((k) => clearOf(blocks, at(k), hw, hh)) ?? 0.5;
    parts.push(text("dim", at(t), u(11), label, readable(w.d)));
  });
  const xs = room.pts.map((p) => p[0]);
  if ((Math.max(...xs) - Math.min(...xs)) * scale > 70) {
    const name = room.name.trim();
    const area = squareMetres(room);
    const hw = u(Math.max(name.length * 3.8, area.length * 3.4) + 4);
    const c = labelPoint(room.pts, (q) => clearOf(blocks, q, hw, u(name ? 20 : 9)));
    if (name) parts.push(text("name", along(c, [0, 1], -u(9)), u(13.5), name));
    parts.push(text("dim", name ? along(c, [0, 1], u(9)) : c, u(11), area));
  }
  return parts.join("");
}

function clearanceSvg(list, u) {
  return list
    .map(({ a, b, gap }) => {
      const d = [(b[0] - a[0]) / gap, (b[1] - a[1]) / gap];
      const n = [-d[1], d[0]];
      const tick = (p) => line("pick", along(p, n, -u(4)), along(p, n, u(4)), u(1));
      const mid = along([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n, u(9));
      return line("pick", a, b, u(1)) + tick(a) + tick(b) + text("dim", mid, u(11), String(tenth(gap)), readable(d));
    })
    .join("");
}

function itemHandles(it, u, scale, sizing) {
  const hits = [];
  const marks = [];
  const s = u(9);
  const square = (lx, ly, key, cursor) => {
    const p = fromPiece(it, lx, ly);
    return `<rect class="handle" x="${f(p[0] - s / 2)}" y="${f(p[1] - s / 2)}" width="${f(s)}" height="${f(s)}" transform="rotate(${f(it.turn)} ${xy(p)})" stroke-width="${f(u(1.5))}" data-hit="size:${key}" data-cursor="${cursor}"/>`;
  };
  const hw = it.w / 2;
  const hd = it.d / 2;
  const [c, sn] = spin(it);
  const level = Math.abs(c) >= Math.abs(sn);
  if (it.d * scale >= 36) hits.push(square(hw, 0, "1,0", level ? "col" : "row"), square(-hw, 0, "-1,0", level ? "col" : "row"));
  if (it.w * scale >= 36) hits.push(square(0, hd, "0,1", level ? "row" : "col"), square(0, -hd, "0,-1", level ? "row" : "col"));
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].forEach(([sx, sy]) => hits.push(square(sx * hw, sy * hd, `${sx},${sy}`, "move")));
  if (!sizing) {
    const knob = fromPiece(it, 0, -hd - u(24));
    marks.push(line("pick", fromPiece(it, 0, -hd), knob, u(1.25)));
    hits.push(`<circle class="handle" cx="${f(knob[0])}" cy="${f(knob[1])}" r="${f(u(6))}" stroke-width="${f(u(1.5))}" data-hit="spin" data-cursor="grab"/>`);
  }
  return { hits, marks };
}

function chromeSvg(u, scale) {
  const marks = [];
  const hits = [];
  const thing = pickedThing();
  const kind = picked && picked.kind;
  const dash = `stroke-dasharray="${f(u(5))} ${f(u(4))}"`;
  const hatch = ' fill="url(#rp-hatch)"';
  const busy = drag && drag.moved ? drag.kind : "";
  const { found, doors } = clashes();

  plan.items.forEach((it) => {
    if (found.has(it.id)) marks.push(outlineSvg(it, "clash", u(1.25), hatch));
  });
  plan.openings.forEach((o) => {
    if (doors.has(o.id)) swingsOf(o).forEach((s) => marks.push(`<path class="clash" d="${ring(s)}" stroke-width="${f(u(1))}"${hatch}/>`));
  });

  if (kind === "room" && thing) {
    const walls = wallsOf(thing);
    marks.push(`<path class="pick" d="${ring(thing.pts)}" stroke-width="${f(u(2))}"/>`);
    if (walls[litWall]) marks.push(line("pick", walls[litWall].a, walls[litWall].b, u(5)));
    const band = Math.max(WALL, u(14));
    walls.forEach((w) => {
      const off = [-w.n[0] * (band / 2), -w.n[1] * (band / 2)];
      const cursor = Math.abs(w.n[0]) > Math.abs(w.n[1]) ? "col" : "row";
      hits.push(`<path class="hit" d="M${xy(along(w.a, off, 1))}L${xy(along(w.b, off, 1))}" stroke-width="${f(band)}" data-hit="wall:${w.i}" data-cursor="${cursor}"/>`);
    });
  }

  plan.openings.forEach((o) => {
    const at = placeOf(o);
    if (at) hits.push(`<path class="hit" d="${openingPatch(o, at.w, u(6), Math.max(WALL, u(8)) + u(6))}" data-hit="opening:${o.id}"/>`);
  });

  if (kind === "room" && thing && !busy) {
    const r = u(6);
    wallsOf(thing).forEach((w) => {
      if (w.len * scale < 56) return;
      // Outside the wall, so a press in the middle of a wall still moves it.
      const m = along(along(w.a, w.d, w.len / 2), w.n, -WALL - u(14));
      const plus = `M${f(m[0] - r / 2)} ${f(m[1])}H${f(m[0] + r / 2)}M${f(m[0])} ${f(m[1] - r / 2)}V${f(m[1] + r / 2)}`;
      hits.push(
        `<g class="split" data-hit="split:${w.i}"><circle class="handle" cx="${f(m[0])}" cy="${f(m[1])}" r="${f(r)}" stroke-width="${f(u(1.25))}"/><path class="pick" d="${plus}" stroke-width="${f(u(1.25))}"/></g>`
      );
    });
  }
  if (kind === "room" && thing) {
    const s = u(10);
    thing.pts.forEach((p, i) => {
      hits.push(`<rect class="handle" x="${f(p[0] - s / 2)}" y="${f(p[1] - s / 2)}" width="${f(s)}" height="${f(s)}" stroke-width="${f(u(1.5))}" data-hit="corner:${i}"/>`);
    });
  }

  if (kind === "item" && thing) {
    marks.push(outlineSvg(thing, "pick", u(2), ""));
    marks.push(clearanceSvg(clearances(thing, (o) => o.id === thing.id), u));
    if (busy !== "item") {
      const handles = itemHandles(thing, u, scale, busy === "size");
      marks.push(...handles.marks);
      hits.push(...handles.hits);
    }
    if (busy === "size") marks.push(text("dim", fromPiece(thing, 0, -thing.d / 2 - u(16)), u(12), sizeText(thing.kind, thing.w, thing.d)));
    if (busy === "spin") marks.push(text("dim", fromPiece(thing, 0, -thing.d / 2 - u(42)), u(12), `${tenth(thing.turn)}°`));
  }
  if (kind === "items") pickedItems().forEach((it) => marks.push(outlineSvg(it, "pick", u(2), "")));

  if (kind === "opening" && thing) {
    const at = placeOf(thing);
    if (at) {
      marks.push(`<path class="pick-fill" d="${openingPatch(thing, at.w, 0, WALL)}" stroke-width="${f(u(1.5))}"/>`);
      marks.push(openingDims(thing, at.w, u));
    }
  }

  if (carry && carry.item) {
    marks.push(`<g opacity="0.75">${itemSvg(carry.item, u, "")}</g>`);
    marks.push(outlineSvg(carry.item, "pick", u(2), ""));
    marks.push(clearanceSvg(clearances(carry.item, () => false), u));
  }
  guides.forEach(([a, b]) => marks.push(`<path class="pick" d="M${xy(a)}L${xy(b)}" stroke-width="${f(u(1))}" ${dash}/>`));

  if (busy === "marquee") {
    const [a, b] = [drag.a, drag.b];
    marks.push(`<path class="ghost" d="${ring([a, [b[0], a[1]], b, [a[0], b[1]]])}" stroke-width="${f(u(1.25))}" ${dash}/>`);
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

  const k = u(7);
  const defs = `<defs><pattern id="rp-hatch" patternUnits="userSpaceOnUse" width="${f(k)}" height="${f(k)}" patternTransform="rotate(45)"><path class="hatch" d="M${f(k / 2)} 0V${f(k)}" stroke-width="${f(u(0.75))}"/></pattern></defs>`;
  return `${defs}<g pointer-events="none">${marks.join("")}</g>${hits.join("")}`;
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
  // A piece's label is left off when something stands on its middle, as a
  // table does on a rug; the rug's size is in the panel when it is picked.
  plan.items.forEach((it, i) => {
    out.push(itemSvg(it, u, hit(`item:${it.id}`)));
    const covered = plan.items.slice(i + 1).some((o) => !piece(o.kind).under && partsOf(o).some((poly) => inside([it.x, it.y], poly)));
    if (!covered) out.push(itemLabel(it, u, scale));
  });
  const blocks = plan.items.map((it) => [it.x, it.y, ...reach(it)]);
  out.push(`<g pointer-events="none">${plan.rooms.map((r) => roomLabels(r, u, scale, blocks)).join("")}</g>`);
  if (chrome) out.push(chromeSvg(u, scale));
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

// The view that keeps the point under (sx, sy) in place while zooming.
function viewFor(sx, sy, factor, from) {
  const scale = clamp(from.scale * factor, MIN_SCALE, MAX_SCALE);
  return { x: from.x + sx / from.scale - sx / scale, y: from.y + sy / from.scale - sy / scale, scale };
}

function zoomAt(sx, sy, factor) {
  stopGlide();
  view = viewFor(sx, sy, factor, view);
  render();
}

function stopGlide() {
  if (glide) cancelAnimationFrame(glide);
  glide = 0;
  aim = null;
}

// Zoom steps and Fit travel rather than jump, so the eye keeps its place.
function glideTo(target) {
  stopGlide();
  if (still.matches) {
    view = { ...target };
    render();
    return;
  }
  const [W, H] = size();
  const from = { ...view };
  const centre = (v) => [v.x + W / 2 / v.scale, v.y + H / 2 / v.scale];
  const c0 = centre(from);
  const c1 = centre(target);
  const t0 = performance.now();
  aim = target;
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / GLIDE_MS);
    const e = 1 - (1 - k) ** 3;
    const scale = from.scale * (target.scale / from.scale) ** e;
    view = k < 1 ? { scale, x: c0[0] + (c1[0] - c0[0]) * e - W / 2 / scale, y: c0[1] + (c1[1] - c0[1]) * e - H / 2 / scale } : { ...target };
    render();
    glide = k < 1 ? requestAnimationFrame(tick) : 0;
    if (!glide) aim = null;
  };
  glide = requestAnimationFrame(tick);
}

function zoomCentre(factor) {
  const [W, H] = size();
  glideTo(viewFor(W / 2, H / 2, factor, aim || view));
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
    if (at) leavesOf(o, at.w).forEach((leaf) => grow(leaf.tip));
  });
  if (!xs.length) return null;
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}

function fit(smooth) {
  const box = extent() || [0, 0, 600, 400];
  const [W, H] = size();
  const pad = 48;
  const scale = clamp(Math.min((W - 2 * pad) / Math.max(box[2], 1), (H - 2 * pad) / Math.max(box[3], 1)), MIN_SCALE, MAX_SCALE);
  const target = { x: box[0] + box[2] / 2 - W / 2 / scale, y: box[1] + box[3] / 2 - H / 2 / scale, scale };
  if (smooth) glideTo(target);
  else {
    stopGlide();
    view = target;
    render();
  }
}

/* ── editing ────────────────────────────────────────────────────────────── */

function setMode(next) {
  mode = next;
  drag = null;
  draft = null;
  ghost = null;
  if (mode !== "measure") tape = null;
  frame.dataset.using = mode;
  frame.classList.remove("is-dragging");
  modeButtons.forEach((btn) => {
    const on = btn.dataset.use === mode;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
  showHint();
  render();
}

function showHint() {
  hintOut.textContent = mode === "select" && picked ? PICKED_HINTS[picked.kind] : HINTS[mode];
}

function pick(kind, id) {
  picked = kind ? { kind, id } : null;
  litWall = null;
  inspect();
  render();
}

function pickItems(ids) {
  if (ids.length > 1) picked = { kind: "items", ids };
  else picked = ids.length ? { kind: "item", id: ids[0] } : null;
  litWall = null;
  inspect();
  render();
}

function toggle(id) {
  const ids = pickedItems().map((it) => it.id);
  pickItems(ids.includes(id) ? ids.filter((k) => k !== id) : ids.concat(id));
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
    const o = { id: nextId++, kind, room: hit.room.id, wall: hit.w.i, at: 0, width: 0, hinge: 0, swing: "in", leaf: "single" };
    fitOn(o, hit.w, hit.t, kind === "door" ? DOOR : WINDOW);
    plan.openings.push(o);
    picked = { kind: "opening", id: o.id };
  });
  setMode("select");
}

// Rugs go to the bottom of the pile, everything else to the top.
function place(item) {
  if (piece(item.kind).under) plan.items.unshift(item);
  else plan.items.push(item);
}

function freeSpot() {
  const [W, H] = size();
  let c = snapPoint([view.x + W / 2 / view.scale, view.y + H / 2 / view.scale]);
  while (plan.items.some((it) => dist([it.x, it.y], c) < 1)) c = [c[0] + 20, c[1] + 20];
  return c;
}

function addPiece(entry, at) {
  const [kind, name, w, d] = entry;
  const c = at || freeSpot();
  if (mode !== "select") setMode("select");
  change(() => {
    const item = { id: nextId++, kind, name, x: c[0], y: c[1], w, d, turn: 0 };
    place(item);
    picked = { kind: "item", id: item.id };
  });
}

// On a phone the plan sits above the catalogue, so a piece added from below
// would land out of sight.
function showFrame() {
  const box = frame.getBoundingClientRect();
  if (box.bottom < 80 || box.top > window.innerHeight - 80) frame.scrollIntoView({ block: "center", behavior: still.matches ? "auto" : "smooth" });
}

function copies(items, gap) {
  return items.map((it) => {
    const copy = { ...it, id: nextId++, x: it.x + gap, y: it.y + gap };
    place(copy);
    return copy.id;
  });
}

function duplicate() {
  const items = pickedItems();
  if (!items.length) return;
  change(() => {
    const ids = copies(items, Math.max(step(), 10) * 2);
    picked = ids.length > 1 ? { kind: "items", ids } : { kind: "item", id: ids[0] };
  });
}

function copyPicked() {
  clip = pickedItems().map((it) => ({ ...it }));
  pastes = 0;
  return clip.length > 0;
}

function paste() {
  if (!clip.length) return;
  pastes += 1;
  change(() => {
    const ids = copies(clip, Math.max(step(), 10) * 2 * pastes);
    picked = ids.length > 1 ? { kind: "items", ids } : { kind: "item", id: ids[0] };
  });
}

// Several pieces turn together about the middle of the space they fill.
function turnPicked(by) {
  const items = pickedItems();
  if (!items.length) return;
  change(() => {
    const a = (by * Math.PI) / 180;
    const [cx, cy] = middleOf(items);
    items.forEach((it) => {
      if (items.length > 1) {
        const dx = it.x - cx;
        const dy = it.y - cy;
        it.x = tenth(cx + dx * Math.cos(a) - dy * Math.sin(a));
        it.y = tenth(cy + dx * Math.sin(a) + dy * Math.cos(a));
      }
      it.turn = wrapTurn(it.turn + by);
    });
  });
}

function reorder(front) {
  const items = pickedItems();
  if (!items.length) return;
  change(() => {
    const rest = plan.items.filter((it) => !items.includes(it));
    plan.items = front ? rest.concat(items) : items.concat(rest);
  });
}

function removePicked() {
  if (!picked) return;
  const { kind, id } = picked;
  const ids = pickedItems().map((it) => it.id);
  change(() => {
    if (kind === "room") {
      plan.rooms = plan.rooms.filter((r) => r.id !== id);
      plan.openings = plan.openings.filter((o) => o.room !== id);
    }
    if (kind === "opening") plan.openings = plan.openings.filter((o) => o.id !== id);
    if (ids.length) plan.items = plan.items.filter((it) => !ids.includes(it.id));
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
  const room = picked && picked.kind === "room" ? pickedThing() : null;
  const items = room ? carriedBy(room).map(({ it }) => it) : pickedItems();
  if (!room && !items.length) return;
  change(() => {
    if (room) room.pts = room.pts.map((p) => [p[0] + move[0], p[1] + move[1]]);
    items.forEach((it) => {
      it.x += move[0];
      it.y += move[1];
    });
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
  if (picked && picked.kind === "items") {
    const ids = picked.ids.filter((id) => find(plan.items, id));
    picked = ids.length > 1 ? { kind: "items", ids } : ids.length ? { kind: "item", id: ids[0] } : null;
  }
  const thing = pickedThing();
  if (picked && picked.kind !== "items" && !thing) picked = null;
  let kind = picked ? picked.kind : "plan";
  if (kind === "items") kind = "group";
  Object.entries(panels).forEach(([key, panel]) => {
    panel.hidden = key !== kind;
  });
  if (kind === "plan") showPlan();
  if (kind === "room") showRoom(thing);
  if (kind === "opening") showOpening(thing);
  if (kind === "item") showItem(thing);
  if (kind === "group") groupTitle.textContent = `${picked.ids.length} pieces`;
  showHint();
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

function pressed(buttons, attr, value) {
  buttons.forEach((btn) => {
    const on = btn.dataset[attr] === value;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function showOpening(o) {
  const at = placeOf(o);
  const door = o.kind === "door";
  openingTitle.textContent = door ? "Door" : "Window";
  put(openingWidth, tenth(o.width));
  put(openingAt, tenth(o.at));
  if (at) {
    openingWidth.max = String(Math.floor(at.w.len));
    openingAt.max = String(Math.floor(at.w.len - o.width));
  }
  leafRow.hidden = !door;
  swingRow.hidden = !door || o.leaf === "sliding" || o.leaf === "none";
  hingeBtn.hidden = !door || o.leaf !== "single";
  pressed(leafButtons, "leaf", o.leaf);
  pressed(swingButtons, "swing", o.swing);
}

function showItem(it) {
  put(itemName, it.name);
  put(itemWidth, tenth(it.w));
  put(itemDepth, tenth(it.d));
  put(itemTurn, tenth(it.turn));
  const why = clashes().found.get(it.id);
  itemNote.hidden = !why;
  itemNote.textContent = why ? why.join(" ") : "";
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
  it.turn = wrapTurn(v);
});

function bindChoice(buttons, field) {
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const o = pickedThing();
      if (!o) return;
      change(() => {
        o[field] = btn.dataset[field];
      });
    });
  });
}

bindChoice(swingButtons, "swing");
bindChoice(leafButtons, "leaf");
hingeBtn.addEventListener("click", () => {
  const o = pickedThing();
  if (!o) return;
  change(() => {
    o.hinge = o.hinge ? 0 : 1;
  });
});

["roomDelete", "openingDelete", "itemDelete", "groupDelete"].forEach((id) => document.getElementById(id).addEventListener("click", removePicked));
["itemRotate", "groupRotate"].forEach((id) => document.getElementById(id).addEventListener("click", () => turnPicked(90)));
["itemDuplicate", "groupDuplicate"].forEach((id) => document.getElementById(id).addEventListener("click", duplicate));
document.getElementById("itemFront").addEventListener("click", () => reorder(true));
document.getElementById("itemBack").addEventListener("click", () => reorder(false));

/* ── the pointer ────────────────────────────────────────────────────────── */

const EDITS = new Set(["room", "wall", "corner", "item", "items", "opening", "size", "spin"]);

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

function startCornerDrag(evt, room, i, inserted) {
  startDrag(evt, { kind: "corner", room, i, inserted, orig: room.pts.map((q) => q.slice()), held: hold(room) });
}

// Double presses are counted here rather than by dblclick, because every
// press redraws the plan and the second one lands on a new element.
function pressedTwice(evt, key) {
  const twice =
    lastPress !== null && lastPress.key === key && evt.timeStamp - lastPress.time < 400 && Math.hypot(evt.clientX - lastPress.at[0], evt.clientY - lastPress.at[1]) < 6;
  lastPress = twice ? null : { key, time: evt.timeStamp, at: [evt.clientX, evt.clientY] };
  return twice;
}

svg.addEventListener("pointerdown", (evt) => {
  if (evt.pointerType === "touch") touches.set(evt.pointerId, [evt.clientX, evt.clientY]);
  stopGlide();
  if (touches.size === 2) {
    startPinch();
    return;
  }
  if (touches.size > 2 || pinch) return;
  settle();
  free = evt.altKey;
  const panFrom = { view: [view.x, view.y] };
  if (evt.button === 1) {
    evt.preventDefault();
    capture(evt);
    startDrag(evt, { kind: "pan", ...panFrom });
    return;
  }
  if (evt.button !== 0) return;
  capture(evt);
  const p = toWorld(evt);

  if (mode === "room") {
    startDrag(evt, { kind: draft && draft.pts ? "corner-click" : "press", a: snapPoint(p), ...panFrom });
    return;
  }
  if (mode === "door" || mode === "window") {
    startDrag(evt, { kind: "place", ...panFrom });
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
  const key = target ? target.dataset.hit : "";
  const twice = pressedTwice(evt, key);
  if (!target) {
    if (evt.shiftKey) {
      startDrag(evt, { kind: "marquee", a: p, b: p, base: pickedItems().map((it) => it.id) });
      return;
    }
    if (picked) pick(null);
    startDrag(evt, { kind: "pan", ...panFrom });
    return;
  }
  const [kind, arg] = key.split(":");
  const id = Number(arg);
  const room = picked && picked.kind === "room" ? pickedThing() : null;
  // Furniture stands on a floor, so a box drawn to catch it starts on one.
  if (evt.shiftKey && kind === "room") {
    startDrag(evt, { kind: "marquee", a: p, b: p, base: pickedItems().map((it) => it.id) });
    return;
  }

  if (kind === "corner" && twice) {
    change(() => removeCorner(room, id));
    return;
  }
  if (kind === "split" || (kind === "wall" && twice)) {
    const w = wallsOf(room)[id];
    begin();
    insertCorner(room, id, kind === "split" ? w.len / 2 : clamp(snap(onWall(p, w).t), 1, w.len - 1));
    startCornerDrag(evt, room, id + 1, true);
    inspect();
    render();
    return;
  }
  if (kind === "corner") {
    startCornerDrag(evt, room, id, false);
    return;
  }
  if (kind === "wall") {
    startDrag(evt, { kind, room, i: id });
    return;
  }
  if (kind === "size" || kind === "spin") {
    const it = pickedThing();
    const [sx, sy] = kind === "size" ? arg.split(",").map(Number) : [0, 0];
    startDrag(evt, { kind, item: it, orig: { ...it }, sx, sy });
    render();
    return;
  }
  if (kind === "item") {
    if (evt.shiftKey) {
      toggle(id);
      return;
    }
    if (picked && picked.kind === "items" && picked.ids.includes(id)) {
      startDrag(evt, { kind: "items", clicked: id, origs: pickedItems().map((it) => ({ it, at: [it.x, it.y] })) });
      return;
    }
    if (!picked || picked.kind !== "item" || picked.id !== id) pick("item", id);
    const it = pickedThing();
    startDrag(evt, { kind: "item", item: it, orig: [it.x, it.y] });
    return;
  }
  if (!picked || picked.kind !== kind || picked.id !== id) pick(kind, id);
  const thing = pickedThing();
  if (kind === "room") startDrag(evt, { kind, room: thing, orig: thing.pts.map((q) => q.slice()), carried: carriedBy(thing) });
  if (kind === "opening") startDrag(evt, { kind, o: thing, width: thing.width });
});

// A second finger turns whatever the first was doing into a pinch, and takes
// back anything the first finger had already moved.
function startPinch() {
  if (drag) {
    if (before !== null) {
      plan = JSON.parse(before);
      before = null;
    }
    if (drag.kind === "rect") draft = null;
    if (drag.kind === "tape") tape = null;
    drag = null;
    guides = [];
    frame.classList.remove("is-dragging");
  }
  const [a, b] = [...touches.values()];
  const box = svg.getBoundingClientRect();
  const mid = [(a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top];
  pinch = { gap: Math.max(1, dist(a, b)), scale: view.scale, world: [view.x + mid[0] / view.scale, view.y + mid[1] / view.scale] };
  inspect();
  render();
}

function movePinch() {
  const [a, b] = [...touches.values()];
  const box = svg.getBoundingClientRect();
  const mid = [(a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top];
  const scale = clamp((pinch.scale * dist(a, b)) / pinch.gap, MIN_SCALE, MAX_SCALE);
  view = { scale, x: pinch.world[0] - mid[0] / scale, y: pinch.world[1] - mid[1] / scale };
  render();
}

// A wall moves square to itself and its neighbours keep their direction,
// growing or shrinking to meet it. A neighbour in line with it cannot do that,
// so it gets a new corner and the wall steps out from it.
function prepareWall(dr) {
  const room = dr.room;
  const walls = wallsOf(room);
  const n = walls.length;
  const w = walls[dr.i];
  const prev = walls[(dr.i + n - 1) % n];
  const next = walls[(dr.i + 1) % n];
  const inLine = (o) => Math.abs(o.d[0] * w.d[1] - o.d[1] * w.d[0]) < IN_LINE;
  Object.assign(dr, {
    A: room.pts[dr.i],
    B: room.pts[(dr.i + 1) % n],
    a0: w.a.slice(),
    b0: w.b.slice(),
    d: w.d,
    n: w.n,
    prevD: prev.d,
    nextD: next.d,
    stepA: inLine(prev),
    stepB: inLine(next),
  });
  if (dr.stepA) insertCorner(room, prev.i, prev.len);
  if (dr.stepB) insertCorner(room, room.pts.indexOf(dr.B), 0);
  dr.held = hold(room);
}

function moveWall(dr, p) {
  const k = snap((p[0] - dr.from[0]) * dr.n[0] + (p[1] - dr.from[1]) * dr.n[1]);
  const a1 = along(dr.a0, dr.n, k);
  const b1 = along(dr.b0, dr.n, k);
  const A = dr.stepA ? a1 : meet(dr.a0, dr.prevD, a1, dr.d);
  const B = dr.stepB ? b1 : meet(dr.b0, dr.nextD, b1, dr.d);
  dr.A.splice(0, 2, A[0], A[1]);
  dr.B.splice(0, 2, B[0], B[1]);
  rehang(dr.room, dr.held);
}

function resize(dr, p) {
  const it = dr.item;
  const o = dr.orig;
  const l = toPiece(o, p);
  let cx = 0;
  let cy = 0;
  if (dr.sx) {
    const fixed = (-dr.sx * o.w) / 2;
    it.w = Math.max(5, snap((l[0] - fixed) * dr.sx));
    cx = fixed + (dr.sx * it.w) / 2;
  }
  if (dr.sy) {
    const fixed = (-dr.sy * o.d) / 2;
    it.d = Math.max(5, snap((l[1] - fixed) * dr.sy));
    cy = fixed + (dr.sy * it.d) / 2;
  }
  const c = fromPiece(o, cx, cy);
  it.x = tenth(c[0]);
  it.y = tenth(c[1]);
}

function hover(p) {
  if (mode === "room" && draft && draft.pts) {
    draft.at = draftPoint(p);
    render();
  } else if (mode === "door" || mode === "window") {
    const hit = nearestWall(p, (HIT * 5) / view.scale);
    ghost = null;
    if (hit) {
      ghost = { kind: mode, w: hit.w, at: 0, width: 0, hinge: 0, swing: "in", leaf: "single" };
      fitOn(ghost, hit.w, hit.t, mode === "door" ? DOOR : WINDOW);
    }
    render();
  }
}

svg.addEventListener("pointermove", (evt) => {
  if (touches.has(evt.pointerId)) touches.set(evt.pointerId, [evt.clientX, evt.clientY]);
  if (pinch) {
    if (touches.size === 2) movePinch();
    return;
  }
  free = evt.altKey;
  const p = toWorld(evt);
  if (!drag) {
    hover(p);
    return;
  }
  if (evt.pointerId !== drag.pointer) return;
  if (!drag.moved) {
    if (Math.hypot(evt.clientX - drag.client[0], evt.clientY - drag.client[1]) < 3) return;
    drag.moved = true;
    frame.classList.add("is-dragging");
    if (EDITS.has(drag.kind)) begin();
    if (drag.kind === "press") drag.kind = "rect";
    if (drag.kind === "corner-click" || drag.kind === "place") drag.kind = "pan";
    if (drag.kind === "wall") prepareWall(drag);
  }
  const shift = [snap(p[0] - drag.from[0]), snap(p[1] - drag.from[1])];
  const tol = HIT / view.scale;
  guides = [];

  if (drag.kind === "pan") {
    view.x = drag.view[0] - (evt.clientX - drag.client[0]) / view.scale;
    view.y = drag.view[1] - (evt.clientY - drag.client[1]) / view.scale;
  } else if (drag.kind === "tape") {
    tape.b = snapPoint(p);
  } else if (drag.kind === "rect") {
    draft = { rect: [drag.a, snapPoint(p)] };
  } else if (drag.kind === "marquee") {
    drag.b = p;
    const [x0, x1] = [Math.min(drag.a[0], p[0]), Math.max(drag.a[0], p[0])];
    const [y0, y1] = [Math.min(drag.a[1], p[1]), Math.max(drag.a[1], p[1])];
    const caught = plan.items.filter((it) => {
      const [hx, hy] = reach(it);
      return it.x + hx >= x0 && it.x - hx <= x1 && it.y + hy >= y0 && it.y - hy <= y1;
    });
    const ids = [...new Set([...drag.base, ...caught.map((it) => it.id)])];
    picked = ids.length > 1 ? { kind: "items", ids } : ids.length ? { kind: "item", id: ids[0] } : null;
    inspect();
  } else if (drag.kind === "room") {
    const [dx, dy] = free ? shift : pullToRooms(drag.room, shift, drag.orig, tol);
    drag.room.pts = drag.orig.map((q) => [q[0] + dx, q[1] + dy]);
    drag.carried.forEach(({ it, at }) => {
      it.x = at[0] + dx;
      it.y = at[1] + dy;
    });
  } else if (drag.kind === "wall") {
    moveWall(drag, p);
  } else if (drag.kind === "corner") {
    const n = drag.orig.length;
    const q = snapPoint(p);
    if (!free) {
      [drag.orig[(drag.i + n - 1) % n], drag.orig[(drag.i + 1) % n]].forEach((r) => {
        if (Math.abs(q[0] - r[0]) < tol) q[0] = r[0];
        if (Math.abs(q[1] - r[1]) < tol) q[1] = r[1];
      });
    }
    drag.room.pts[drag.i] = q;
    rehang(drag.room, drag.held);
  } else if (drag.kind === "item") {
    const it = drag.item;
    it.x = drag.orig[0] + shift[0];
    it.y = drag.orig[1] + shift[1];
    if (!free) guides = alignToItems(it, tol, pullToWalls(it, tol), (o) => o.id === it.id);
  } else if (drag.kind === "items") {
    drag.origs.forEach(({ it, at }) => {
      it.x = at[0] + shift[0];
      it.y = at[1] + shift[1];
    });
  } else if (drag.kind === "size") {
    resize(drag, p);
  } else if (drag.kind === "spin") {
    const a = (Math.atan2(p[1] - drag.item.y, p[0] - drag.item.x) * 180) / Math.PI + 90;
    drag.item.turn = wrapTurn(free ? tenth(a) : Math.round(a / TURN_STEP) * TURN_STEP);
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
  touches.delete(evt.pointerId);
  if (pinch) {
    if (touches.size < 2) pinch = null;
    return;
  }
  if (!drag || evt.pointerId !== drag.pointer) return;
  try {
    svg.releasePointerCapture(drag.pointer);
  } catch (err) {
    /* released with the pointer */
  }
  const done = drag;
  drag = null;
  guides = [];
  frame.classList.remove("is-dragging");
  if (evt.type === "pointercancel") {
    if (before !== null) {
      plan = JSON.parse(before);
      before = null;
    }
    draft = done.kind === "rect" ? null : draft;
    inspect();
    render();
    return;
  }
  const p = toWorld(evt);
  if (done.kind === "press") {
    draft = { pts: [done.a], at: done.a };
    render();
  } else if (done.kind === "corner-click") {
    addCorner(p);
  } else if (done.kind === "place") {
    placeOpening(p);
  } else if (done.kind === "rect" && draft && draft.rect) {
    const [a, b] = draft.rect;
    draft = null;
    if (Math.abs(b[0] - a[0]) >= 20 && Math.abs(b[1] - a[1]) >= 20) {
      const x0 = Math.min(a[0], b[0]);
      const y0 = Math.min(a[1], b[1]);
      const x1 = Math.max(a[0], b[0]);
      const y1 = Math.max(a[1], b[1]);
      makeRoom([
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ]);
    } else render();
  } else if (done.kind === "items" && !done.moved) {
    pickItems([done.clicked]);
  } else if ((done.kind === "wall" || done.kind === "corner") && (done.moved || done.inserted)) {
    tidy(done.room);
    settle();
    inspect();
    render();
  } else if (EDITS.has(done.kind) && done.moved) {
    settle();
    inspect();
    render();
  } else {
    render();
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
    stopGlide();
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

/* ── the catalogue panel ────────────────────────────────────────────────── */

function tileArt(kind, w, d) {
  const box = [-w / 2 - 3, -d / 2 - 3, w + 6, d + 6];
  const k = Math.min(56 / box[2], 40 / box[3]);
  const u = (n) => n / k;
  const [shape, art] = pieceSvg(kind, w, d, u);
  return `<svg class="tile-art" viewBox="${box.map(f).join(" ")}" aria-hidden="true"><g class="item" stroke-width="${f(u(1.1))}">${shape}${art}</g></svg>`;
}

// A piece dragged out of the catalogue is drawn on the plan while the pointer
// is over it, with the same magnets as a piece already there.
function carryTo(evt) {
  const box = svg.getBoundingClientRect();
  const over = evt.clientX >= box.left && evt.clientX <= box.right && evt.clientY >= box.top && evt.clientY <= box.bottom;
  guides = [];
  carry.item = null;
  if (over) {
    free = evt.altKey;
    const [kind, name, w, d] = carry.entry;
    const p = toWorld(evt);
    const item = { kind, name, w, d, turn: 0, x: snap(p[0]), y: snap(p[1]) };
    if (!free) {
      const tol = HIT / view.scale;
      guides = alignToItems(item, tol, pullToWalls(item, tol), () => false);
    }
    carry.item = item;
  }
  render();
}

function endCarry() {
  carry = null;
  guides = [];
  document.documentElement.classList.remove("is-carrying");
}

function tile(entry, group) {
  const [kind, , w, d] = entry;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tile";
  btn.innerHTML = `${tileArt(kind, w, d)}<span class="tile-name"></span><span class="tile-size">${sizeText(kind, w, d)}</span>`;
  btn.querySelector(".tile-name").textContent = titleOf(entry);
  btn.setAttribute("aria-label", `Add ${titleOf(entry)}, ${sizeText(kind, w, d)} cm`);
  btn.dataset.find = `${titleOf(entry)} ${group}`.toLowerCase();
  let press = null;
  let swallow = false;
  btn.addEventListener("pointerdown", (evt) => {
    if (evt.button !== 0) return;
    press = { id: evt.pointerId, at: [evt.clientX, evt.clientY] };
    // A finger on a tile scrolls the catalogue, so only a mouse or pen drags.
    if (evt.pointerType !== "touch") {
      try {
        btn.setPointerCapture(evt.pointerId);
      } catch (err) {
        /* a pointer that has already gone */
      }
    }
  });
  btn.addEventListener("pointermove", (evt) => {
    if (!press || evt.pointerId !== press.id || evt.pointerType === "touch") return;
    if (!carry) {
      if (Math.hypot(evt.clientX - press.at[0], evt.clientY - press.at[1]) < 5) return;
      if (mode !== "select") setMode("select");
      carry = { entry, item: null };
      document.documentElement.classList.add("is-carrying");
    }
    carryTo(evt);
  });
  const end = (evt, drop) => {
    if (!press || evt.pointerId !== press.id) return;
    press = null;
    if (!carry) return;
    const item = carry.item;
    endCarry();
    swallow = true;
    if (drop && item) addPiece(entry, [item.x, item.y]);
    else render();
  };
  btn.addEventListener("pointerup", (evt) => end(evt, true));
  btn.addEventListener("pointercancel", (evt) => end(evt, false));
  btn.addEventListener("click", () => {
    if (swallow) {
      swallow = false;
      return;
    }
    addPiece(entry);
    showFrame();
  });
  return btn;
}

function buildCatalogue() {
  shelves.replaceChildren(
    ...SHELVES.map(([group, entries]) => {
      const shelf = document.createElement("div");
      shelf.className = "shelf";
      const head = document.createElement("p");
      head.className = "shelf-label";
      head.textContent = group;
      const tiles = document.createElement("div");
      tiles.className = "tiles";
      tiles.append(...entries.map((entry) => tile(entry, group)));
      shelf.append(head, tiles);
      return shelf;
    })
  );
}

findIn.addEventListener("input", () => {
  const q = findIn.value.trim().toLowerCase();
  let shown = 0;
  shelves.querySelectorAll(".shelf").forEach((shelf) => {
    let any = false;
    shelf.querySelectorAll(".tile").forEach((t) => {
      t.hidden = Boolean(q) && !t.dataset.find.includes(q);
      any = any || !t.hidden;
    });
    shelf.hidden = !any;
    if (any) shown += 1;
  });
  libraryEmpty.hidden = shown > 0;
});

/* ── the toolbar and the keyboard ───────────────────────────────────────── */

modeButtons.forEach((btn) => btn.addEventListener("click", () => setMode(btn.dataset.use)));
undoBtn.addEventListener("click", undo);
redoBtn.addEventListener("click", redo);
snapIn.addEventListener("change", () => {
  snapIn.value = String(clamp(Math.round(Number(snapIn.value)) || 0, 0, 100));
});

document.getElementById("zoomIn").addEventListener("click", () => zoomCentre(1.25));
document.getElementById("zoomOut").addEventListener("click", () => zoomCentre(0.8));
document.getElementById("fit").addEventListener("click", () => fit(true));

document.getElementById("clear").addEventListener("click", () => {
  tape = null;
  change(() => {
    plan = { rooms: [], openings: [], items: [] };
    picked = null;
  });
});

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

document.getElementById("save").addEventListener("click", () => {
  download("room-plan.json", new Blob([`${JSON.stringify({ app: "room-planner", version: 1, ...plan })}\n`], { type: "application/json" }));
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
    fit(false);
  } catch (err) {
    fileError.hidden = false;
  }
});

function planFile(fonts) {
  const ext = extent() || [0, 0, 100, 100];
  const pad = 30;
  const box = [ext[0] - pad, ext[1] - pad, ext[2] + 2 * pad, ext[3] + 2 * pad];
  const body = buildSvg({ chrome: false, scale: EXPORT_SCALE, box });
  const doc =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(box[2] * EXPORT_SCALE)}" height="${f(box[3] * EXPORT_SCALE)}" viewBox="${box.map(f).join(" ")}">` +
    `<style>${fonts}${paintCss("", lightTokens())}</style>${body}</svg>`;
  return { doc, box };
}

// An image drawn from an SVG cannot reach the page's fonts, so the PNG's SVG
// carries the two faces the plan is lettered in.
async function fontFaces() {
  const wanted = new Set(["Zilla Slab", "Cousine"]);
  const rules = [];
  const walk = (sheet) => {
    let list;
    try {
      list = sheet.cssRules;
    } catch (err) {
      return;
    }
    Array.from(list).forEach((rule) => {
      if (rule.styleSheet) walk(rule.styleSheet);
      else if (rule instanceof CSSFontFaceRule) rules.push(rule);
    });
  };
  Array.from(document.styleSheets).forEach(walk);
  const faces = rules
    .map((rule) => ({
      rule,
      family: rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim(),
      weight: rule.style.getPropertyValue("font-weight").trim() || "400",
      basic: /U\+0+-0*FF\b/i.test(rule.style.getPropertyValue("unicode-range")),
    }))
    .filter((face) => wanted.has(face.family) && (face.weight === "400" || face.weight === "normal") && face.basic);
  const css = await Promise.all(
    faces.map(async ({ rule, family }) => {
      const url = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue("src"));
      if (!url) return "";
      const blob = await (await fetch(new URL(url[1], rule.parentStyleSheet.href || window.location.href))).blob();
      const data = await new Promise((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.onerror = fail;
        reader.readAsDataURL(blob);
      });
      return `@font-face{font-family:"${family}";font-weight:400;src:url(${data})}`;
    })
  );
  return css.join("");
}

document.getElementById("exportSvg").addEventListener("click", () => {
  const { doc } = planFile("");
  download("room-plan.svg", new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${doc}\n`], { type: "image/svg+xml" }));
});

document.getElementById("exportPng").addEventListener("click", async () => {
  let fonts = "";
  try {
    fonts = await fontFaces();
  } catch (err) {
    /* without the faces the lettering falls back to the system's */
  }
  const { doc, box } = planFile(fonts);
  const url = URL.createObjectURL(new Blob([doc], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(PNG_SCALE, Math.sqrt(40e6 / (box[2] * box[3])));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(box[2] * EXPORT_SCALE * k);
    canvas.height = Math.round(box[3] * EXPORT_SCALE * k);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((done) => canvas.toBlob(done, "image/png"));
    download("room-plan.png", png);
  } finally {
    URL.revokeObjectURL(url);
  }
});

const TOOL_KEYS = { v: "select", r: "room", d: "door", w: "window", m: "measure" };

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
  if (mod && key === "a" && plan.items.length) {
    evt.preventDefault();
    pickItems(plan.items.map((it) => it.id));
    return;
  }
  if (mod && (key === "c" || key === "x")) {
    if (copyPicked()) {
      evt.preventDefault();
      if (key === "x") removePicked();
    }
    return;
  }
  if (mod && key === "v") {
    if (clip.length) {
      evt.preventDefault();
      paste();
    }
    return;
  }
  if (mod || evt.altKey) return;

  if (evt.key === "Escape") {
    if (carry) {
      endCarry();
      render();
    } else if (mode !== "select") setMode("select");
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
  if (TOOL_KEYS[key]) {
    setMode(TOOL_KEYS[key]);
    return;
  }
  if (key === "t") {
    turnPicked(evt.shiftKey ? -90 : 90);
    return;
  }
  if (evt.key === "+" || evt.key === "=") {
    zoomCentre(1.25);
    return;
  }
  if (evt.key === "-") {
    zoomCentre(0.8);
    return;
  }
  if (evt.key === "0") {
    fit(true);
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
const live = (token) => `var(--pp-${token})`;
screenInks.textContent = `${paintCss("#plan ", live)}\n${paintCss(".tile-art ", live)}`;
document.head.appendChild(screenInks);

buildCatalogue();
plan = stored() || {
  rooms: [{ id: 1, name: "Room 1", pts: [[0, 0], [400, 0], [400, 300], [0, 300]] }],
  openings: [],
  items: [],
};
countIds();
syncHistory();
setMode("select");
inspect();
fit(false);
