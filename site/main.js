// Selection, modes, views, panning and zooming.
"use strict";

// --------------------------------------------------------------------- state

const DRAWINGS = { logic: LOGIC, circuit: CIRCUIT };
const VIEWS = { circuit: ["circuit"], logic: ["logic"], both: ["logic", "circuit"] };  // the panes each one shows
// `reg` is the last register chosen, used as the example when showing a bus. `whole` is whether
// the circuit pane shows whole parts or close-ups.
const state = { view: "circuit", mode: MODES[1], id: "r0", reg: "r0", from: "circuit", whole: false };
// Parts that stand for a whole signal path fade everything else.
const FOCUS = { st: "st", alu: "wr", a: "ra", bb: "rb", pc: "pc", bank: "md" };
// The nearest logic part to the ones only the circuit view has.
const LOGIC_PART = { hold: "addr", load: "addr", pre: "a" };

const map = document.getElementById("map");
const byId = (id) => document.getElementById(id);
const shown = (name) => VIEWS[state.view].includes(name);

// ------------------------------------------------------------- pan and zoom

const MAX_ZOOM = 9;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// One drawing with its own position and zoom.
class Pane {
  constructor(name) {
    this.name = name;
    this.box = byId(`${name}-pane`);
    this.svg = byId(name);
    this.bounds = DRAWINGS[name].bounds;
    this.view = { x: 0, y: 0, k: 1 };          // top-left corner, and pixels per unit
    this.fitted = true;
    this.pointers = new Map();
    this.moved = 0;
    this.listen();
    new ResizeObserver(() => this.resized()).observe(this.svg);
  }
  size() { return this.svg.getBoundingClientRect(); }
  apply() {
    const { x, y, k } = this.view, { width, height } = this.size();
    if (!width) return;
    this.last = { width, height };
    this.svg.setAttribute("viewBox", `${x} ${y} ${width / k} ${height / k}`);
    // Keep lines visible when zoomed out, and open the inverters up when zoomed in.
    this.svg.style.setProperty("--thin", Math.max(Math.min(1, 2.4 / k), 0.42 / k));
    this.svg.classList.toggle("near", k > 0.8);
    this.svg.classList.toggle("close", k > 2.6);
  }
  resized() {
    const { width, height } = this.size();
    if (!width) return;
    if (this.fitted) return this.fit();
    if (this.last) {                           // keep the middle where it was
      this.view.x += (this.last.width - width) / 2 / this.view.k;
      this.view.y += (this.last.height - height) / 2 / this.view.k;
    }
    this.apply();
  }
  // The view that shows an area, with some space around it.
  around(area, space = 1, k = 0) {
    const { width, height } = this.size();
    k ||= Math.min(MAX_ZOOM, width / (area.w * space), height / (area.h * space));
    return { x: area.x + area.w / 2 - width / k / 2, y: area.y + area.h / 2 - height / k / 2, k };
  }
  stop() { cancelAnimationFrame(this.frame); }
  fit() {
    this.stop();
    this.view = this.around(this.bounds);
    this.fitted = true;
    this.apply();
  }
  jump(to) {
    this.stop();
    this.view = { ...to };
    this.fitted = false;
    this.apply();
  }
  // Fly to another view. Long trips pull back on the way, so you can see where you are going.
  // The path is from van Wijk and Nuij, "Smooth and efficient zooming and panning" (2003).
  glide(to) {
    const { width, height } = this.size();
    if (calm.matches || !width) return this.jump(to);
    this.stop();
    this.fitted = false;
    const middle = ({ x, y, k }) => [x + width / k / 2, y + height / k / 2, width / k];
    const [x0, y0, w0] = middle(this.view), [x1, y1, w1] = middle(to);
    const RHO = 1.4, dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
    let length, at;
    if (dist < 1e-3 * Math.min(w0, w1)) {
      length = Math.abs(Math.log(w1 / w0)) / RHO;
      at = (t) => [t, w0 * (w1 / w0) ** t];
    } else {
      const bend = (w, sign) => {
        const b = (w1 * w1 - w0 * w0 + sign * RHO ** 4 * dist * dist) / (2 * w * RHO ** 2 * dist);
        return -Math.asinh(b);
      };
      const r0 = bend(w0, 1), r1 = bend(w1, -1);
      length = (r1 - r0) / RHO;
      at = (t) => {
        const r = r0 + RHO * length * t;
        return [(w0 * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0))) / (RHO ** 2 * dist), (w0 * Math.cosh(r0)) / Math.cosh(r)];
      };
    }
    if (length < 1e-3) return this.jump(to);
    const time = Math.min(900, Math.max(250, length * 220)), start = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / time));
      if (t === 1) return this.jump(to);
      const [u, w] = at(t * t * (3 - 2 * t)), k = width / w;
      this.view = { x: x0 + dx * u - w / 2, y: y0 + dy * u - height / k / 2, k };
      this.apply();
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  // Zoom while keeping the point under (px, py) still.
  zoom(factor, px = this.size().width / 2, py = this.size().height / 2) {
    this.stop();
    const { view } = this, k = Math.min(MAX_ZOOM, Math.max(0.04, view.k * factor));
    view.x += px / view.k - px / k;
    view.y += py / view.k - py / k;
    view.k = k;
    this.fitted = false;
    this.apply();
  }
  local(e) { const r = this.size(); return [e.clientX - r.left, e.clientY - r.top]; }
  listen() {
    const { svg, pointers } = this;
    this.box.addEventListener("pointerenter", () => { active = this; });
    this.box.addEventListener("focusin", () => { active = this; });
    svg.addEventListener("pointerdown", (e) => {
      this.stop();
      if (!pointers.size) this.moved = 0;
      pointers.set(e.pointerId, this.local(e));
    });
    window.addEventListener("pointermove", (e) => this.drag(e));
    for (const type of ["pointerup", "pointercancel"]) {
      window.addEventListener(type, (e) => { pointers.delete(e.pointerId); svg.classList.remove("dragging"); });
    }
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.zoom(Math.exp(-Math.max(-120, Math.min(120, px)) * (e.ctrlKey ? 0.01 : 0.002)), ...this.local(e));
    }, { passive: false });
    svg.addEventListener("click", (e) => {
      const g = e.target.closest("[data-id]");
      if (g && this.moved < 5) select(g.dataset.id, this.name);
    });
    svg.addEventListener("keydown", (e) => {
      const g = e.target.closest("[data-id]");
      if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(g.dataset.id, this.name); }
    });
    this.box.querySelector(".zoom").addEventListener("click", (e) => {
      const z = e.target.dataset.zoom;
      if (z === "fit") this.fit();
      else if (z === "in" || z === "out") this.zoom(z === "in" ? 1.3 : 1 / 1.3);
      else if (z) { state.whole = z === "whole"; render(); showInCircuit(); }
    });
  }
  drag(e) {
    const { pointers, view } = this, old = pointers.get(e.pointerId);
    if (!old) return;
    const now = this.local(e), other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
    this.moved += Math.hypot(now[0] - old[0], now[1] - old[1]);
    pointers.set(e.pointerId, now);
    if (this.moved < 5) return;
    this.svg.classList.add("dragging");
    const share = other ? 2 : 1;               // with two fingers, each moves the map half as far
    view.x -= (now[0] - old[0]) / view.k / share;
    view.y -= (now[1] - old[1]) / view.k / share;
    this.fitted = false;
    if (other) {
      const dist = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
      this.zoom(dist(now) / dist(old), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
    } else this.apply();
  }
}
let active;                                    // the pane the zoom keys act on
const panes = { logic: new Pane("logic"), circuit: new Pane("circuit") };
active = panes.circuit;

