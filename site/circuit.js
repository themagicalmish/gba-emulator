// The circuit view: every bit of every register, down to the transistors.
// Laid out like the real bank: registers are columns, bits are rows. Sources are in data.js.
"use strict";

const CIRCUIT = (() => {
// ------------------------------------------------------------------ geometry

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

// ------------------------------------------------------------------- drawing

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
    wire(layer, line([x0 + 6, 66], [x0 + 6, 58], [x1 - 6, 58], [x1 - 6, 66]), "plain");
    label(layer, (x0 + x1) / 2, 44, text, "group mid");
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
    label(layer, OUT_X + 90, y + 42, bit, "num mid");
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
  wire(layer, out + next, "plain");
  fill(layer, BITS.map((i) => arrow(ADDR_X - 60, rowY(i) + 32, "l") + arrow(INCR_X, rowY(i) + NODE - 6, "r")).join(""), "plain");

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
      } else for (const i of bits) label(g, x + PSR_W / 2, rowY(i) + 44, id === "M" && b ? "M" : id === "M" ? "" : id, id === "M" && !b ? "name mid mbit md" : "name mid").dataset.bit = i;
    }
    label(parent, x + PSR_W / 2, TOP - 44, b ? "SPSR" : "CPSR", "side mid");
    if (b) label(parent, x + PSR_W / 2, TOP - 16, bank.id, "side mid");
  });

  // What the CPSR bits connect to.
  const io = (bit, text, into) => {
    const y = rowY(bit) + 32;
    wire(layer, line([PSR_X - 80, y], [PSR_X, y]), "plain");
    fill(layer, into ? arrow(PSR_X, y, "r") : arrow(PSR_X - 80, y, "l"), "plain");
    label(layer, PSR_X - 90, y + 8, text, "side end");
  };
  io(31, "from ALU", true); io(30, "from ALU", true); io(29, "ALU, shifter", true); io(28, "from ALU", true);
  io(7, "to IRQ logic"); io(6, "to FIQ logic"); io(5, "to decoder");
}

// Names for the parts of each cell in the selected column, shown when zoomed in close.
let names;
function drawNames(r) {
  names?.remove();
  if (!r) return;
  names = el("g", { class: "names" }, circuitRoot);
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

const circuitRoot = el("g", { class: "view circuit" });
layer = circuitRoot;
COLS.forEach(drawColumn);
drawGroups();
drawDecoderLines();
drawBuses();
drawPcPath();
drawStatus();
layer = svg;

function render(mode, id, reg) {
  for (const w of circuitRoot.querySelectorAll("[data-line]")) w.classList.toggle("live", BANK_LINES[w.dataset.line][1](mode.bank));
  drawNames(reg);
}
// The area holding one bit cell of a register.
function cellArea(r) {
  const extra = r.n === 15 ? 58 : 0;
  return { x: r.x - extra, y: rowY(15), w: CW + extra, h: RH };
}
return { root: circuitRoot, bounds: BOUNDS, info: INFO, render, cellArea };
})();
