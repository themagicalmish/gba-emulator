// Draws the ARM7TDMI register bank as one zoomable SVG.
//
// Sources: ARM7TDMI Technical Reference Manual, ARM DDI 0210C ("TRM"), and GBATEK.
//   Buses and neighbouring blocks: TRM Figure 1-3
//   Register set and banking:      TRM 2.6, Figure 2-3
//   Bits of r15 that hold the PC:  TRM 2.6.1
//   Status register layout:        TRM 2.7, Figure 2-6, Table 2-2
//   Exceptions:                    TRM 2.8, Tables 2-3 and 2-4
// The select logic and the one-bit view are a logical model: the TRM does not
// publish the circuit inside the register bank.
"use strict";

const TRM = "https://developer.arm.com/documentation/ddi0210/c";
const GBATEK = "https://rust-console.github.io/gbatek-gbaonly/";

// ---------------------------------------------------------------- hardware

const MODES = [
  { id: "usr", name: "User", bits: "10000", bank: 0 },
  { id: "sys", name: "System", bits: "11111", bank: 0 },
  { id: "fiq", name: "FIQ", bits: "10001", bank: 1 },
  { id: "svc", name: "Supervisor", bits: "10011", bank: 2 },
  { id: "abt", name: "Abort", bits: "10111", bank: 3 },
  { id: "irq", name: "IRQ", bits: "10010", bank: 4 },
  { id: "und", name: "Undefined", bits: "11011", bank: 5 },
];
// One column per bank, in the order of TRM Figure 2-3.
const BANKS = [
  { id: "usr", name: "User / System", regs: range(0, 15) },
  { id: "fiq", name: "FIQ", regs: range(8, 14) },
  { id: "svc", name: "Supervisor", regs: [13, 14] },
  { id: "abt", name: "Abort", regs: [13, 14] },
  { id: "irq", name: "IRQ", regs: [13, 14] },
  { id: "und", name: "Undefined", regs: [13, 14] },
];
const REGS = BANKS.flatMap((bank, b) =>
  bank.regs.map((n) => ({ n, b, id: b ? `r${n}_${bank.id}` : `r${n}` })));

function range(a, b) { return Array.from({ length: b - a + 1 }, (_, i) => a + i); }

// Which physical column answers to register n when the CPU is using `bank`.
function bankFor(n, bank) { return BANKS[bank].regs.includes(n) ? bank : 0; }

// ------------------------------------------------------------ explanations

const ALIAS = { 13: " (SP)", 14: " (LR)", 15: " (PC)" };
const LINK_VALUE = {
  fiq: "On entry the CPU writes the address of the instruction it did not get to run, plus 4.",
  irq: "On entry the CPU writes the address of the instruction it did not get to run, plus 4.",
  svc: "When a program runs SWI, the CPU writes the address of the instruction after it here.",
  und: "On entry the CPU writes the address of the instruction after the undefined one.",
  abt: "On entry the CPU writes the address of the aborted instruction, plus 4 for a failed fetch or plus 8 for a failed load or store.",
};

function describeRegister({ n, b }) {
  const bank = BANKS[b];
  const only = `Only connected in ${bank.name} mode.`;
  if (b && n === 13) return [`${only} It gives the handler its own stack pointer, so the interrupted program's r13 is left alone.`, "TRM 2.6.1"];
  if (b && n === 14) return [`${only} ${LINK_VALUE[bank.id]}`, "TRM 2.8.1, Table 2-3"];
  if (b) return [`${only} FIQ has its own r8 to r12 so that a fast handler can start work without saving registers first.`, "TRM 2.6.1, 2.8.4"];
  if (n <= 7) return ["General purpose. The same physical register in every mode. r0 to r7 are the low registers, the ones most THUMB instructions can use.", "TRM 2.6.1, 2.6.3"];
  if (n <= 12) return ["General purpose. Shared by every mode except FIQ, which has its own copy. Most THUMB instructions cannot name it.", "TRM 2.6.1, 2.6.4"];
  if (n === 13) return ["The stack pointer, by convention. Used in User and System modes. Every other mode has its own.", "TRM 2.6.1"];
  if (n === 14) return ["The link register. BL writes the return address here. Used in User and System modes. Every other mode has its own.", "TRM 2.6.1"];
  return ["The program counter: the address being fetched, two instructions ahead of the one executing. It is the only register with two extra connections, the incrementer bus in and the PC bus out. Shared by every mode.", "TRM 1.1.1, 2.6.1, Figure 1-3"];
}