// ------------------------------------------------------- linking the drawings

// Show the selected part in the circuit pane.
let circuitShows = "";                         // what it was last sent to
function showInCircuit(move = "glide") {
  const pane = panes.circuit, area = CIRCUIT.areaOf(state.id, state.reg, state.whole);
  circuitShows = state.id;
  pane[move](pane.around(area, state.whole ? 1.08 : 1.3));
}
// Bring the selected part into the logic pane, moving no further than needed.
const READABLE = 0.5;                          // zoom at which the logic view's text can be read
function showInLogic(entering = false) {
  const pane = panes.logic, { width, height } = pane.size(), B = pane.bounds;
  const id = LOGIC_PART[state.id] || state.id;
  const g = pane.svg.querySelector(`.reg[data-id="${id}"]`) || pane.svg.querySelector(`[data-id="${id}"]`);
  const b = g ? g.getBBox() : { x: B.x, y: B.y, width: 0, height: 0 };
  if (entering) {
    const k = Math.max(READABLE, Math.min(width / B.w, height / B.h));
    const to = pane.around({ x: b.x, y: b.y, w: b.width, h: b.height }, 1, k);
    const keep = (at, view, from, all) => (view >= all ? from + (all - view) / 2 : Math.min(from + all - view, Math.max(from, at)));
    pane.jump({ x: keep(to.x, width / k, B.x, B.w), y: keep(to.y, height / k, B.y, B.h), k });
    return;
  }
  const { x, y, k } = pane.view, gap = 24 / k, w = width / k, h = height / k;
  const into = (at, view, from, length) => {
    if (length + 2 * gap > view) return from < at + view && from + length > at ? at : from - gap;
    return Math.min(from - gap, Math.max(from + length + gap - view, at));
  };
  const to = { x: into(x, w, b.x, b.width), y: into(y, h, b.y, b.height), k };
  if (g && Math.hypot(to.x - x, to.y - y) * k > 1) pane.glide(to);
}
// After the selection changes, line up whichever pane it did not come from.
function follow() {
  if (state.view !== "both") return;
  if (state.from !== "circuit") showInCircuit();
  if (state.from !== "logic") showInLogic();
}

