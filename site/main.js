// Selection, modes, and the camera. Both drawings share one camera and one layout, so
// switching between them never moves the map.
"use strict";

// --------------------------------------------------------------------- state

const VIEWS = ["auto", "logic", "circuit"];    // "auto" turns from logic to circuit as you zoom in
// `peek` is a drawing shown for now in place of the one "auto" would pick, until the zoom catches up.
// `reg` is the last register chosen, used as the example when zooming in on a bus.
// `before` is what was selected before a path was highlighted.
const state = { view: "auto", peek: null, mode: MODES[1], id: "about", reg: "r0", before: "about", front: "logic" };
// Parts that stand for a whole signal path fade everything else.
const FOCUS = { st: "st", alu: "wr", a: "ra", bb: "rb", pc: "pc", bank: "md" };
// The nearest logic part to the ones only the circuit has.
const LOGIC_PART = { hold: "addr", load: "addr", pre: "a", nospsr: "copy" }, CIRCUIT_PART = { nospsr: "copy" };

const byId = (id) => document.getElementById(id);
const map = byId("map"), layers = { logic: byId("logic"), circuit: byId("circuit") };

// -------------------------------------------------------------------- camera

const MAX_ZOOM = 9, BOUNDS = CIRCUIT.bounds;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const view = { x: 0, y: 0, k: 1 };             // top-left corner, and pixels per unit
let fitted = true, last, frame, saving;
const size = () => layers.logic.getBoundingClientRect();  // the drawings, inside the border
const fitZoom = () => { const { width, height } = size(); return Math.min(width / BOUNDS.w, height / BOUNDS.h); };