const INFO = {
  alu: ["ALU bus", "Carries results into the bank. Loaded data comes this way too, after passing through the B bus, shifter and ALU. It also feeds the address register, for loads, stores and branches.", "TRM Figure 1-3"],
  a: ["A bus", "Carries the first register an instruction reads to the ALU, or to the multiplier.", "TRM 6.5, Figure 1-3"],
  bb: ["B bus", "Carries the second register an instruction reads to the barrel shifter, multiplier or write data register. Constants inside instructions and loaded data also use this bus, but do not come from the bank.", "TRM 6.5, Figure 1-3"],
  pc: ["PC bus", "Carries r15 to the address register, which drives the address pins.", "TRM Figure 1-3"],
  inc: ["Incrementer bus", "Carries the next address back to r15 and to the address register, so fetching can continue while the ALU does other work.", "TRM Figure 1-3, 6.5"],
  addr: ["Address register", "Holds the address on the CPU's address pins. It is separate from r15 because loads and stores need to put a data address there. Outside the register bank.", "TRM Figure 1-3"],
  incr: ["Address incrementer", "Works out the next address: 4 bytes on in ARM state, 2 in THUMB state. Outside the register bank.", "TRM Figure 1-3"],
  sel: ["Register select", "Turns the register numbers in an instruction into signals that connect the right rows to the buses. Drawn once here, but each row needs separate signals for writing, reading to A and reading to B.", "Logical model, not published in the TRM"],
  bank: ["Bank select", "The mode bits choose which copy of a register answers to its number. This is why r13 can mean six different physical registers.", "TRM 2.6.1. The wiring is a logical model"],
  copy: ["Saving the CPSR", "On an exception the CPU copies the CPSR into the new mode's SPSR. Returning from the exception copies it back. Programs can also use MRS and MSR to move status registers to and from general registers, but the manual does not show that wiring, so it is not drawn.", "TRM 2.8.2, 2.8.3, 6.5"],
  N: ["CPSR bit 31: N", "Negative. A copy of the top bit of the result.", "TRM 2.7.1, GBATEK"],
  Z: ["CPSR bit 30: Z", "Zero. Set when the result was 0.", "TRM 2.7.1, GBATEK"],
  C: ["CPSR bit 29: C", "Carry. For additions, 1 means a carry out. For subtractions and compares, 1 means no borrow. For shifts, the last bit shifted out.", "TRM 2.7.1, GBATEK"],
  V: ["CPSR bit 28: V", "Overflow. Set when a signed result did not fit in 32 bits.", "TRM 2.7.1, GBATEK"],
  R: ["CPSR bits 27 to 8", "Reserved. Unused on this CPU, and programs must leave them unchanged.", "TRM 2.7.3"],
  I: ["CPSR bit 7: I", "1 disables normal interrupts (IRQ). Programs can only change it in a privileged mode, which is any mode except User. Every exception sets it.", "TRM 2.7.2, Table 2-4"],
  F: ["CPSR bit 6: F", "1 disables fast interrupts (FIQ). Programs can only change it in a privileged mode. Reset and FIQ set it.", "TRM 2.7.2, Table 2-4"],
  T: ["CPSR bit 5: T", "0 is ARM state, 1 is THUMB state. Programs change it with BX. Writing it with MSR is unpredictable.", "TRM 2.7.2"],
  M: ["CPSR bits 4 to 0: mode", "Selects the CPU mode, and so which bank of registers is connected. Programs can only change it in a privileged mode. Try the modes at the top.", "TRM 2.7.2, Table 2-2"],
};
for (const bank of BANKS.slice(1)) {
  INFO[`spsr_${bank.id}`] = [`SPSR_${bank.id}`,
    `Holds the CPSR from before the CPU entered ${bank.name} mode, so the flags, state and mode can be put back afterwards. User and System modes have no SPSR.`,
    "TRM 2.6.1, 2.8.2"];
}

