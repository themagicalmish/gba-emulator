// Draws the ARM7TDMI register bank as one zoomable SVG, down to the transistors.
//
// Sources
//   "TRM":  ARM7TDMI Technical Reference Manual, ARM DDI 0210C. Which buses reach the
//           bank (Figure 1-3), banking (2.6), status registers (2.7), exceptions (2.8).
//   "Furber slides": Milenkovic's lecture slides on ARM organisation. Register cell
//           circuit (slide 34, ARM2) and register bank floorplan (slide 35).
//   "ARM1 die": Ken Shirriff's reverse engineering of the ARM1, which has the same cell.
//   GBATEK.
// ARM has not published the ARM7TDMI's own cell, so the cells here are the ARM1/ARM2 one.
// The decoders are a logical model, and the order of the columns is a guess.
"use strict";

const LINKS = {
  "TRM": ["ARM7TDMI manual", "https://developer.arm.com/documentation/ddi0210/c"],
  "GBATEK": ["GBATEK", "https://rust-console.github.io/gbatek-gbaonly/"],
  "ARM1 die": ["ARM1 die analysis", "https://www.righto.com/2015/12/reverse-engineering-arm1-ancestor-of.html"],
  "Furber slides": ["ARM organisation slides", "http://www.ece.uah.edu/~milenka/cpe626-02S/lectures/cpe626-ARMorganization.pdf"],
};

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

const CELL_SOURCE = "Furber slides 34 and 35, ARM1 die. ARM has not published the ARM7TDMI's own cell";
const INFO = {
  st: ["Storage", "Two inverters in a loop hold one bit: each one's output keeps the other in place. The upper one is weak, so a write can overpower it. Zoom in to see the transistors inside. There are 992 of these loops, 32 for each of the 31 registers.", CELL_SOURCE],
  alu: ["Write: the ALU bus", "One wire per bit, running past every register. A write line switches on one column's 32 write transistors, and those cells take the value on the bus. The bus also feeds the address register, for loads, stores and branches.", `TRM Figure 1-3, ${CELL_SOURCE}`],
  a: ["Read: the A bus", "Carries the first register an instruction reads to the ALU or multiplier. The wires are charged high first, then each cell in the chosen column either pulls its wire low or leaves it. Cells are read from the inverted side of the loop, so the wire carries the opposite of the stored bit.", `TRM Figure 1-3, ${CELL_SOURCE}`],
  bb: ["Read: the B bus", "Carries the second register an instruction reads to the barrel shifter, multiplier or write data register. It has its own transistor in every cell, which is why two registers can be read at once.", `TRM Figure 1-3, ${CELL_SOURCE}`],
  pc: ["PC path", "r15 has two more transistors per bit than the others. One puts the PC on the PC bus, to the address register. The other takes the next address from the incrementer bus. So the PC can move on while the ALU bus is busy with something else.", "TRM Figure 1-3, Furber slide 35. How the two extra transistors attach to the cell is inferred"],
  addr: ["Address register", "Holds the address on the CPU's address pins. It is separate from r15 because loads and stores need to put a data address there. Outside the register bank.", "TRM Figure 1-3"],
  incr: ["Address incrementer", "Works out the next address: 4 bytes on in ARM state, 2 in THUMB state. Its internal logic is not drawn. Outside the register bank.", "TRM Figure 1-3"],
  sel: ["Decoders", "Each column has three AND gates: write, read A and read B. A gate's inputs connect to the four bits of a register number, or to their opposites, so it only switches on for its own number. Banked registers also need the right mode.", "Furber slide 35 for the position. The gates are a logical model"],
  bank: ["Mode", "The five mode bits in the CPSR are decoded into one line per bank, and the banked columns need theirs to be on. This is why r13 can mean six different columns. Change the mode at the top to see which columns can be reached.", "TRM 2.6.1, 2.7.2. The wiring is a logical model"],
  pre: ["Precharge", "Charges every A and B bus wire high before a read, so a cell only ever has to pull a wire low.", "Furber slides"],
  copy: ["Saving the CPSR", "On an exception the CPU copies the CPSR into the new mode's SPSR. Returning from the exception copies it back. The lines show what is copied, not the real wiring, which ARM has not published. MRS and MSR are not drawn for the same reason.", "TRM 2.8.2, 2.8.3"],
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

const CW = 112, RH = 64, GAP = 20;             // one cell, and the space between register numbers
// Columns run from r15 on the left to r0 on the right, as on the ARM1.
let nextX = 0;
const COLS = [];
for (let n = 15; n >= 0; n--) {
  for (const r of REGS.filter((r) => r.n === n)) {
    COLS.push(Object.assign(r, { x: nextX }));
    nextX += CW;
  }
  if (n > 7) nextX += GAP;
}
const END = nextX;                             // right edge of the cells
const MODE_Y = 160, MODE_STEP = 14;
const BANDS = [                                // the three decoders, top to bottom
  { cls: "ra", y: 290, gx: 78, name: "Read A decoder" },
  { cls: "rb", y: 445, gx: 98, name: "Read B decoder" },
  { cls: "wr", y: 600, gx: 14, name: "Write decoder" },
];
const TOP = 780, BOTTOM = TOP + 32 * RH;
const rowY = (bit) => TOP + (31 - bit) * RH;
const ALU = 8, ABUS = 16, BBUS = 24, INC = 34, NODE = 53;  // heights inside a cell
const ADDR_X = -420, INCR_X = -240, OUT_X = END + 200;
const PSR_X = END + 580, PSR_W = 96;
const psrX = (b) => PSR_X + b * PSR_W + (b ? 30 : 0);
const BOUNDS = { x: -500, y: 0, w: psrX(5) + PSR_W + 40 + 500, h: BOTTOM + 100 };
const BITS = range(0, 31);
const BIT_NAMES = { 31: "N", 30: "Z", 29: "C", 28: "V", 7: "I", 6: "F", 5: "T" };
const FIELD = (bit) => BIT_NAMES[bit] || (bit < 5 ? "M" : "R");
// The lines out of the mode decoder. A banked column listens to one of them.
const BANK_LINES = [
  ["User / System", (b) => b === 0], ["not FIQ", (b) => b !== 1],
  ...BANKS.slice(1).map((bank, i) => [bank.name, (b) => b === i + 1]),
];
const bankLine = ({ n, b }) => (b ? b + 1 : n === 13 || n === 14 ? 0 : n >= 8 && n <= 12 ? 1 : -1);

// --------------------------------------------------------------- svg helpers

const svg = document.getElementById("map");
function el(tag, attrs = {}, parent = svg, text) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  parent.append(e);
  return e;
}
const label = (g, x, y, text, cls = "") => el("text", { x, y, class: cls }, g, text);
const line = (...p) => "M" + p.map((q) => q.join(" ")).join("L");
const dot = (x, y, r = 1.6) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const arrow = (x, y, dir, s = 7) => ({ r: `M${x - s} ${y - s / 2}L${x} ${y}L${x - s} ${y + s / 2}Z`, l: `M${x + s} ${y - s / 2}L${x} ${y}L${x + s} ${y + s / 2}Z`,
  u: `M${x - s / 2} ${y + s}L${x} ${y}L${x + s / 2} ${y + s}Z` })[dir];
