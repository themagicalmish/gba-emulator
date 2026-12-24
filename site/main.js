// Selection, modes, views, panning and zooming.
"use strict";

// --------------------------------------------------------------------- state

const VIEWS = { circuit: CIRCUIT, logic: LOGIC };
const state = { view: "circuit", mode: MODES[1], id: "r0" };
// Parts that stand for a whole signal path fade everything else.
const FOCUS = { st: "st", alu: "wr", a: "ra", bb: "rb", pc: "pc", bank: "md" };

function render() {
  const { mode, id } = state, current = VIEWS[state.view], reg = REGS.find((r) => r.id === id);
  for (const [name, v] of Object.entries(VIEWS)) v.root.classList.toggle("hidden", name !== state.view);
  document.body.dataset.view = state.view;
  for (const b of document.querySelectorAll("#views button")) b.setAttribute("aria-pressed", b.dataset.view === state.view);
  for (const b of document.querySelectorAll("#modes button")) b.setAttribute("aria-pressed", b.dataset.mode === mode.id);
  for (const b of document.querySelectorAll("#paths button")) b.setAttribute("aria-pressed", b.dataset.path === id);
  for (const r of REGS) {
    for (const g of svg.querySelectorAll(`.reg[data-id="${r.id}"]`)) g.classList.toggle("off", bankFor(r.n, mode.bank) !== r.b);
  }
  for (const g of svg.querySelectorAll(".spsr")) g.classList.toggle("off", +g.dataset.bank !== mode.bank);
  for (const t of svg.querySelectorAll(".mbit")) t.textContent = mode.bits[4 - t.dataset.bit];
  current.render(mode, id, reg);
  svg.dataset.focus = FOCUS[id] || "";

  for (const g of svg.querySelectorAll("[data-id]")) g.classList.toggle("on", g.dataset.id === id);
  const [name, text, source] = reg ? [reg.id + (ALIAS[reg.n] || ""), ...describeRegister(reg)] : current.info[id];
  document.getElementById("name").textContent = name;
  document.getElementById("text").textContent = text;
  const src = document.getElementById("source");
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

function setView(name) {
  if (state.view === name) return;
  state.view = name;
  // The logic view has no storage loops or precharge to point at.
  if (name === "logic" && (state.id === "st" || state.id === "pre")) state.id = "r0";
  render();
  fit();
}

function readHash() {
  // #irq/r14_irq is the circuit view, #logic/irq/r14_irq the logic view.
  const parts = location.hash.slice(1).split("/");
  setView(Object.hasOwn(VIEWS, parts[0]) ? parts.shift() : "circuit");
  const [mode, id] = parts;
  state.mode = MODES.find((m) => m.id === mode) || state.mode;
  select(Object.hasOwn(INFO, id) || REGS.some((r) => r.id === id) ? id : state.id);
}

// -------------------------------------------------------------- pan and zoom

const MAX_ZOOM = 9;
const view = { x: 0, y: 0, k: 1 };             // top-left corner, and pixels per unit
const size = () => svg.getBoundingClientRect();
function applyView() {
  const { width, height } = size();
  svg.setAttribute("viewBox", `${view.x} ${view.y} ${width / view.k} ${height / view.k}`);
  // Keep lines visible when zoomed out, and open the inverters up when zoomed in.
  svg.style.setProperty("--thin", Math.max(Math.min(1, 2.4 / view.k), 0.42 / view.k));
  svg.classList.toggle("near", view.k > 0.8);
  svg.classList.toggle("close", view.k > 2.6);
}
let fitted = true;
function fit() {
  const BOUNDS = VIEWS[state.view].bounds;
  const { width, height } = size();
  view.k = Math.min(width / BOUNDS.w, height / BOUNDS.h);
  view.x = BOUNDS.x + BOUNDS.w / 2 - width / view.k / 2;
  view.y = BOUNDS.y + BOUNDS.h / 2 - height / view.k / 2;
  fitted = true;
  applyView();
}
// Show one bit cell of the selected register, or of r0.
function showCell() {
  const { width, height } = size();
  const c = CIRCUIT.cellArea(REGS.find((r) => r.id === state.id) || REGS[0]);
  view.k = Math.min(MAX_ZOOM, width / (c.w * 1.5), height / (c.h * 1.5));
  view.x = c.x + c.w / 2 - width / view.k / 2;
  view.y = c.y + c.h / 2 - height / view.k / 2;
  fitted = false;
  applyView();
}
// Zoom while keeping the point under (px, py) still.
function zoom(factor, px = size().width / 2, py = size().height / 2) {
  const k = Math.min(MAX_ZOOM, Math.max(0.04, view.k * factor));
  view.x += px / view.k - px / k;
  view.y += py / view.k - py / k;
  view.k = k;
  fitted = false;
  applyView();
}

const pointers = new Map();
let moved = 0;
const local = (e) => { const r = size(); return [e.clientX - r.left, e.clientY - r.top]; };
svg.addEventListener("pointerdown", (e) => {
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
  svg.classList.add("dragging");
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
  window.addEventListener(type, (e) => { pointers.delete(e.pointerId); svg.classList.remove("dragging"); });
}
svg.addEventListener("wheel", (e) => {
  e.preventDefault();
  const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  zoom(Math.exp(-Math.max(-120, Math.min(120, px)) * (e.ctrlKey ? 0.01 : 0.002)), ...local(e));
}, { passive: false });
svg.addEventListener("click", (e) => {
  const g = e.target.closest("[data-id]");
  if (g && moved < 5) select(g.dataset.id);
});
svg.addEventListener("keydown", (e) => {
  const g = e.target.closest("[data-id]");
  if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(g.dataset.id); }
});
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "+" || e.key === "=") zoom(1.3);
  if (e.key === "-") zoom(1 / 1.3);
  if (e.key === "0") fit();
});
document.getElementById("zoom").addEventListener("click", (e) => {
  const z = e.target.dataset.zoom;
  if (z === "fit") fit(); else if (z === "cell") showCell(); else if (z) zoom(z === "in" ? 1.3 : 1 / 1.3);
});

// --------------------------------------------------------------------- start

for (const m of MODES) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = m.name; b.dataset.mode = m.id;
  b.addEventListener("click", () => {
    state.mode = m;
    // Follow the selection to whichever copy the new mode uses.
    const reg = REGS.find((r) => r.id === state.id);
    if (reg) state.id = REGS.find((r) => r.n === reg.n && r.b === bankFor(reg.n, m.bank)).id;
    if (state.id.startsWith("spsr_")) state.id = m.bank ? `spsr_${BANKS[m.bank].id}` : "M";
    render();
  });
  document.getElementById("modes").append(b);
}
for (const [id, name] of [["st", "Storage"], ["alu", "Write"], ["a", "Read A"], ["bb", "Read B"], ["pc", "PC path"], ["bank", "Mode"]]) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = name; b.dataset.path = id; b.className = FOCUS[id];
  // A second click goes back to the plain view.
  b.addEventListener("click", () => select(state.id === id ? "r0" : id));
  document.getElementById("paths").append(b);
}
for (const b of document.querySelectorAll("#views button")) b.addEventListener("click", () => setView(b.dataset.view));
new ResizeObserver(() => (fitted ? fit() : applyView())).observe(svg);
fit();
readHash();
window.addEventListener("hashchange", readHash);