// How much of the circuit shows through, from 0 to 1.
const narrow = () => size().width < 700 || size().height < 350;  // a phone, either way up
function autoShare() {
  const from = Math.max(narrow() ? 0.3 : 0.42, fitZoom() * 1.5), t = Math.min(1, Math.max(0, Math.log(view.k / from) / Math.log(1.5)));
  return t * t * (3 - 2 * t);
}
function circuitShare() {
  const shown = state.view === "auto" ? state.peek : state.view;
  return shown ? +(shown === "circuit") : autoShare();
}
function applyView() {
  const { width, height } = size(), { x, y, k } = view, share = circuitShare();
  if (!width) return;
  if (state.peek && autoShare() === +(state.peek === "circuit")) state.peek = null;  // auto agrees again
  last = { width, height };
  for (const [name, svg] of Object.entries(layers)) {
    const part = Math.min(1, 1.5 * (name === "circuit" ? share : 1 - share));  // both strong in the middle
    svg.classList.toggle("hidden", part === 0);
    svg.style.opacity = part;
    if (part) svg.setAttribute("viewBox", `${x} ${y} ${width / k} ${height / k}`);
  }
  // Keep lines visible when zoomed out, and open the inverters up when zoomed in.
  layers.circuit.style.setProperty("--thin", Math.max(Math.min(1, 2.4 / k), 0.42 / k));
  layers.logic.style.setProperty("--line", Math.max(1.5 / k, 4));
  layers.circuit.classList.toggle("near", k > 0.8);
  layers.circuit.classList.toggle("close", k > 2.6);
  placePins(share, width);
  const front = share < 0.5 ? "logic" : "circuit";
  if (front !== state.front) { state.front = front; describe(); }
  clearTimeout(saving);
  saving = setTimeout(saveHash, 250);
}
// Keep the names of the columns and rows in view at the edges of the circuit.
const makePin = (pin) => {
  const e = document.createElement("span");
  e.textContent = pin.text;
  if (pin.id) e.dataset.pin = pin.id;
  byId("pins").append(e);
  return { ...pin, e, shown: null };
};
// Big boxes that need their name kept in view in the logic drawing only.
const LOGIC_PINS = [["sel", "Register select"], ["bank", "Mode decoder"], ["xctl", "Instruction decoder and control"], ["xmem", "Memory"], ["xint", "Interrupt controller"]];
const columnPins = [...CIRCUIT.pinned, ...LOGIC_PINS.map(([id, text]) => ({ id, text }))].map(makePin), rowPins = CIRCUIT.pinnedRows.map(makePin);
// Where each of those parts has its box and its name in the logic drawing.
function measureNames() {
  const { left, top } = size(), { x, y, k } = view;
  for (const pin of columnPins) {
    const g = pin.id !== "M" && layers.logic.querySelector(`[data-id="${pin.id}"]:has(> .box)`);
    if (!g) continue;
    const box = g.querySelector(".box").getBBox(), names = [...g.querySelectorAll("text")].map((t) => t.getBoundingClientRect());
    pin.box = { x: box.x, y: box.y, right: box.x + box.width, bottom: box.y + box.height };
    pin.name = { x: Math.min(...names.map((r) => r.left - left)) / k + x, right: Math.max(...names.map((r) => r.right - left)) / k + x,
      y: Math.min(...names.map((r) => r.top - top)) / k + y, bottom: Math.max(...names.map((r) => r.bottom - top)) / k + y };
  }
}
function placePins(share, width) {
  const { x, y, k } = view, bottom = y + size().height / k, end = x + width / k;
  const show = (pin, opacity, left, top) => {
    const on = opacity > 0;
    if (on !== pin.shown) pin.e.hidden = !(pin.shown = on);
    if (!on) return;
    pin.e.style.opacity = opacity;
    pin.e.style.transform = `translate(${left}px, ${top}px) translate(${pin.id ? "-50%, 0" : "0, -50%"})`;
  };
  for (const pin of columnPins) {
    // In the middle of whatever part of the column can be seen, if it fits.
    const { box = pin, name } = pin, from = pin.x ?? box.x, to = pin.x === undefined ? box.right : pin.x + pin.w;
    const left = Math.max(0, (from - x) * k), right = Math.min(width, (to - x) * k);
    const near = pin.top === undefined ? y > pin.from : pin.top < bottom, top = pin.top === undefined ? 6 : Math.max(6, (pin.top - y) * k - 10);
    const fits = right - left > pin.text.length * 7 + 8;
    const inCircuit = near && y < pin.to && fits;
    // In the logic drawing, only once the name inside the box is no longer all in view.
    const inLogic = name && fits && y > box.y && y < box.bottom && (name.y < y || name.bottom > bottom || name.x < x || name.right > end);
    show(pin, (inCircuit ? share : 0) + (inLogic ? 1 - share : 0), (left + right) / 2, share < 0.5 ? 6 : top);
  }
  for (const pin of rowPins) {
    show(pin, k > 0.4 && x > pin.x && x < pin.to && pin.y > y + 34 / k && pin.y < bottom - 12 / k ? share : 0, 6, (pin.y - y) * k);
  }
}
// The view that shows an area, with some space around it.
function around(area, space = 1) {
  const { width, height } = size(), k = Math.min(MAX_ZOOM, width / (area.w * space), height / (area.h * space));
  return { x: area.x + area.w / 2 - width / k / 2, y: area.y + area.h / 2 - height / k / 2, k };
}
const stop = () => cancelAnimationFrame(frame);
function jump(to) {
  stop();
  Object.assign(view, to);
  fitted = false;
  applyView();
}
function fit() { jump(around(BOUNDS)); fitted = true; }
// The opening view. On a phone the whole map is too small to read, so start at the low registers.
function home() {
  if (!narrow()) return fit();
  const k = 0.2, { width, height } = size();
  jump({ x: 3500 - width / k / 2, y: 1950 - height / k / 2, k });
}
// Fly to another view. Long trips pull back on the way, so you can see where you are going.
// The path is from van Wijk and Nuij, "Smooth and efficient zooming and panning" (2003).
function glide(to) {
  if (calm.matches) return jump(to);
  stop();
  fitted = false;
  const { width, height } = size(), RHO = 1.4;
  const middle = ({ x, y, k }) => [x + width / k / 2, y + height / k / 2, width / k];
  const [x0, y0, w0] = middle(view), [x1, y1, w1] = middle(to);
  const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
  let length, at;                              // at(t) gives how far along to be, and how wide a view
  if (dist < 1e-3 * Math.min(w0, w1)) {
    length = Math.abs(Math.log(w1 / w0)) / RHO;
    at = (t) => [t, w0 * (w1 / w0) ** t];
  } else {
    const bend = (w, sign) => -Math.asinh((w1 * w1 - w0 * w0 + sign * RHO ** 4 * dist * dist) / (2 * w * RHO ** 2 * dist));
    const r0 = bend(w0, 1), r1 = bend(w1, -1);
    length = (r1 - r0) / RHO;
    at = (t) => {
      const r = r0 + RHO * length * t;
      return [(w0 * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0))) / (RHO ** 2 * dist), (w0 * Math.cosh(r0)) / Math.cosh(r)];
    };
  }
  if (length < 1e-3) return jump(to);
  const time = Math.min(1000, Math.max(250, length * 240)), start = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / time));
    if (t === 1) return jump(to);
    const [u, w] = at(t * t * (3 - 2 * t)), k = width / w;
    Object.assign(view, { x: x0 + dx * u - w / 2, y: y0 + dy * u - height / k / 2, k });
    applyView();
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}
// Zoom while keeping the point under (px, py) still.
function zoom(factor, px = size().width / 2, py = size().height / 2) {
  const k = Math.min(MAX_ZOOM, Math.max(0.04, view.k * factor));
  jump({ x: view.x + px / view.k - px / k, y: view.y + py / view.k - py / k, k });
}
// Zoom in on a typical piece of the selected part, down to its circuit.
function closeUp() {
  if (state.view === "logic" || state.peek) setView("auto");
  const to = around(CIRCUIT.areaOf(state.id, state.reg), 1.4), least = fitZoom();
  if (to.k < least) {                          // never smaller than the whole map
    const { width, height } = size();
    Object.assign(to, { x: to.x + (width / to.k - width / least) / 2, y: to.y + (height / to.k - height / least) / 2, k: least });
  }
  glide(to);
}