const wire = (g, d, cls) => el("path", { d, class: `w ${cls}` }, g);
const fill = (g, d, cls) => el("path", { d, class: `f ${cls}` }, g);
// A clickable part of the map. Its data-id is the entry it opens.
const part = (id, name, parent = svg) => el("g", { "data-id": id, tabindex: 0, role: "button", "aria-label": name }, parent);
const hit = (g, d, width = 7) => el("path", { d, class: "hit", "stroke-width": width }, g);

// ------------------------------------------------------------------ drawing

// A pass transistor: `ctl` is the x of its enable line, `c` the x of its channel.
function transistor(ctl, c, y0, y1, y) {
  return line([ctl, y], [c - 7, y]) + line([c - 7, y - 5], [c - 7, y + 5])
    + line([c, y0], [c, y - 5], [c - 4, y - 5], [c - 4, y + 5], [c, y + 5], [c, y1]);
}
// An inverter as its two transistors: one to power, one to ground. `s` is 1 facing right, -1 facing left.
function inverterPair(x, y, s) {
  const g = x + 5 * s, c = x + 9 * s, out = x + 18 * s;
  return line([x, y], [g - 2 * s, y]) + line([g - 2 * s, y - 4.5], [g - 2 * s, y + 4.5])
    + line([g - 2 * s, y + 4.5], [g, y + 4.5]) + line([g, y - 6.5], [g, y - 2.5]) + line([g, y + 2.5], [g, y + 6.5])
    + dot(g - 1 * s, y - 4.5, 0.9)
    + line([c, y - 8], [c, y - 6.5], [c - 2 * s, y - 6.5], [c - 2 * s, y - 2.5], [c, y - 2.5], [c, y + 2.5], [c - 2 * s, y + 2.5], [c - 2 * s, y + 6.5], [c, y + 6.5], [c, y + 7.4])
    + line([c - 3, y - 8], [c + 3, y - 8]) + line([c - 3, y + 7.4], [c + 3, y + 7.4]) + line([c - 1.6, y + 8.4], [c + 1.6, y + 8.4])
    + line([c, y], [out, y]);
}