// ---------------------------------------------------------------- geometry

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

// --------------------------------------------------------------- svg helpers

const svg = document.getElementById("map");
function el(tag, attrs = {}, parent = svg, text) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  parent.append(e);
  return e;
}
const line = (points) => "M" + points.map((p) => p.join(" ")).join("L");
const wire = (g, points, cls = "") => el("path", { d: line(points), class: `w ${cls}` }, g);
const dot = (g, x, y, cls = "dot") => el("circle", { cx: x, cy: y, r: 2.6, class: cls }, g);
const label = (g, x, y, text, cls = "small") => el("text", { x, y, class: cls }, g, text);
function head(g, x, y, dir) {
  const d = { r: "-7 -3.5L0 0L-7 3.5", l: "7 -3.5L0 0L7 3.5", u: "-3.5 7L0 0L3.5 7", d: "-3.5 -7L0 0L3.5 -7" }[dir];
  el("path", { d: `M${d}Z`, transform: `translate(${x} ${y})`, class: "head" }, g);
}
// A clickable part of the map.
function part(id, name, parent = svg) {
  return el("g", { "data-id": id, tabindex: 0, role: "button", "aria-label": name }, parent);
}
// Widen every wire in a group so that it is easy to click.
function hits(g) {
  for (const w of g.querySelectorAll(":scope > .w")) {
    el("path", { d: w.getAttribute("d"), class: "hit" }, g);
  }
}

// ------------------------------------------------------------------ drawing

function drawBuses() {
  const last = BANKS.length - 1;

  const sel = part("sel", "Register select");
  for (const n of range(0, 15)) {
    const cols = REGS.filter((r) => r.n === n).map((r) => r.b);
    const end = colX(Math.max(...cols)) + 12;
    wire(sel, [[SEL.x + SEL.w, wordY(n)], [end, wordY(n)]], "ctl");
    for (const b of cols) wire(sel, [[colX(b) + 12, wordY(n)], [colX(b) + 12, rowY(n)]], "thin");
  }
  hits(sel);

  const alu = part("alu", "ALU bus");
  wire(alu, [[trunkX(0), ALU_TOP], [trunkX(0), 966], [120, 966], [120, 986]]);
  head(alu, 120, 986, "d");
  wire(alu, [[trunkX(0), ALU_RAIL], [trunkX(last), ALU_RAIL]]);
  dot(alu, trunkX(0), ALU_RAIL);
  BANKS.forEach((bank, b) => {
    const bottom = rowY(bank.regs.at(-1)) + CH / 2;
    if (b) wire(alu, [[trunkX(b), ALU_RAIL], [trunkX(b), bottom]]);
    if (b && b < last) dot(alu, trunkX(b), ALU_RAIL);
    for (const n of bank.regs) {
      const y = rowY(n) + CH / 2;
      wire(alu, [[trunkX(b), y], [colX(b), y]]);
      if (!b || n !== bank.regs.at(-1)) dot(alu, trunkX(b), y);
      head(alu, colX(b), y, "r");
    }
  });
  label(alu, trunkX(0) + 10, ALU_TOP + 12, "ALU bus, from the ALU");
  hits(alu);

  for (const [id, name, x, rail, off] of [["a", "A bus", aX, A_RAIL, 9], ["bb", "B bus", bX, B_RAIL, 19]]) {
    const g = part(id, name);
    wire(g, [[x(0), rail], [RAIL_END, rail]]);
    head(g, RAIL_END, rail, "r");
    BANKS.forEach((bank, b) => {
      wire(g, [[x(b), rowY(bank.regs[0]) + off], [x(b), rail]]);
      if (b) dot(g, x(b), rail);
      for (const n of bank.regs) {
        const y = rowY(n) + off;
        wire(g, [[colX(b) + CW, y], [x(b), y]]);
        if (n !== bank.regs[0]) dot(g, x(b), y);
      }
    });
    label(g, RAIL_END + 8, rail + 5, id === "a" ? "A bus, to ALU, multiplier" : "B bus, to shifter, multiplier, store");
    hits(g);
  }

  const bank = part("bank", "Bank select");
  const mMid = CPSR_X + BIT * 29.5, mTop = CPSR_Y + CPSR_H + 6;
  wire(bank, [[mMid, mTop + 6], [mMid, M_Y], [M_X, M_Y], [M_X, BANK_RAIL], [colX(0) + CW / 2, BANK_RAIL]], "ctl");
  wire(bank, [[CPSR_X + BIT * 27 + 3, mTop], [CPSR_X + BIT * 27 + 3, mTop + 6], [CPSR_X + BIT * 32 - 3, mTop + 6], [CPSR_X + BIT * 32 - 3, mTop]], "thin");
  BANKS.forEach((_, b) => {
    wire(bank, [[colX(b) + CW / 2, BANK_RAIL], [colX(b) + CW / 2, TAG_Y]], "ctl");
    head(bank, colX(b) + CW / 2, TAG_Y, "d");
  });
  label(bank, M_X - 8, BANK_RAIL - 8, "Bank select, from the mode bits", "small end");
  hits(bank);
}