const pointers = new Map();
let moved = 0;
const local = (e) => { const r = size(); return [e.clientX - r.left, e.clientY - r.top]; };
map.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button")) return;
  stop();
  if (!pointers.size) moved = 0;
  pointers.set(e.pointerId, local(e));
});
window.addEventListener("pointermove", (e) => {
  const old = pointers.get(e.pointerId);
  if (!old) return;
  const now = local(e), other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  moved += Math.hypot(now[0] - old[0], now[1] - old[1]);
  pointers.set(e.pointerId, now);
  if (moved < 5) return;
  map.classList.add("dragging");
  const share = other ? 2 : 1;                 // with two fingers, each moves the map half as far
  view.x -= (now[0] - old[0]) / view.k / share;
  view.y -= (now[1] - old[1]) / view.k / share;
  fitted = false;
  if (other) {
    const dist = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
    zoom(dist(now) / dist(old), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
  } else applyView();
});
for (const type of ["pointerup", "pointercancel"]) {
  window.addEventListener(type, (e) => { pointers.delete(e.pointerId); map.classList.remove("dragging"); });
}
map.addEventListener("wheel", (e) => {
  e.preventDefault();
  const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  zoom(Math.exp(-Math.max(-120, Math.min(120, px)) * (e.ctrlKey ? 0.01 : 0.002)), ...local(e));
}, { passive: false });
map.addEventListener("click", (e) => {
  const g = e.target.closest("[data-id]");
  if (g && moved < 5) select(g.dataset.id);
});
map.addEventListener("dblclick", (e) => { if (e.target.closest("[data-id]") && moved < 5) closeUp(); });
map.addEventListener("keydown", (e) => {
  const g = e.target.closest("[data-id]");
  if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(g.dataset.id); }
});
new ResizeObserver(() => {
  if (fitted) return fit();
  const { width, height } = size();            // keep the middle where it was
  if (last) { view.x += (last.width - width) / 2 / view.k; view.y += (last.height - height) / 2 / view.k; }
  applyView();
}).observe(map);