// Every register: 32 cells, its three enable lines, and its three decoder gates.
function drawColumn(r) {
  const { x, n } = r, pc = n === 15;
  const g = part(r.id, r.id + (ALIAS[n] || ""));
  g.classList.add("reg");
  const left = pc ? x - 58 : x;
  el("rect", { x: left, y: MODE_Y - 12, width: x + CW - left, height: BOTTOM - MODE_Y + 12, class: "bg" }, g);
  el("path", { d: BITS.slice(1).map((i) => line([left, TOP + i * RH], [x + CW, TOP + i * RH])).join(""), class: "w grid" }, g);

  // Cells, in blocks of eight rows so that the browser can skip the ones off screen.
  for (let first = 0; first < 32; first += 8) {
    const d = { loop: "", tri: "", pair: "", wr: "", ra: "", rb: "", pc: "", dst: "", dwr: "", dra: "", drb: "", dpc: "" };
    for (let bit = first; bit < first + 8; bit++) {
      const y = rowY(bit), q = y + NODE, up = y + 34;
      d.loop += line([x + 28, q], [x + 42, q]) + line([x + 60, q], [x + 105, q])
        + line([x + 36, q], [x + 36, up], [x + 42, up]) + line([x + 66, q], [x + 66, up], [x + 60, up]);
      d.tri += `M${x + 42} ${q - 7}L${x + 56} ${q}L${x + 42} ${q + 7}Z` + dot(x + 58, q)
        + `M${x + 60} ${up - 5}L${x + 49} ${up}L${x + 60} ${up + 5}Z` + dot(x + 47, up) + line([x + 45, up], [x + 42, up]);
      d.pair += inverterPair(x + 42, q, 1) + inverterPair(x + 60, up, -1);
      d.wr += transistor(x + 14, x + 28, y + ALU, q, y + 32);
      d.ra += transistor(x + 78, x + 91, y + ABUS, q, y + 38);
      d.rb += transistor(x + 98, x + 109, y + BBUS, q, y + 38);
      d.rb += line([x + 105, q], [x + 109, q]);
      d.dst += dot(x + 36, q) + dot(x + 66, q) + dot(x + 91, q);
      d.dwr += dot(x + 28, y + ALU) + dot(x + 14, y + 32);
      d.dra += dot(x + 91, y + ABUS) + dot(x + 78, y + 38);
      d.drb += dot(x + 109, y + BBUS) + dot(x + 98, y + 38);
      if (pc) {
        d.pc += transistor(x - 46, x - 34, y + INC, q, y + 44) + line([x - 34, q], [x + 28, q])
          + transistor(x - 18, x - 5, y + BBUS, y + 62.6, y + 40) + line([x - 5, y + 62.6], [x + 66, y + 62.6], [x + 66, q]);
        d.dpc += dot(x - 34, y + INC) + dot(x - 5, y + BBUS) + dot(x - 46, y + 44) + dot(x - 18, y + 40) + dot(x + 28, q);
      }
    }
    wire(g, d.loop, "st");
    wire(g, d.tri, "st sym");
    wire(g, d.pair, "st pair");
    for (const c of ["wr", "ra", "rb"]) wire(g, d[c], c);
    fill(g, d.dst, "st");
    for (const c of ["wr", "ra", "rb"]) fill(g, d["d" + c], c);
    if (pc) { wire(g, d.pc, "pc"); fill(g, d.dpc, "pc"); }
  }
  if (pc) wire(g, line([x - 46, TOP - 14], [x - 46, BOTTOM - 20]) + line([x - 18, TOP - 14], [x - 18, BOTTOM - 24]), "pc en");

  // Decoders: an AND gate per enable line.
  const bank = bankLine(r);
  for (const { cls, y, gx } of BANDS) {
    const c = x + gx, gate = y + 112;
    let d = "", dots = "";
    for (let i = 0; i < 4; i++) {
      const on = (n >> (3 - i)) & 1, ly = y + i * 24 + (on ? 0 : 12);
      const ix = c + (cls === "wr" ? -10 : -5) + i * 5;
      d += line([ix, ly], [ix, gate]);
      dots += dot(ix, ly);
    }
    if (bank >= 0) {
      const ix = c + (cls === "wr" ? 10 : -10);
      wire(g, line([x + 46, gate - 7], [ix, gate - 7], [ix, gate]), "md");
      fill(g, dot(x + 46, gate - 7), "md");
    }
    d += `M${c - 13} ${gate}H${c + 13}V${gate + 12}A13 13 0 0 1 ${c - 13} ${gate + 12}Z`;
    wire(g, d, cls);
    fill(g, dots, cls);
    wire(g, line([c, gate + 25], [c, rowY(0) + (cls === "wr" ? 32 : 38)]), `${cls} en`);
  }
  if (bank >= 0) {
    const y = MODE_Y + bank * MODE_STEP;
    wire(g, line([x + 46, y], [x + 46, BANDS[2].y + 105]), "md en");
    fill(g, dot(x + 46, y, 3), "md");
  }
  for (const y of [106, BOTTOM + 38]) {
    label(g, x + CW / 2, y, `r${n}`, "name mid");
    label(g, x + CW / 2, y + 34, n === 15 ? "PC" : r.b ? BANKS[r.b].id : n === 13 || n === 14 ? "usr" : "", "bankname mid");
  }
}