// ------------------------------------------------------------------ selection

function render() {
  const { mode, id } = state, reg = REGS.find((r) => r.id === id);
  if (reg) state.reg = id;
  else state.reg = (({ n }) => REGS.find((r) => r.n === n && r.b === bankFor(n, mode.bank)).id)(REGS.find((r) => r.id === state.reg));
  document.body.dataset.view = state.view;
  for (const name in panes) panes[name].box.classList.toggle("hidden", !shown(name));
  for (const b of document.querySelectorAll("#views button")) b.setAttribute("aria-pressed", b.dataset.view === state.view);
  for (const b of document.querySelectorAll("#modes button")) b.setAttribute("aria-pressed", b.dataset.mode === mode.id);
  for (const b of document.querySelectorAll("#paths button")) b.setAttribute("aria-pressed", b.dataset.path === id);
  for (const b of document.querySelectorAll('[data-zoom="cell"], [data-zoom="whole"]')) {
    b.setAttribute("aria-pressed", state.view === "both" && (b.dataset.zoom === "whole") === state.whole);
  }
  for (const r of REGS) {
    for (const g of map.querySelectorAll(`.reg[data-id="${r.id}"]`)) g.classList.toggle("off", bankFor(r.n, mode.bank) !== r.b);
  }
  for (const g of map.querySelectorAll(".spsr")) g.classList.toggle("off", +g.dataset.bank !== mode.bank);
  for (const t of map.querySelectorAll(".mbit")) t.textContent = mode.bits[4 - t.dataset.bit];
  for (const name of VIEWS[state.view]) DRAWINGS[name].render(mode, id, reg);
  map.dataset.focus = FOCUS[id] || "";

  for (const [name, pane] of Object.entries(panes)) {
    const own = name === "logic" ? LOGIC_PART[id] || id : id;
    for (const g of pane.svg.querySelectorAll("[data-id]")) g.classList.toggle("on", g.dataset.id === own);
  }
  byId("note").textContent = state.view === "both" ? compare(id) : "";
  const { info } = state.view === "logic" || (state.view === "both" && state.from !== "circuit") ? LOGIC : CIRCUIT;
  const [name, text, source] = reg ? [reg.id + (ALIAS[reg.n] || ""), ...describeRegister(reg)] : info[id];
  byId("name").textContent = name;
  byId("text").textContent = text;
  const src = byId("source");
  src.replaceChildren();
  for (const piece of source.split(/(TRM|GBATEK|ARM1 (?:die|bank|address bus)|ARM6 model|ARM cell slides|Furber slides?)/)) {
    const link = LINKS[piece === "Furber slide" ? "Furber slides" : piece];
    if (!link) { src.append(piece); continue; }
    const a = document.createElement("a");
    [a.textContent, a.href] = link;
    src.append(a);
  }
  history.replaceState(null, "", `#${state.view === "circuit" ? "" : state.view + "/"}${mode.id}/${id}`);
}