// ------------------------------------------------------------------ selection

function render() {
  const { mode, id } = state, reg = REGS.find((r) => r.id === id);
  const example = reg || REGS.find((r) => r.id === state.reg);
  state.reg = REGS.find((r) => r.n === example.n && r.b === bankFor(example.n, mode.bank)).id;
  document.body.dataset.view = state.view;
  for (const b of document.querySelectorAll("#views button")) b.setAttribute("aria-pressed", b.dataset.view === state.view);
  for (const b of document.querySelectorAll("#modes button")) b.setAttribute("aria-pressed", b.dataset.mode === mode.id);
  for (const b of document.querySelectorAll("#paths button")) b.setAttribute("aria-pressed", b.dataset.path === id);
  for (const r of REGS) {
    for (const g of map.querySelectorAll(`.reg[data-id="${r.id}"]`)) {
      const off = bankFor(r.n, mode.bank) !== r.b;
      g.classList.toggle("off", off);
      g.classList.toggle("copy", !!reg && r.n === reg.n && r !== reg);  // the other registers with this name
      g.setAttribute("tabindex", off ? -1 : 0);  // the tab key skips registers this mode cannot reach
    }
  }
  for (const g of map.querySelectorAll(".spsr")) g.classList.toggle("off", +g.dataset.bank !== mode.bank);
  for (const t of map.querySelectorAll(".mbit")) t.textContent = mode.bits[4 - t.dataset.bit];
  CIRCUIT.render(mode, reg);
  LOGIC.render(mode, reg);
  for (const [name, svg] of Object.entries(layers)) {
    const own = (name === "logic" ? LOGIC_PART : CIRCUIT_PART)[id] || id;
    svg.dataset.focus = name === "logic" && id === "st" ? "" : FOCUS[id] || "";
    for (const g of svg.querySelectorAll("[data-id]")) g.classList.toggle("on", g.dataset.id === own || g.dataset.also.split(" ").includes(own));
  }
  for (const { id: own, e } of columnPins) {
    const reg = REGS.find((r) => r.id === own), bank = BANKS.findIndex((b) => own === `spsr_${b.id}`);
    e.classList.toggle("on", own === id);
    e.classList.toggle("off", reg ? bankFor(reg.n, mode.bank) !== reg.b : bank > 0 && bank !== mode.bank);
  }
  renderProgram(mode, id);
  describe();
  saveHash();
}
// Keep the link up to date: the drawing if it is fixed, the mode, the part, and where the camera is.
function saveHash() {
  const { width, height } = size(), { x, y, k } = view;
  const place = fitted ? "" : `/${Math.round(x + width / k / 2)},${Math.round(y + height / k / 2)},${+k.toPrecision(3)}`;
  history.replaceState(null, "", `#${state.view === "auto" ? "" : state.view + "/"}${state.mode.id}/${state.id}${place}`);
}

// The text about the selected part, and the button that swaps the drawings.
function describe() {
  explain(byId("part"), state.id, state.front);
  byId("swap").firstChild.textContent = state.front === "logic" ? "Show the circuit here" : "Show the logic here";
}
function explain(root, id, front) {
  const [title, note, body, src] = root.querySelectorAll("h2, p"), reg = REGS.find((r) => r.id === id);
  const { info } = front === "logic" ? LOGIC : CIRCUIT;
  const [name, text, source] = reg ? [reg.id + (ALIAS[reg.n] || ""), ...(front === "logic" ? describeRegister : describeCell)(reg)] : info[id];
  const copies = reg ? REGS.filter((r) => r.n === reg.n).length - 1 : 0;
  title.textContent = name;
  body.textContent = /phase [12]/.test(text) ? `${text} ${PHASES}` : text;
  note.textContent = (compare(id) && `In the circuit: ${compare(id)}`) + (reg && front === "logic" ? " Bold: every way in and out." : "")
    + (copies ? ` Purple: the ${copies > 1 ? `${copies} other r${reg.n}s` : `other r${reg.n}`}.` : "");
  src.replaceChildren();
  for (const piece of source.split(/(TRM|GBATEK|ARM1 (?:die|bank|address bus)|ARM6 model|ARM cell slides|Furber slides?)/)) {
    const link = LINKS[piece === "Furber slide" ? "Furber slides" : piece];
    if (!link) { src.append(piece); continue; }
    const a = document.createElement("a");
    [a.textContent, a.href] = link;
    src.append(a);
  }
}

