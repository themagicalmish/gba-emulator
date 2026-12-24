// The logic view: the same register bank as a block diagram. Registers are rows, one column
// per bank, in the order of TRM Figure 2-3. Sources are in data.js.
"use strict";

const LOGIC = (() => {
// ------------------------------------------------------------------ geometry

const BOUNDS = { x: 4, y: 14, w: 1862, h: 1232 };  // area shown by "Fit"
const CW = 140, CH = 28;                       // register cell
const colX = (b) => 214 + b * 232;
const rowY = (n) => (n < 8 ? 120 + n * 44 : n < 15 ? 594 + (n - 8) * 44 : 922);
const trunkX = (b) => colX(b) - 30;            // ALU bus, left of each column
const aX = (b) => colX(b) + CW + 18;           // A and B buses, right of each column
const bX = (b) => colX(b) + CW + 34;
const ALU_TOP = 64, ALU_RAIL = 492, BANK_RAIL = 522, TAG_Y = 540;
const A_RAIL = 988, B_RAIL = 1010, RAIL_END = 1570;
const SPSR_Y = 1060, CPSR_Y = 1150, CPSR_X = 446, BIT = 33, CPSR_H = 34;
const M_X = 1846, M_Y = CPSR_Y + CPSR_H + 26;
const SEL = { x: 40, w: 84, y: 100, b: 954 };
const wordY = (n) => rowY(n) - 7;              // select line above each row

// ------------------------------------------------------------------- helpers

const root = el("g", { class: "view logic" });
let overlay;
const label = (g, x, y, text, cls = "small") => el("text", { x, y, class: cls }, g, text);
const poly = (points) => line(...points);
const lines = (g, points, cls = "") => wire(g, poly(points), cls);
const joint = (g, x, y) => fill(g, dot(x, y, 2.6), "");
const head = (g, x, y, dir) => fill(g, arrow(x, y, dir), "");
// A part that belongs to one signal path.
function coloured(id, name, cls) {
  const g = part(id, name);
  g.classList.add(cls);
  return g;
}
// Widen every wire in a group so that it is easy to click.
function hits(g) {
  for (const w of g.querySelectorAll(":scope > .w")) hit(g, w.getAttribute("d"), 12);
}

// ------------------------------------------------------------------- drawing

function drawBuses() {
  const last = BANKS.length - 1;

  const sel = part("sel", "Register select");
  for (const n of range(0, 15)) {
    const cols = REGS.filter((r) => r.n === n).map((r) => r.b);
    const end = colX(Math.max(...cols)) + 12;
    lines(sel, [[SEL.x + SEL.w, wordY(n)], [end, wordY(n)]], "ctl");
    for (const b of cols) lines(sel, [[colX(b) + 12, wordY(n)], [colX(b) + 12, rowY(n)]], "thin");
  }
  hits(sel);

  const alu = coloured("alu", "ALU bus", "wr");
  lines(alu, [[trunkX(0), ALU_TOP], [trunkX(0), 966], [120, 966], [120, 986]]);
  head(alu, 120, 986, "d");
  lines(alu, [[trunkX(0), ALU_RAIL], [trunkX(last), ALU_RAIL]]);
  joint(alu, trunkX(0), ALU_RAIL);
  BANKS.forEach((bank, b) => {
    const bottom = rowY(bank.regs.at(-1)) + CH / 2;
    if (b) lines(alu, [[trunkX(b), ALU_RAIL], [trunkX(b), bottom]]);
    if (b && b < last) joint(alu, trunkX(b), ALU_RAIL);
    for (const n of bank.regs) {
      const y = rowY(n) + CH / 2;
      lines(alu, [[trunkX(b), y], [colX(b), y]]);
      if (!b || n !== bank.regs.at(-1)) joint(alu, trunkX(b), y);
      head(alu, colX(b), y, "r");
    }
  });
  label(alu, trunkX(0) + 10, ALU_TOP + 12, "ALU bus, from the ALU");
  hits(alu);

  for (const [id, name, x, rail, off, cls] of [["a", "A bus", aX, A_RAIL, 9, "ra"], ["bb", "B bus", bX, B_RAIL, 19, "rb"]]) {
    const g = coloured(id, name, cls);
    lines(g, [[x(0), rail], [RAIL_END, rail]]);
    head(g, RAIL_END, rail, "r");
    BANKS.forEach((bank, b) => {
      lines(g, [[x(b), rowY(bank.regs[0]) + off], [x(b), rail]]);
      if (b) joint(g, x(b), rail);
      for (const n of bank.regs) {
        const y = rowY(n) + off;
        lines(g, [[colX(b) + CW, y], [x(b), y]]);
        if (n !== bank.regs[0]) joint(g, x(b), y);
      }
    });
    label(g, RAIL_END + 8, rail + 5, id === "a" ? "A bus, to ALU, multiplier" : "B bus, to shifter, multiplier, store");
    hits(g);
  }

  const bank = coloured("bank", "Bank select", "md");
  const mMid = CPSR_X + BIT * 29.5, mTop = CPSR_Y + CPSR_H + 6;
  lines(bank, [[mMid, mTop + 6], [mMid, M_Y], [M_X, M_Y], [M_X, BANK_RAIL], [colX(0) + CW / 2, BANK_RAIL]], "ctl");
  lines(bank, [[CPSR_X + BIT * 27 + 3, mTop], [CPSR_X + BIT * 27 + 3, mTop + 6], [CPSR_X + BIT * 32 - 3, mTop + 6], [CPSR_X + BIT * 32 - 3, mTop]], "thin");
  BANKS.forEach((_, b) => {
    lines(bank, [[colX(b) + CW / 2, BANK_RAIL], [colX(b) + CW / 2, TAG_Y]], "ctl");
    head(bank, colX(b) + CW / 2, TAG_Y, "d");
  });
  label(bank, M_X - 8, BANK_RAIL - 8, "Bank select, from the mode bits", "small end");
  hits(bank);
}

function drawPcLoop() {
  const x = colX(0), bottom = rowY(15) + CH;
  const pc = coloured("pc", "PC bus", "pc");
  lines(pc, [[x + 28, bottom], [x + 28, 996], [200, 996]]);
  head(pc, 200, 996, "l");
  label(pc, x + 22, 984, "PC bus", "small end");
  hits(pc);

  const inc = coloured("pc", "Incrementer bus", "pc");
  lines(inc, [[200, 1084], [x + 84, 1084], [x + 84, bottom]]);
  head(inc, x + 84, bottom, "u");
  lines(inc, [[222, 1084], [222, 1012], [200, 1012]]);
  joint(inc, 222, 1084);
  head(inc, 200, 1012, "l");
  label(inc, 214, 1106, "Incrementer bus");
  hits(inc);

  const out = el("g");
  lines(out, [[120, 1020], [120, 1068]]); head(out, 120, 1068, "d");
  lines(out, [[40, 1004], [12, 1004]]); head(out, 12, 1004, "l");
  label(out, 12, 1040, "A[31:0]");

  for (const [id, name, y] of [["addr", "Address register", 988], ["incr", "Address incrementer", 1070]]) {
    const g = part(id, name);
    el("rect", { x: 40, y, width: 160, height: 32, rx: 3, class: "box ghost" }, g);
    label(g, 120, y + 21, name, "small mid");
  }
}

function drawSelect() {
  const g = part("sel", "Register select");
  el("rect", { x: SEL.x, y: SEL.y, width: SEL.w, height: SEL.b - SEL.y, rx: 3, class: "box" }, g);
  label(g, SEL.x + 12, 0, "Register select", "").setAttribute("transform", `translate(${SEL.x + 28} 560) rotate(-90) translate(${-SEL.x - 12} 0)`);
  for (const n of range(0, 15)) label(g, SEL.x + SEL.w - 8, wordY(n) + 5, n, "small mono end");
  const input = el("g");
  lines(input, [[SEL.x + 42, 62], [SEL.x + 42, SEL.y]], "ctl");
  head(input, SEL.x + 42, SEL.y, "d");
  label(input, SEL.x - 28, 32, "Register numbers, from");
  label(input, SEL.x - 28, 51, "the instruction decoder");
}

function drawRegisters() {
  BANKS.forEach((bank, b) => {
    const g = el("g", { class: "banktag", "data-tag": b });
    el("rect", { x: colX(b) - 4, y: TAG_Y + 2, width: CW + 8, height: 20, class: "tag" }, g);
    label(g, colX(b) + CW / 2, TAG_Y + 17, bank.name, "mid");
  });
  for (const r of REGS) {
    const x = colX(r.b), y = rowY(r.n);
    const g = part(r.id, r.id + (ALIAS[r.n] || ""));
    g.classList.add("reg");
    el("rect", { x, y, width: CW, height: CH, rx: 3, class: "box" }, g);
    // 32 bits, marked along the bottom edge.
    el("path", { d: range(1, 31).map((i) => `M${x + (i * CW) / 32} ${y + CH - 4}v3`).join(""), class: "tick" }, g);
    label(g, x + CW / 2, y + 19, r.id + (ALIAS[r.n] || ""), "mono mid");
  }
}

const BIT_NAMES = { 31: "N", 30: "Z", 29: "C", 28: "V", 7: "I", 6: "F", 5: "T" };

function drawStatus() {
  const copy = part("copy", "Saving the CPSR");
  BANKS.forEach((_, b) => {
    if (!b) return;
    const x = colX(b) + CW / 2;
    lines(copy, [[x, SPSR_Y + CH], [x, CPSR_Y]]);
    head(copy, x, SPSR_Y + CH, "u");
    head(copy, x, CPSR_Y, "d");
  });
  hits(copy);
  BANKS.forEach((bank, b) => {
    if (!b) return;
    const g = part(`spsr_${bank.id}`, `SPSR_${bank.id}`);
    g.classList.add("spsr");
    g.dataset.bank = b;
    el("rect", { x: colX(b), y: SPSR_Y, width: CW, height: CH, rx: 3, class: "box" }, g);
    label(g, colX(b) + CW / 2, SPSR_Y + 19, `SPSR_${bank.id}`, "mono mid");
  });

  label(root, CPSR_X - 16, CPSR_Y + 23, "CPSR", "mono end");
  const field = (id, hi, lo) => {
    const g = part(id, INFO[id][0]);
    const x = CPSR_X + (31 - hi) * BIT, w = (hi - lo + 1) * BIT;
    el("rect", { x, y: CPSR_Y, width: w, height: CPSR_H, class: "box" }, g);
    for (let bit = hi; bit >= lo; bit--) {
      const bx = CPSR_X + (31 - bit) * BIT;
      if (bit < hi) el("path", { d: `M${bx} ${CPSR_Y}v${CPSR_H}`, class: "tick" }, g);
      if (BIT_NAMES[bit]) label(g, bx + BIT / 2, CPSR_Y + 23, BIT_NAMES[bit], "mono mid");
      if (bit < 5) label(g, bx + BIT / 2, CPSR_Y + 23, "", "mono mid mbit").dataset.bit = bit;
    }
    if (id === "R") label(g, x + w / 2, CPSR_Y + 23, "reserved", "small mid");
  };
  field("N", 31, 31); field("Z", 30, 30); field("C", 29, 29); field("V", 28, 28);
  field("R", 27, 8); field("I", 7, 7); field("F", 6, 6); field("T", 5, 5); field("M", 4, 0);
  for (const bit of [31, 28, 7, 5, 4, 0]) {
    label(root, CPSR_X + (31.5 - bit) * BIT, CPSR_Y - 6, bit, "small mono mid");
  }

  const ext = el("g"), y0 = CPSR_Y + CPSR_H;
  const flags = CPSR_X + 2 * BIT;
  lines(ext, [[flags, y0 + 32], [flags, y0 + 2]]); head(ext, flags, y0 + 2, "u");
  label(ext, flags, y0 + 51, "from the ALU and shifter", "small mid");
  const irq = CPSR_X + 25 * BIT, t = CPSR_X + 26.5 * BIT;
  lines(ext, [[irq, y0], [irq, y0 + 32]], "ctl"); head(ext, irq, y0 + 32, "d");
  label(ext, irq + 4, y0 + 51, "to interrupt logic", "small end");
  lines(ext, [[t, y0], [t, y0 + 32]], "ctl"); head(ext, t, y0 + 32, "d");
  label(ext, t - 4, y0 + 51, "to instruction decoder", "small");
}

// The 16 registers and status registers a program can name, and which physical one each is.
const slots = [];
function drawProgramView() {
  const x0 = colX(1), step = 154;
  el("text", { x: x0, y: 112, class: "title", id: "program-title" }, root);
  for (const i of range(0, 17)) {
    const x = x0 + (i % 8) * step, y = 140 + (i >> 3) * 92;
    const g = part("r0", "");
    g.classList.add("slot");
    el("rect", { x, y, width: 140, height: 62, rx: 3, class: "box" }, g);
    slots.push({ g, name: label(g, x + 70, y + 27, "", "mono mid"), physical: label(g, x + 70, y + 49, "", "small mid") });
  }
  label(root, x0 + 2 * step + 16, 140 + 2 * 92 + 27, "Purple: this mode has its own copy.", "small");
  label(root, x0 + 2 * step + 16, 140 + 2 * 92 + 48, "Everything else is shared with User mode.", "small");
}
function updateProgramView(mode) {
  root.querySelector("#program-title").textContent = `What a program sees in ${mode.name} mode`;
  slots.forEach(({ g, name, physical }, i) => {
    const bank = i < 16 ? bankFor(i, mode.bank) : i === 17 ? mode.bank : 0;
    const id = i < 16 ? REGS.find((r) => r.n === i && r.b === bank).id : i === 17 && bank ? `spsr_${BANKS[bank].id}` : i === 17 ? "copy" : "M";
    g.dataset.id = id;
    name.textContent = i < 16 ? `r${i}${ALIAS[i] || ""}` : i === 16 ? "CPSR" : "SPSR";
    physical.textContent = i < 16 ? (bank ? id : "shared") : i === 16 ? "shared" : bank ? `SPSR_${BANKS[bank].id}` : "none";
    g.setAttribute("aria-label", `${name.textContent}: ${physical.textContent}`);
    g.classList.toggle("own", bank > 0);
    g.classList.toggle("off", i === 17 && !bank);
  });
}

// Light up everything connected to one register.
function drawPath({ n, b }) {
  const y = rowY(n), p = (points, cls) => el("path", { d: poly(points), class: `path ${cls}` }, overlay);
  p(b ? [[trunkX(0), ALU_TOP], [trunkX(0), ALU_RAIL], [trunkX(b), ALU_RAIL], [trunkX(b), y + CH / 2], [colX(b), y + CH / 2]]
      : [[trunkX(0), ALU_TOP], [trunkX(0), y + CH / 2], [colX(0), y + CH / 2]], "wr");
  p([[colX(b) + CW, y + 9], [aX(b), y + 9], [aX(b), A_RAIL], [RAIL_END, A_RAIL]], "ra");
  p([[colX(b) + CW, y + 19], [bX(b), y + 19], [bX(b), B_RAIL], [RAIL_END, B_RAIL]], "rb");
  p([[SEL.x + SEL.w, wordY(n)], [colX(b) + 12, wordY(n)], [colX(b) + 12, y]], "ctl st");
  if (n >= 8 && n <= 14) {
    const mid = CPSR_X + BIT * 29.5;
    p([[mid, CPSR_Y + CPSR_H + 12], [mid, M_Y], [M_X, M_Y], [M_X, BANK_RAIL], [colX(b) + CW / 2, BANK_RAIL], [colX(b) + CW / 2, TAG_Y]], "ctl md");
  }
  if (n === 15) {
    p([[colX(0) + 28, y + CH], [colX(0) + 28, 996], [200, 996]], "pc");
    p([[200, 1084], [colX(0) + 84, 1084], [colX(0) + 84, y + CH]], "pc");
  }
}

layer = root;
drawBuses();
drawPcLoop();
overlay = el("g");
drawSelect();
drawRegisters();
drawStatus();
drawProgramView();
layer = svg;

function render(mode, id, reg) {
  for (const g of root.querySelectorAll(".banktag")) g.classList.toggle("live", +g.dataset.tag === mode.bank);
  updateProgramView(mode);
  overlay.replaceChildren();
  if (reg) drawPath(reg);
}
return { root, bounds: BOUNDS, info: { ...INFO, ...LOGIC_INFO }, render };
})();