function drawGroups() {
  const span = (a, b, text) => {
    const x0 = COLS.find((r) => r.n === a).x, x1 = COLS.findLast((r) => r.n === b).x + CW;
    wire(svg, line([x0 + 6, 66], [x0 + 6, 58], [x1 - 6, 58], [x1 - 6, 66]), "plain");
    label(svg, (x0 + x1) / 2, 44, text, "group mid");
  };
  span(15, 15, "PC");
  span(14, 14, "Link registers");
  span(13, 13, "Stack pointers");
  span(12, 8, "High registers, with a second set for FIQ");
  span(7, 0, "Low registers");
}

function drawDecoderLines() {
  const mode = part("bank", "Mode");
  BANK_LINES.forEach(([name], i) => {
    const y = MODE_Y + i * MODE_STEP;
    // Stop at the last column that listens.
    const x0 = Math.min(...COLS.filter((r) => bankLine(r) === i).map((r) => r.x)) + 46;
    const d = line([x0, y], [PSR_X + 60, y]);
    wire(mode, d, "md bus").dataset.line = i;
    hit(mode, d, 13);
    label(mode, PSR_X + 48, y - 2, name, "tiny end");
  });
  label(mode, END + 30, MODE_Y - 14, "Mode lines", "big");
  // Mode bits, from the bottom of the CPSR up to the mode decoder.
  const boxY = MODE_Y - 24, boxH = 7 * MODE_STEP + 34;
  for (let bit = 0; bit < 5; bit++) {
    const x = PSR_X - 16 - bit * 8, y = rowY(bit) + RH / 2, up = boxY + boxH + 24 + bit * 8;
    const d = line([PSR_X, y], [x, y], [x, up], [PSR_X + 90 + bit * 24, up], [PSR_X + 90 + bit * 24, boxY + boxH]);
    wire(mode, d, "md");
    fill(mode, arrow(PSR_X + 90 + bit * 24, boxY + boxH, "u"), "md");
    hit(mode, d);
  }
  el("rect", { x: PSR_X + 60, y: boxY, width: 330, height: boxH, class: "box md" }, mode);
  label(mode, PSR_X + 225, boxY + boxH / 2 + 11, "Mode decoder", "big mid");

  const sel = part("sel", "Decoders");
  for (const { cls, y, name } of BANDS) {
    let d = "";
    for (let i = 0; i < 8; i++) {
      d += line([-90, y + i * 12], [END - 4, y + i * 12]);
      label(sel, -98, y + i * 12 + 3, `${i % 2 ? "not " : ""}bit ${3 - (i >> 1)}`, "tiny end");
    }
    wire(sel, d, `${cls} bus`);
    hit(sel, d, 12);
    label(sel, -160, y + 40, name, "big end");
    label(sel, -160, y + 70, "4-bit register number", "side end");
  }
}