// Leave room for the longest text, so that the map does not move when another part is selected.
// Where the page scrolls (see style.css), the map has a fixed height and this is not needed.
const scrolls = matchMedia("(max-width: 700px), (max-height: 500px)");
let measured;
function reserveText() {
  const now = scrolls.matches ? "scrolls" : innerWidth;
  if (now === measured) return;
  measured = now;
  const tallest = (box, fills) => {
    box.style.minHeight = "";
    if (scrolls.matches) return;
    const copy = box.cloneNode(true);
    copy.removeAttribute("aria-live");
    copy.style.cssText = `position: absolute; visibility: hidden; width: ${box.getBoundingClientRect().width}px`;
    box.after(copy);
    const most = Math.max(...fills.map((fill) => { fill(copy); return copy.getBoundingClientRect().height; }));
    copy.remove();
    box.style.minHeight = `${Math.ceil(most)}px`;
  };
  tallest(byId("mode-text"), MODES.map((m) => (copy) => { copy.textContent = m.text; }));
  tallest(byId("part"), [["logic", LOGIC], ["circuit", CIRCUIT]].flatMap(([front, { info }]) =>
    [...Object.keys(info), ...REGS.map((r) => r.id)].map((id) => (copy) => explain(copy, id, front))));
}
addEventListener("resize", reserveText);

// The registers a program can name, and which physical one each is in this mode.
const slots = [...range(0, 15), "CPSR", "SPSR"].map((what) => {
  const b = document.createElement("button"), name = document.createElement("b"), physical = document.createElement("span");
  b.type = "button";
  b.append(name, physical);
  b.addEventListener("click", () => select(b.dataset.id));
  name.textContent = typeof what === "number" ? `r${what}${{ 13: " SP", 14: " LR", 15: " PC" }[what] || ""}` : what;
  byId("slots").append(b);
  return { what, b, physical };
});
function renderProgram(mode, id) {
  byId("program-title").textContent = `What a program sees in ${mode.name} mode`;
  byId("mode-text").textContent = mode.text;
  // Who else uses the register, if this mode has no copy of its own.
  const sharedBy = (n) => (n === 13 || n === 14 ? "User/Sys" : n >= 8 && n <= 12 ? "not FIQ" : "all modes");
  for (const { what, b, physical } of slots) {
    const bank = typeof what === "number" ? bankFor(what, mode.bank) : what === "SPSR" ? mode.bank : 0;
    b.dataset.id = typeof what === "number" ? REGS.find((r) => r.n === what && r.b === bank).id
      : what === "CPSR" ? "M" : bank ? `spsr_${BANKS[bank].id}` : "nospsr";
    physical.textContent = what === "SPSR" ? (bank ? `SPSR_${BANKS[bank].id}` : "none") : bank ? b.dataset.id : sharedBy(what);
    b.classList.toggle("own", bank > 0);
    b.setAttribute("aria-pressed", b.dataset.id === id);
  }
}

function select(id) {
  state.id = id;
  // Choosing a banked register switches to a mode that can see it.
  const reg = REGS.find((r) => r.id === id);
  const bank = reg ? reg.b : BANKS.findIndex((b) => id === `spsr_${b.id}`);
  if (bank >= 0 && (reg ? bankFor(reg.n, state.mode.bank) : state.mode.bank) !== bank) {
    state.mode = bank ? MODES.find((m) => m.bank === bank) : MODES[1];
  }
  render();
}