// `from` is the pane it was chosen in, or empty if it was chosen elsewhere.
function select(id, from = "") {
  state.id = id;
  state.from = from;
  // Choosing a banked register switches to a mode that can see it.
  const reg = REGS.find((r) => r.id === id);
  const bank = reg ? reg.b : BANKS.findIndex((b) => id === `spsr_${b.id}`);
  if (bank >= 0 && (reg ? bankFor(reg.n, state.mode.bank) : state.mode.bank) !== bank) {
    state.mode = bank ? MODES.find((m) => m.bank === bank) : MODES[1];
  }
  render();
  follow();
}

// Change view without losing your place.
function setView(name, move = "glide") {
  const before = state.view;
  if (before === name) return;
  state.view = name;
  state.from = "";
  if (name === "logic") state.id = state.id === "st" ? "r0" : LOGIC_PART[state.id] || state.id;
  render();
  active = panes[VIEWS[name][0]];
  if (name === "both") {
    showInLogic(true);
    if (circuitShows !== state.id || before === "logic") showInCircuit(move);
  } else if (name === "logic") panes.logic.fit();
  else if (before === "logic" && circuitShows !== state.id) showInCircuit(move);
}

function readHash() {
  // #irq/r14_irq is the circuit view, #logic/irq/r14_irq the logic view, #both/irq/r14_irq both.
  const parts = location.hash.slice(1).split("/");
  const name = Object.hasOwn(VIEWS, parts[0]) ? parts.shift() : "circuit";
  const [mode, id] = parts;
  state.mode = MODES.find((m) => m.id === mode) || state.mode;
  select(Object.hasOwn(INFO, id) || REGS.some((r) => r.id === id) ? id : state.id);
  setView(name, "jump");
}

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "+" || e.key === "=") active.zoom(1.3);
  if (e.key === "-") active.zoom(1 / 1.3);
  if (e.key === "0") active.fit();
});

// ------------------------------------------------------------------- divider

const divider = byId("divider");
let split = 55;                                // width of the logic pane, in percent
function setSplit(percent) {
  split = Math.min(80, Math.max(20, percent));
  map.style.setProperty("--split", `${split}%`);
  divider.setAttribute("aria-valuenow", Math.round(split));
}
divider.addEventListener("pointerdown", (e) => { e.preventDefault(); divider.setPointerCapture(e.pointerId); });
divider.addEventListener("pointermove", (e) => {
  if (!divider.hasPointerCapture(e.pointerId)) return;
  const r = map.getBoundingClientRect();
  setSplit(((e.clientX - r.left) / r.width) * 100);
});
divider.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") setSplit(split + (e.key === "ArrowLeft" ? -5 : 5));
});
setSplit(split);

// --------------------------------------------------------------------- start

for (const m of MODES) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = m.name; b.dataset.mode = m.id;
  b.addEventListener("click", () => {
    const old = state.id;
    state.mode = m;
    // Follow the selection to whichever copy the new mode uses.
    const reg = REGS.find((r) => r.id === state.id);
    if (reg) state.id = REGS.find((r) => r.n === reg.n && r.b === bankFor(reg.n, m.bank)).id;
    if (state.id.startsWith("spsr_")) state.id = m.bank ? `spsr_${BANKS[m.bank].id}` : "M";
    if (state.id !== old) state.from = "";
    render();
    if (state.id !== old) follow();
  });
  byId("modes").append(b);
}
for (const [id, name] of [["st", "Storage"], ["alu", "Write"], ["a", "Read A"], ["bb", "Read B"], ["pc", "PC path"], ["bank", "Mode"]]) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = name; b.dataset.path = id; b.className = FOCUS[id];
  // A second click goes back to the plain view.
  b.addEventListener("click", () => select(state.id === id ? "r0" : id));
  byId("paths").append(b);
}
for (const b of document.querySelectorAll("#views button")) b.addEventListener("click", () => setView(b.dataset.view));
panes.circuit.fit();
readHash();
window.addEventListener("hashchange", readHash);