function drawBuses() {
  const pcx = COLS[0].x;
  const rows = (f) => [31, 23, 15, 7].map((hi) => range(hi - 7, hi).map((bit) => f(rowY(bit), bit)).join(""));
  const bus = (g, f, cls) => rows(f).forEach((d) => { wire(g, d, `${cls} bus`); hit(g, d); });

  const alu = part("alu", "ALU bus");
  bus(alu, (y) => line([OUT_X, y + ALU], [ADDR_X + 90, y + ALU]), "wr");
  fill(alu, BITS.map((b) => arrow(ADDR_X + 90, rowY(b) + ALU, "l") + arrow(END + 110, rowY(b) + ALU, "l")).join(""), "wr");
  const a = part("a", "A bus"), b = part("bb", "B bus");
  bus(a, (y) => line([pcx + 91, y + ABUS], [OUT_X, y + ABUS]), "ra");
  fill(a, BITS.map((i) => arrow(OUT_X, rowY(i) + ABUS, "r")).join(""), "ra");
  bus(b, (y) => line([pcx + 109, y + BBUS], [OUT_X, y + BBUS]), "rb");
  fill(b, BITS.map((i) => arrow(OUT_X, rowY(i) + BBUS, "r")).join(""), "rb");
  for (const bit of BITS) {
    const y = rowY(bit);
    label(alu, OUT_X + 6, y + ALU + 2, `ALU bus ${bit}`, "tiny");
    label(a, OUT_X + 6, y + ABUS + 3, `A bus ${bit}`, "tiny");
    label(b, OUT_X + 6, y + BBUS + 4, `B bus ${bit}`, "tiny");
    label(svg, OUT_X + 90, y + 42, bit, "num mid");
  }
  label(alu, END + 40, TOP - 122, "ALU bus, from the ALU", "big wr");
  label(a, END + 40, TOP - 78, "A bus, to ALU", "big ra");
  label(b, END + 40, TOP - 34, "B bus, to shifter", "big rb");

  const pre = part("pre", "Precharge");
  el("rect", { x: END + 32, y: TOP + 4, width: 52, height: 32 * RH - 8, class: "bg" }, pre);
  wire(pre, BITS.map((i) => {
    const y = rowY(i);
    return line([END + 46, y + ABUS], [END + 46, y + 36]) + line([END + 66, y + BBUS], [END + 66, y + 36]) + `M${END + 38} ${y + 36}h38v18h-38Z`;
  }).join(""), "plain");
  fill(pre, BITS.map((i) => dot(END + 46, rowY(i) + ABUS) + dot(END + 66, rowY(i) + BBUS)).join(""), "plain");
  for (const i of BITS) label(pre, END + 57, rowY(i) + 48, "charge", "tiny mid");
  label(pre, END + 57, BOTTOM + 38, "Precharge", "side mid");
}

function drawPcPath() {
  const pcx = COLS[0].x, g = part("pc", "PC path");
  const pc = BITS.map((i) => line([pcx - 5, rowY(i) + BBUS], [ADDR_X + 90, rowY(i) + BBUS])).join("");
  const inc = BITS.map((i) => line([INCR_X + 80, rowY(i) + NODE - 6], [-120, rowY(i) + NODE - 6], [-120, rowY(i) + INC], [pcx - 34, rowY(i) + INC])
    + line([-120, rowY(i) + INC], [ADDR_X + 90, rowY(i) + INC])).join("");
  wire(g, pc + inc, "pc bus");
  hit(g, pc + inc);
  fill(g, BITS.map((i) => arrow(ADDR_X + 90, rowY(i) + BBUS, "l") + arrow(ADDR_X + 90, rowY(i) + INC, "l") + dot(-120, rowY(i) + INC)).join(""), "pc");
  for (const i of BITS) {
    label(g, -140, rowY(i) + BBUS - 2, `PC bus ${i}`, "tiny end");
    label(g, -112, rowY(i) + INC + 9, `inc bus ${i}`, "tiny");
  }

  const out = BITS.map((i) => line([ADDR_X, rowY(i) + 32], [ADDR_X - 60, rowY(i) + 32])).join("");
  const next = BITS.map((i) => line([ADDR_X + 90, rowY(i) + NODE - 6], [INCR_X, rowY(i) + NODE - 6])).join("");
  wire(svg, out + next, "plain");
  fill(svg, BITS.map((i) => arrow(ADDR_X - 60, rowY(i) + 32, "l") + arrow(INCR_X, rowY(i) + NODE - 6, "r")).join(""), "plain");

  const addr = part("addr", "Address register"), incr = part("incr", "Address incrementer");
  el("path", { d: BITS.map((i) => `M${ADDR_X} ${rowY(i) + 3}h90v${RH - 6}h-90Z`).join(""), class: "box" }, addr);
  el("path", { d: BITS.map((i) => `M${INCR_X} ${rowY(i) + 39}h80v18h-80Z`).join(""), class: "box" }, incr);
  for (const i of BITS) {
    label(addr, ADDR_X + 45, rowY(i) + 42, i, "num mid");
    label(incr, INCR_X + 40, rowY(i) + 52, "next", "tiny mid");
  }
  label(addr, ADDR_X + 45, BOTTOM + 38, "Address", "side mid");
  label(addr, ADDR_X + 45, BOTTOM + 68, "register", "side mid");
  label(incr, INCR_X + 40, BOTTOM + 38, "Incrementer", "side mid");
}