function drawPcLoop() {
  const x = colX(0), bottom = rowY(15) + CH;
  const pc = part("pc", "PC bus");
  wire(pc, [[x + 28, bottom], [x + 28, 996], [200, 996]]);
  head(pc, 200, 996, "l");
  label(pc, x + 22, 984, "PC bus", "small end");
  hits(pc);

  const inc = part("inc", "Incrementer bus");
  wire(inc, [[200, 1084], [x + 84, 1084], [x + 84, bottom]]);
  head(inc, x + 84, bottom, "u");
  wire(inc, [[222, 1084], [222, 1012], [200, 1012]]);
  dot(inc, 222, 1084);
  head(inc, 200, 1012, "l");
  label(inc, 214, 1106, "Incrementer bus");
  hits(inc);

  const out = el("g");
  wire(out, [[120, 1020], [120, 1068]]); head(out, 120, 1068, "d");
  wire(out, [[40, 1004], [12, 1004]]); head(out, 12, 1004, "l");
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
  wire(input, [[SEL.x + 42, 62], [SEL.x + 42, SEL.y]], "ctl");
  head(input, SEL.x + 42, SEL.y, "d");
  label(input, SEL.x - 28, 32, "Register numbers, from");
  label(input, SEL.x - 28, 51, "the instruction decoder");
}