// Change drawing. The camera stays where it is.
function setView(name) {
  state.view = name;
  state.peek = null;
  if (name === "logic" && state.id === "st") state.id = "r0";  // the logic view has no storage loops
  crossfade();
}
function crossfade() {
  map.classList.add("swapping");
  setTimeout(() => map.classList.remove("swapping"), 250);
  render();
  applyView();
}
// In auto, this only looks at the other drawing for now. Pressing it again, zooming to where auto
// would show that drawing anyway, or Fit all go back to normal.
function swap() {
  const other = state.front === "logic" ? "circuit" : "logic";
  if (state.view !== "auto") return setView(other);
  state.peek = state.peek ? null : other;
  crossfade();
}
function showAll() {
  state.peek = null;
  fit();
}

function readHash() {
  // #irq/r14_irq, or #logic/irq/r14_irq and #circuit/irq/r14_irq to stay in one drawing.
  const parts = location.hash.slice(1).split("/");
  const name = [...VIEWS, "both"].includes(parts[0]) ? parts.shift() : "auto";
  const [mode, id, place = ""] = parts;
  state.mode = MODES.find((m) => m.id === mode) || state.mode;
  state.view = VIEWS.includes(name) ? name : "auto";
  state.peek = null;
  const [x, y, zoomed] = place.split(",").map(Number);
  if (zoomed > 0 && Number.isFinite(x + y + zoomed)) {
    const { width, height } = size(), k = Math.min(MAX_ZOOM, Math.max(0.04, zoomed));
    jump({ x: x - width / k / 2, y: y - height / k / 2, k });
  }
  select(Object.hasOwn(INFO, id) || REGS.some((r) => r.id === id) ? id : state.id);
  applyView();
}

// --------------------------------------------------------------------- start

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "+" || e.key === "=") zoom(1.3);
  if (e.key === "-") zoom(1 / 1.3);
  if (e.key === "0") showAll();
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] || [0, 0];
  if (dx || dy) { e.preventDefault(); jump({ x: view.x + (dx * 80) / view.k, y: view.y + (dy * 80) / view.k }); }
  if (e.key === "c" || e.key === "C") swap();
});
byId("zoom").addEventListener("click", (e) => {
  const z = e.target.dataset.zoom;
  if (z === "fit") showAll(); else if (z === "cell") closeUp(); else if (z) zoom(z === "in" ? 1.3 : 1 / 1.3);
});
byId("swap").addEventListener("click", swap);
for (const m of MODES) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = m.name; b.dataset.mode = m.id;
  b.addEventListener("click", () => {
    state.mode = m;
    // Follow the selection to whichever copy the new mode uses.
    const reg = REGS.find((r) => r.id === state.id);
    if (reg) state.id = REGS.find((r) => r.n === reg.n && r.b === bankFor(reg.n, m.bank)).id;
    if (state.id.startsWith("spsr_") || state.id === "nospsr") state.id = m.bank ? `spsr_${BANKS[m.bank].id}` : "nospsr";
    render();
  });
  byId("modes").append(b);
}
for (const [id, name] of [["st", "Storage"], ["alu", "ALU bus"], ["a", "A bus"], ["bb", "B bus"], ["pc", "PC path"], ["bank", "Bank select"]]) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = name; b.dataset.path = id; b.className = FOCUS[id];
  // A second click goes back to what was selected before.
  b.addEventListener("click", () => {
    if (state.id === id) return select(state.before);
    if (!FOCUS[state.id]) state.before = state.id;
    select(id);
  });
  byId("paths").append(b);
}
for (const b of document.querySelectorAll("#views button")) b.addEventListener("click", () => setView(b.dataset.view));
reserveText();
fit();
measureNames();
home();
readHash();
window.addEventListener("hashchange", readHash);