function drawStatus() {
  const copy = part("copy", "Saving the CPSR");
  const used = BITS.filter((b) => FIELD(b) !== "R");
  const d = used.map((i) => line([PSR_X + PSR_W, rowY(i) + 32], [psrX(1), rowY(i) + 32])).join("");
  wire(copy, d, "plain");
  fill(copy, used.map((i) => arrow(PSR_X + PSR_W, rowY(i) + 32, "l") + arrow(psrX(1), rowY(i) + 32, "r")).join(""), "plain");
  hit(copy, d, 30);

  BANKS.forEach((bank, b) => {
    const x = psrX(b), name = b ? `SPSR_${bank.id}` : "CPSR";
    const parent = b ? part(`spsr_${bank.id}`, name) : el("g");
    if (b) { parent.classList.add("spsr"); parent.dataset.bank = b; }
    for (const id of ["N", "Z", "C", "V", "R", "I", "F", "T", "M"]) {
      const bits = BITS.filter((i) => FIELD(i) === id), hi = Math.max(...bits);
      const g = b ? parent : part(id, INFO[id][0], parent);
      el("rect", { x: x + 3, y: rowY(hi) + 3, width: PSR_W - 6, height: bits.length * RH - 6, class: id === "R" ? "box ghost" : id === "M" ? "box md" : "box" }, g);
      if (id === "R") {
        label(g, 0, 0, "reserved", "side mid").setAttribute("transform", `translate(${x + PSR_W / 2 + 9} ${rowY(hi) + bits.length * RH / 2}) rotate(-90)`);
      } else for (const i of bits) label(g, x + PSR_W / 2, rowY(i) + 44, id === "M" && b ? "M" : id === "M" ? "" : id, id === "M" && !b ? "name mid mbit md" : "name mid");
    }
    label(parent, x + PSR_W / 2, TOP - 44, b ? "SPSR" : "CPSR", "side mid");
    if (b) label(parent, x + PSR_W / 2, TOP - 16, bank.id, "side mid");
  });

  // What the CPSR bits connect to.
  const io = (bit, text, into) => {
    const y = rowY(bit) + 32;
    wire(svg, line([PSR_X - 80, y], [PSR_X, y]), "plain");
    fill(svg, into ? arrow(PSR_X, y, "r") : arrow(PSR_X - 80, y, "l"), "plain");
    label(svg, PSR_X - 90, y + 8, text, "side end");
  };
  io(31, "from ALU", true); io(30, "from ALU", true); io(29, "ALU, shifter", true); io(28, "from ALU", true);
  io(7, "to IRQ logic"); io(6, "to FIQ logic"); io(5, "to decoder");
}