function drawRegisters() {
  BANKS.forEach((bank, b) => {
    const g = el("g", { class: "banktag", "data-bank": b });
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
    wire(copy, [[x, SPSR_Y + CH], [x, CPSR_Y]]);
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

  label(svg, CPSR_X - 16, CPSR_Y + 23, "CPSR", "mono end");
  const field = (id, hi, lo) => {
    const g = part(id, INFO[id][0]);
    const x = CPSR_X + (31 - hi) * BIT, w = (hi - lo + 1) * BIT;
    el("rect", { x, y: CPSR_Y, width: w, height: CPSR_H, class: "box" }, g);
    for (let bit = hi; bit >= lo; bit--) {
      const bx = CPSR_X + (31 - bit) * BIT;
      if (bit < hi) el("path", { d: `M${bx} ${CPSR_Y}v${CPSR_H}`, class: "tick" }, g);
      if (BIT_NAMES[bit]) label(g, bx + BIT / 2, CPSR_Y + 23, BIT_NAMES[bit], "mono mid");
      if (bit < 5) label(g, bx + BIT / 2, CPSR_Y + 23, "", "mono mid mbit");
    }
    if (id === "R") label(g, x + w / 2, CPSR_Y + 23, "reserved", "small mid");
  };
  field("N", 31, 31); field("Z", 30, 30); field("C", 29, 29); field("V", 28, 28);
  field("R", 27, 8); field("I", 7, 7); field("F", 6, 6); field("T", 5, 5); field("M", 4, 0);
  for (const bit of [31, 28, 7, 5, 4, 0]) {
    label(svg, CPSR_X + (31.5 - bit) * BIT, CPSR_Y - 6, bit, "small mono mid");
  }

  const ext = el("g"), y0 = CPSR_Y + CPSR_H;
  const flags = CPSR_X + 2 * BIT;
  wire(ext, [[flags, y0 + 32], [flags, y0 + 2]]); head(ext, flags, y0 + 2, "u");
  label(ext, flags, y0 + 51, "from the ALU and shifter", "small mid");
  const irq = CPSR_X + 25 * BIT, t = CPSR_X + 26.5 * BIT;
  wire(ext, [[irq, y0], [irq, y0 + 32]], "ctl"); head(ext, irq, y0 + 32, "d");
  label(ext, irq + 4, y0 + 51, "to interrupt logic", "small end");
  wire(ext, [[t, y0], [t, y0 + 32]], "ctl"); head(ext, t, y0 + 32, "d");
  label(ext, t - 4, y0 + 51, "to instruction decoder", "small");
}

// All 32 bits of the selected register or SPSR.
let wordView;
function drawWord(id) {
  wordView?.remove();
  const g = (wordView = el("g", { class: "word" }));
  const x0 = 520, y = 62, spsr = id.startsWith("spsr_");
  const cell = (hi, lo, text, cls = "box") => {
    const x = x0 + (31 - hi) * BIT, w = (hi - lo + 1) * BIT;
    el("rect", { x, y, width: w, height: CPSR_H, class: cls }, g);
    label(g, x + w / 2, y + 22, text, "small mono mid");
  };
  label(g, x0, 32, `All 32 bits of ${spsr ? INFO[id][0] : id}`, "title");
  if (spsr) {
    for (const bit in BIT_NAMES) cell(+bit, +bit, BIT_NAMES[bit]);
    cell(27, 8, "reserved");
    cell(4, 0, "saved mode");
    for (const bit of [31, 28, 7, 5, 4, 0]) label(g, x0 + (31.5 - bit) * BIT, y - 6, bit, "small mono mid");
    label(g, x0, y + 54, "The same layout as the CPSR, because it is a saved copy of it.");
    return;
  }
  for (const bit of range(0, 31)) cell(bit, bit, bit, id === "r15" && bit < 2 ? "ghost" : "box");
  label(g, x0, y + 54, id === "r15"
    ? "The PC is bits 31 to 2 in ARM state, and 31 to 1 in THUMB state. The manual says to ignore the bits below."
    : "One 32-bit value. No bit has a special meaning to the register itself.");
}

// One bit of the selected register, enlarged.
let bitView;
function drawBit(reg) {
  bitView?.remove();
  const g = (bitView = el("g", { class: "bit", transform: "translate(0 48)" }));
  const { n, b } = reg, x0 = 520, y = 260;
  label(g, x0, 112, `One bit of ${reg.id}`, "title");
  label(g, x0, 136, "Repeated 32 times. A logical model: ARM does not publish the real circuit.");

  const when = BANKS[b].regs.length === 2 || b ? `in ${BANKS[b].name}`
    : n < 8 || n === 15 ? "any mode" : n < 13 ? "not in FIQ" : "in User/System";

  // Write side
  wire(g, [[x0 + 20, 200], [x0 + 20, 330]]);
  label(g, x0 + 20, 190, "ALU bus", "small mid");
  dot(g, x0 + 20, y);
  wire(g, [[x0 + 20, y], [x0 + 160, y]]);
  wire(g, [[x0 + 190, y], [x0 + 290, y]]); head(g, x0 + 290, y, "r");
  el("path", { d: `M${x0 + 160} ${y - 13}L${x0 + 190} ${y}L${x0 + 160} ${y + 13}Z`, class: "box" }, g);
  // Storage
  el("rect", { x: x0 + 290, y: y - 28, width: 110, height: 56, rx: 3, class: "box" }, g);
  label(g, x0 + 345, y - 2, "Stores", "mid"); label(g, x0 + 345, y + 15, "0 or 1", "mid");
  // Read side
  const node = x0 + 440, ay = y - 24, by = y + 24, ax = x0 + 540, bx = x0 + 780, busA = x0 + 930, busB = x0 + 990;
  wire(g, [[x0 + 400, y], [node, y]]); dot(g, node, y);
  for (const [dx, dy, bus] of [[ax, ay, busA], [bx, by, busB]]) {
    wire(g, [[node, y], [node, dy], [dx - 15, dy]]);
    wire(g, [[dx + 15, dy], [bus, dy]]); dot(g, bus, dy);
    el("path", { d: `M${dx - 15} ${dy - 13}L${dx + 15} ${dy}L${dx - 15} ${dy + 13}Z`, class: "box" }, g);
    wire(g, [[bus, 200], [bus, 330]]);
  }
  label(g, busA - 4, 190, "A bus", "small mid"); label(g, busB + 4, 190, "B bus", "small mid");
  // Each switch closes when the register number matches AND the bank is selected.
  for (const [gx, top, name, num] of [
    [x0 + 175, y + 6.5, "write", `write r${n}`], [ax, ay + 6.5, "read A", `A reads r${n}`], [bx, by + 6.5, "read B", `B reads r${n}`]]) {
    const gy = 356;
    wire(g, [[gx, gy], [gx, top]], "ctl");
    el("path", { d: `M${gx - 18} ${gy + 32}V${gy + 16}A18 16 0 0 1 ${gx + 18} ${gy + 16}V${gy + 32}Z`, class: "box" }, g);
    label(g, gx, gy + 27, "and", "small mid");
    for (const s of [-1, 1]) wire(g, [[gx + s * 9, gy + 32], [gx + s * 9, gy + 46]], "ctl");
    label(g, gx - 5, gy + 63, num, "small end"); label(g, gx + 5, gy + 63, when);
  }
  if (n === 15 && !b) {
    wire(g, [[x0 + 60, 214], [x0 + 200, 214]]);
    wire(g, [[x0 + 230, 214], [x0 + 320, 214], [x0 + 320, y - 28]]); head(g, x0 + 320, y - 28, "d");
    el("path", { d: `M${x0 + 200} 201L${x0 + 230} 214L${x0 + 200} 227Z`, class: "box" }, g);
    label(g, x0 + 60, 205, "Incrementer bus");
    wire(g, [[x0 + 372, y - 28], [x0 + 372, 176], [x0 + 470, 176]]); head(g, x0 + 470, 176, "r");
    label(g, x0 + 478, 180, "PC bus");
  }
}

// ------------------------------------------------------------------- state

const state = { mode: MODES[1], id: "r0" };
let overlay;

// Light up everything connected to one register.
function drawPath({ n, b }) {
  const y = rowY(n), p = (points, cls = "") => el("path", { d: line(points), class: `path ${cls}` }, overlay);
  p(b ? [[trunkX(0), ALU_TOP], [trunkX(0), ALU_RAIL], [trunkX(b), ALU_RAIL], [trunkX(b), y + CH / 2], [colX(b), y + CH / 2]]
      : [[trunkX(0), ALU_TOP], [trunkX(0), y + CH / 2], [colX(0), y + CH / 2]]);
  p([[colX(b) + CW, y + 9], [aX(b), y + 9], [aX(b), A_RAIL], [RAIL_END, A_RAIL]]);
  p([[colX(b) + CW, y + 19], [bX(b), y + 19], [bX(b), B_RAIL], [RAIL_END, B_RAIL]]);
  p([[SEL.x + SEL.w, wordY(n)], [colX(b) + 12, wordY(n)], [colX(b) + 12, y]], "ctl");
  if (n >= 8 && n <= 14) {
    const mid = CPSR_X + BIT * 29.5;
    p([[mid, CPSR_Y + CPSR_H + 12], [mid, M_Y], [M_X, M_Y], [M_X, BANK_RAIL], [colX(b) + CW / 2, BANK_RAIL], [colX(b) + CW / 2, TAG_Y]], "ctl");
  }
  if (n === 15) {
    p([[colX(0) + 28, y + CH], [colX(0) + 28, 996], [200, 996]]);
    p([[200, 1084], [colX(0) + 84, 1084], [colX(0) + 84, y + CH]]);
  }
}

function render() {
  const { mode, id } = state;
  for (const b of document.querySelectorAll("#modes button")) b.setAttribute("aria-pressed", b.dataset.mode === mode.id);
  for (const r of REGS) {
    svg.querySelector(`.reg[data-id="${r.id}"]`).classList.toggle("off", bankFor(r.n, mode.bank) !== r.b);
  }
  for (const g of svg.querySelectorAll(".spsr")) g.classList.toggle("off", +g.dataset.bank !== mode.bank);
  for (const g of svg.querySelectorAll(".banktag")) g.classList.toggle("live", +g.dataset.bank === mode.bank);
  svg.querySelectorAll(".mbit").forEach((t, i) => (t.textContent = mode.bits[i]));

  for (const g of svg.querySelectorAll("[data-id]")) g.classList.toggle("on", g.dataset.id === id);
  overlay.replaceChildren();
  const reg = REGS.find((r) => r.id === id);
  if (reg) { drawPath(reg); drawBit(reg); }
  if (id.startsWith("spsr_")) bitView?.remove();  // SPSRs are not wired to these buses
  if (reg || id.startsWith("spsr_")) drawWord(id);
  const [name, text, source] = reg ? [reg.id + (ALIAS[reg.n] || ""), ...describeRegister(reg)] : INFO[id];
  document.getElementById("name").textContent = name;
  document.getElementById("text").textContent = text;
  const src = document.getElementById("source");
  src.replaceChildren();
  for (const piece of source.split(/(TRM|GBATEK)/)) {
    if (piece !== "TRM" && piece !== "GBATEK") { src.append(piece); continue; }
    const a = document.createElement("a");
    a.href = piece === "TRM" ? TRM : GBATEK;
    a.textContent = piece === "TRM" ? "ARM7TDMI manual" : "GBATEK";
    src.append(a);
  }
  history.replaceState(null, "", `#${mode.id}/${id}`);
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

function readHash() {
  const [mode, id] = location.hash.slice(1).split("/");
  state.mode = MODES.find((m) => m.id === mode) || state.mode;
  select(INFO[id] || REGS.some((r) => r.id === id) ? id : state.id);
}

// ------------------------------------------------------------- pan and zoom

const view = { x: 0, y: 0, k: 1 };             // top-left corner, and pixels per unit
const size = () => svg.getBoundingClientRect();
function applyView() {
  const { width, height } = size();
  svg.setAttribute("viewBox", `${view.x} ${view.y} ${width / view.k} ${height / view.k}`);
}
let fitted = true;
function fit() {
  const { width, height } = size();
  view.k = Math.min(width / BOUNDS.w, height / BOUNDS.h);
  view.x = BOUNDS.x + BOUNDS.w / 2 - width / view.k / 2;
  view.y = BOUNDS.y + BOUNDS.h / 2 - height / view.k / 2;
  fitted = true;
  applyView();
}
// Zoom while keeping the point under (px, py) still.
function zoom(factor, px = size().width / 2, py = size().height / 2) {
  const k = Math.min(6, Math.max(0.15, view.k * factor));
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
  if (z === "fit") fit(); else if (z) zoom(z === "in" ? 1.3 : 1 / 1.3);
});

// ------------------------------------------------------------------- start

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
drawBuses();
drawPcLoop();
overlay = el("g");
drawSelect();
drawRegisters();
drawStatus();
drawBit(REGS[0]);
drawWord("r0");
new ResizeObserver(() => (fitted ? fit() : applyView())).observe(svg);
fit();
readHash();
window.addEventListener("hashchange", readHash);