// Names for the parts of each cell in the selected column, shown when zoomed in close.
let names;
function drawNames(r) {
  names?.remove();
  if (!r) return;
  names = el("g", { class: "names" });
  const put = (x, y, text, cls) => label(names, r.x + x, y, text, cls);
  for (const bit of BITS) {
    const y = rowY(bit);
    put(46, y + ALU - 1.5, `ALU bus ${bit}`, "wr mid");
    if (r.n !== 15) {                          // r15 is where the A and B buses start
      put(46, y + ABUS - 1.5, `A bus ${bit}`, "ra mid");
      put(46, y + BBUS - 1.5, `B bus ${bit}`, "rb mid");
    }
    put(12, y + 42, "write", "wr end");
    put(80, y + 59.5, "read A", "ra");
    put(100, y + 59.5, "read B", "rb");
    put(38, y + 32, "weak", "st");
    put(17, y + 59.5, `${r.id} bit ${bit}`, "st");
    if (r.n === 15) {
      put(-48, y + 50, "inc in", "pc end");
      put(-20, y + 36, "PC out", "pc end");
    }
  }
}

// ------------------------------------------------------------------- state

const state = { mode: MODES[1], id: "r0" };
// Parts that stand for a whole signal path fade everything else.
const FOCUS = { st: "st", alu: "wr", a: "ra", bb: "rb", pc: "pc", bank: "md" };

function render() {
  const { mode, id } = state;
  for (const b of document.querySelectorAll("#modes button")) b.setAttribute("aria-pressed", b.dataset.mode === mode.id);
  for (const b of document.querySelectorAll("#paths button")) b.setAttribute("aria-pressed", b.dataset.path === id);
  for (const r of REGS) {
    svg.querySelector(`.reg[data-id="${r.id}"]`).classList.toggle("off", bankFor(r.n, mode.bank) !== r.b);
  }
  for (const g of svg.querySelectorAll(".spsr")) g.classList.toggle("off", +g.dataset.bank !== mode.bank);
  for (const w of svg.querySelectorAll("[data-line]")) w.classList.toggle("live", BANK_LINES[w.dataset.line][1](mode.bank));
  svg.querySelectorAll(".mbit").forEach((t, i) => (t.textContent = mode.bits[4 - i]));
  svg.dataset.focus = FOCUS[id] || "";

  for (const g of svg.querySelectorAll("[data-id]")) g.classList.toggle("on", g.dataset.id === id);
  const reg = REGS.find((r) => r.id === id);
  drawNames(reg);
  const [name, text, source] = reg ? [reg.id + (ALIAS[reg.n] || ""), ...describeRegister(reg)] : INFO[id];
  document.getElementById("name").textContent = name;
  document.getElementById("text").textContent = text;
  const src = document.getElementById("source");
  src.replaceChildren();
  for (const piece of source.split(/(TRM|GBATEK|ARM1 die|Furber slides?)/)) {
    const link = LINKS[piece === "Furber slide" ? "Furber slides" : piece];
    if (!link) { src.append(piece); continue; }
    const a = document.createElement("a");
    [a.textContent, a.href] = link;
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
  select(Object.hasOwn(INFO, id) || REGS.some((r) => r.id === id) ? id : state.id);
}

// ------------------------------------------------------------- pan and zoom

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
  const { width, height } = size();
  view.k = Math.min(width / BOUNDS.w, height / BOUNDS.h);
  view.x = BOUNDS.x + BOUNDS.w / 2 - width / view.k / 2;
  view.y = BOUNDS.y + BOUNDS.h / 2 - height / view.k / 2;
  fitted = true;
  applyView();
}
// Show one bit cell of the selected register, or of r0.
function showCell() {
  const { width, height } = size(), r = REGS.find((r) => r.id === state.id) || REGS[0];
  const extra = r.n === 15 ? 58 : 0, w = CW + extra;
  view.k = Math.min(MAX_ZOOM, width / (w * 1.5), height / (RH * 1.5));
  view.x = r.x - extra + w / 2 - width / view.k / 2;
  view.y = rowY(15) + RH / 2 - height / view.k / 2;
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
for (const [id, name] of [["st", "Storage"], ["alu", "Write"], ["a", "Read A"], ["bb", "Read B"], ["pc", "PC path"], ["bank", "Mode"]]) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = name; b.dataset.path = id; b.className = FOCUS[id];
  // A second click goes back to the plain view.
  b.addEventListener("click", () => select(state.id === id ? "r0" : id));
  document.getElementById("paths").append(b);
}
COLS.forEach(drawColumn);
drawGroups();
drawDecoderLines();
drawBuses();
drawPcPath();
drawStatus();
new ResizeObserver(() => (fitted ? fit() : applyView())).observe(svg);
fit();
readHash();
window.addEventListener("hashchange", readHash);
