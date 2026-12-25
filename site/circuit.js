// The circuit view: every bit of every register, down to the transistors.
// Laid out like the real bank: registers are columns, bits are rows. Sources are in data.js.
// Parts in dashed outlines are typical circuits that do the same job. ARM has not published its own.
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
  { cls: "ra", y: 290, gx: 78, name: "Read A decoder", phase: 1 },
  { cls: "rb", y: 495, gx: 98, name: "Read B decoder", phase: 1 },
  { cls: "wr", y: 700, gx: 14, name: "Write decoder", phase: 2 },
];
const ENABLE = 96, CLOCK = 150;               // heights of the enable and clock wires in a decoder
const TOP = 960, BOTTOM = TOP + 32 * RH;
const rowY = (bit) => TOP + (31 - bit) * RH;
const ALU = 8, ABUS = 16, BBUS = 24, INC = 34, NODE = 53;  // heights inside a cell
const ADDR = { x: -570, w: 190, node: -490 };  // address register
const HOLD = { x: -678, w: 102, in: -582 };    // the latch between it and the incrementer
const FEED = 62.6;                             // height of the wires that run underneath a row
const INCR = { x: -326, w: 180 };              // incrementer
const PSR_X = END + 2310, CPSR_W = 210, PSR_W = 130;
const psrX = (b) => PSR_X + (b ? CPSR_W + 20 + (b - 1) * PSR_W : 0);
const SAVE = 10, RESTORE = 20;                 // heights of the wires between the CPSR and SPSRs
const BOUNDS = { x: -1470, y: -100, w: psrX(5) + PSR_W + 60 + 1470, h: BOTTOM + 1120 };
// The rest of the datapath sits beside the registers, in the order of the floorplan, so each
// bus wire runs straight on into it. Every wire is drawn: none are merged into thick lines.
const BLOCK_W = 190;
const BLOCKS = { mul: END + 170, alu: END + 410, shift: END + 650, write: END + 890, fetch: END + 1130 };
const FETCH_W = 400, PIN_X = END + 1600;       // pipeline and read data block, and the data pins
const DATA = 38;                               // height of the data pin wires inside a row
const BITS = range(0, 31);
// Memory, outside the CPU, and the wires down to it from each address pin and data pin.
const MEM = { x: -980, y: BOTTOM + 760, w: PIN_X + 290 + 980, h: 230 };
const addressX = (bit) => -750 - bit * 6, dataX = (bit) => PIN_X + 60 + bit * 6;
const BIT_NAMES = { 31: "N", 30: "Z", 29: "C", 28: "V", 7: "I", 6: "F", 5: "T" };
const XINT = { x: -1440, y: -80, w: 400, h: 170 };  // interrupt controller
const PINS = [                                 // the inputs that interrupt or reset the CPU
  { id: "nirq", text: "nIRQ", x: -1240, from: 90 }, { id: "nfiq", text: "nFIQ", x: -1010, from: 150 },
  { id: "nreset", text: "nRESET", x: -830, from: 150 }, { id: "abort", text: "ABORT", x: -645, from: 150 },
];
const FIELD = (bit) => BIT_NAMES[bit] || (bit < 5 ? "M" : "R");
const CTL = { x: -1440, y: 270, w: 840, h: 630 };  // instruction decoder and control
// The wires between the CPSR and control, in groups. Each has the x beside the CPSR, the height it
// runs at under the bank, and the x where it reaches control. The logic view draws one line for each.
const CPSR_LINKS = [
  { bits: [7, 6, 5, 4, 3, 2, 1, 0], out: false, x: PSR_X - 84, under: BOTTOM + 155, up: -980, text: "new I, F, T and mode bits, from control" },
  { bits: [5], out: true, x: PSR_X - 130, under: BOTTOM + 230, up: -1030, text: "T: ARM or THUMB" },
  { bits: [7, 6], out: true, x: PSR_X - 160, under: BOTTOM + 305, up: -1080, text: "I and F: interrupts off" },
  { bits: [31, 30, 29, 28], out: true, x: PSR_X - 210, under: BOTTOM + 380, up: -1130, text: "flags, for conditions" },
];
// The lines out of the mode decoder. A banked column listens to one of them.
const BANK_LINES = [
  ["User / System", (b) => b === 0], ["not FIQ", (b) => b !== 1],
  ...BANKS.slice(1).map((bank, i) => [bank.name, (b) => b === i + 1]),
];
const bankLine = ({ n, b }) => (b ? b + 1 : n === 13 || n === 14 ? 0 : n >= 8 && n <= 12 ? 1 : -1);

// ------------------------------------------------------------------- drawing

// A pass transistor: `ctl` is the x of its enable line, `c` the x of its channel.
// With `low`, it is the kind that switches on when the line is low, drawn with a circle.
function transistor(ctl, c, y0, y1, y, low = false) {
  return line([ctl, y], [c - (low ? 9.4 : 7), y]) + (low ? dot(c - 8.2, y, 1.2) : "") + line([c - 7, y - 5], [c - 7, y + 5])
    + line([c, y0], [c, y - 5], [c - 4, y - 5], [c - 4, y + 5], [c, y + 5], [c, y1]);
}
// An inverter as its two transistors: one to power, one to ground. `s` is 1 facing right, -1 facing left.
function inverterPair(x, y, s) {
  const g = x + 5 * s, c = x + 9 * s, out = x + 18 * s;
  return line([x, y], [g - 2 * s, y]) + line([g - 2 * s, y - 4.5], [g - 2 * s, y + 4.5])
    + line([g - 2 * s, y + 4.5], [g, y + 4.5]) + line([g, y - 6.5], [g, y - 2.5]) + line([g, y + 2.5], [g, y + 6.5])
    + dot(g - 1 * s, y - 4.5, 0.9)
    + line([c, y - 8], [c, y - 6.5], [c - 2 * s, y - 6.5], [c - 2 * s, y - 2.5], [c, y - 2.5], [c, y + 2.5], [c - 2 * s, y + 2.5], [c - 2 * s, y + 6.5], [c, y + 6.5], [c, y + 7.1])
    + line([c - 3, y - 8], [c + 3, y - 8]) + line([c - 3, y + 7.1], [c + 3, y + 7.1]) + line([c - 1.6, y + 7.9], [c + 1.6, y + 7.9])
    + line([c, y], [out, y]);
}

// A storage loop: written at x, read (inverted) 30 further on. `s` is the direction it faces.
function latch(x, q, up, s = 1) {
  return {
    loop: line([x, q], [x + 6 * s, q]) + line([x + 24 * s, q], [x + 30 * s, q])
      + line([x, q], [x, up], [x + 6 * s, up]) + line([x + 30 * s, q], [x + 30 * s, up], [x + 24 * s, up]),
    tri: triangle(x + 6 * s, q, s) + triangle(x + 24 * s, up, -s, 5),
    pair: inverterPair(x + 6 * s, q, s) + inverterPair(x + 24 * s, up, -s),
    dots: dot(x, q) + dot(x + 30 * s, q),
  };
}
// An inverter symbol, 18 long.
const triangle = (x, y, s, h = 7) => `M${x} ${y - h}L${x + 14 * s} ${y}L${x} ${y + h}Z` + dot(x + 16 * s, y);
// Inverters are drawn twice: as symbols, and as transistors for when the view is zoomed in.
function inverters(g, tri, pair, cls) {
  wire(g, tri, `${cls} sym`);
  wire(g, pair, `${cls} pair`);
}
// Gate symbols pointing right, 20 long and centred on y. Inputs sit 3 above and below.
const andGate = (x, y) => `M${x} ${y - 6}H${x + 14}A6 6 0 0 1 ${x + 14} ${y + 6}H${x}Z`;
const orGate = (x, y) => `M${x - 2} ${y - 6}Q${x + 14} ${y - 7} ${x + 20} ${y}Q${x + 14} ${y + 7} ${x - 2} ${y + 6}Q${x + 3} ${y} ${x - 2} ${y - 6}Z`;
const xorGate = (x, y) => orGate(x, y) + `M${x - 5} ${y - 6}Q${x} ${y} ${x - 5} ${y + 6}`;
// A gate pointing down, with its inputs along the top edge at y.
const downGate = (x, y, half, side) => `M${x - half} ${y}H${x + half}V${y + side}A${half} ${half} 0 0 1 ${x - half} ${y + side}Z`;
const outline = (g, x, y, w, h) => el("rect", { x, y, width: w, height: h, rx: 6, class: "bg typ" }, g);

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
    const d = { loop: "", tri: "", pair: "", wr: "", ra: "", rb: "", pc: "", pcTri: "", pcPair: "", dst: "", dwr: "", dra: "", drb: "", dpc: "" };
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
          + line([x + 66, q], [x + 66, y + FEED], [x - 5, y + FEED], [x - 5, y + 41]) + line([x - 23, y + 41], [x - 26, y + 41], [x - 26, y + BBUS]);
        d.pcTri += triangle(x - 5, y + 41, -1, 5);
        d.pcPair += inverterPair(x - 5, y + 41, -1);
        d.dpc += dot(x - 34, y + INC) + dot(x - 46, y + 44) + dot(x + 28, q);
      }
    }
    wire(g, d.loop, "st");
    wire(g, d.tri, "st sym");
    wire(g, d.pair, "st pair");
    for (const c of ["wr", "ra", "rb"]) wire(g, d[c], c);
    fill(g, d.dst, "st");
    for (const c of ["wr", "ra", "rb"]) fill(g, d["d" + c], c);
    if (pc) { wire(g, d.pc, "pc"); inverters(g, d.pcTri, d.pcPair, "pc"); fill(g, d.dpc, "pc"); }
  }
  if (pc) wire(g, line([x - 46, LOAD.out], [x - 46, BOTTOM - 20]), "pc en");
  // The same outline as the register's box in the logic view.
  el("rect", { x: pc ? x - 52 : x + 5, y: TOP - 4, width: pc ? CW + 50 : CW - 7, height: BOTTOM - TOP + 8, rx: 4, class: "edge" }, g);

  // Decoders. The first gate picks the column: its register number, its mode and the decoder's
  // enable. The second lets that through only during the right clock phase.
  const bank = bankLine(r);
  for (const { cls, y, gx } of BANDS) {
    const c = x + gx, gate = y + 112, second = y + 160, wr = cls === "wr";
    let d = "", dots = "";
    for (let i = 0; i < 4; i++) {
      const on = (n >> (3 - i)) & 1, ly = y + i * 24 + (on ? 0 : 12);
      const ix = c + (wr ? -10 : -5) + i * 5;
      d += line([ix, ly], [ix, gate]);
      dots += dot(ix, ly);
    }
    if (bank >= 0) {
      const ix = c + (wr ? 10 : -10);
      wire(g, line([x + 46, gate - 7], [ix, gate - 7], [ix, gate]), "md");
      fill(g, dot(x + 46, gate - 7), "md");
    }
    const en = c + (wr ? -15 : 15);
    d += line([en, y + ENABLE], [en, gate]) + downGate(c, gate, 18, 8)
      + line([c, gate + 26], [c, gate + 32], [c - 5, gate + 32], [c - 5, second]) + line([c + 5, y + CLOCK], [c + 5, second]) + downGate(c, second, 10, 5);
    wire(g, d, cls);
    fill(g, dots, cls);
    fill(g, dot(en, y + ENABLE) + dot(c + 5, y + CLOCK), cls);
    wire(g, line([c, second + 15], [c, rowY(0) + (wr ? 32 : 38)]), `${cls} en`);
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
  span(12, 8, "r8 to r12, with a second set for FIQ");
  span(7, 0, "Low registers");
}

// One AND gate per mode, in the order usr, sys, fiq, svc, abt, irq, und.
const modeX = (j) => PSR_X + 70 + j * 74;
// Where each mode line meets its gate. User and System share a line, and "not FIQ" comes from FIQ.
const lineEnd = (i) => (i === 0 ? modeX(0.5) : i === 1 ? modeX(2) - 24 : modeX(i));

function drawModeDecoder(g) {
  const gateY = 440, bitY = (bit) => 474 + (4 - bit) * 28;
  outline(g, PSR_X - 4, 268, 606, 380);
  let bits = "", dots = "", tri = "", pair = "";
  for (let bit = 0; bit < 5; bit++) {
    // Up from the CPSR, then across, with an inverted copy underneath.
    const x = PSR_X - 16 - bit * 8, y = bitY(bit), end = modeX(6) + 30;
    const d = line([PSR_X, rowY(bit) + FEED], [x, rowY(bit) + FEED], [x, y], [end, y]);
    bits += d + line([PSR_X + 6, y], [PSR_X + 6, y + 14], [PSR_X + 10, y + 14]) + line([PSR_X + 28, y + 14], [end, y + 14]);
    dots += dot(PSR_X + 6, y);
    tri += triangle(PSR_X + 10, y + 14, 1, 5);
    pair += inverterPair(PSR_X + 10, y + 14, 1);
    hit(g, d);
    label(g, end + 4, y + 3, `bit ${bit}`, "tiny");
    label(g, end + 4, y + 17, `not bit ${bit}`, "tiny");
  }
  wire(g, bits, "md");
  inverters(g, tri, pair, "md");
  fill(g, dots, "md");
  MODES.forEach(({ id, bits: code }, j) => {
    const x = modeX(j);
    let d = `M${x - 16} ${gateY}H${x + 16}V${gateY - 10}A16 16 0 0 0 ${x - 16} ${gateY - 10}Z`, taps = "";
    [...code].forEach((value, i) => {
      const y = bitY(4 - i) + (value === "1" ? 0 : 14), ix = x - 12 + i * 6;
      d += line([ix, gateY], [ix, y]);
      taps += dot(ix, y);
    });
    wire(g, d, "md");
    fill(g, taps, "md").dataset.code = id;
    label(g, x + 20, gateY - 8, id, "tiny");
    if (j > 1) wire(g, line([x, gateY - 26], [x, MODE_Y + j * MODE_STEP]), "md").dataset.line = j;
  });
  // User OR System.
  const u = modeX(0), v = modeX(1), m = modeX(0.5), or = 350;
  wire(g, line([u, gateY - 26], [u, 380], [m - 6, 380], [m - 6, or + 3]) + line([v, gateY - 26], [v, 390], [m + 6, 390], [m + 6, or + 3])
    + `M${m - 14} ${or + 6}Q${m} ${or - 2} ${m + 14} ${or + 6}Q${m + 14} ${or - 14} ${m} ${or - 24}Q${m - 14} ${or - 14} ${m - 14} ${or + 6}Z`, "md");
  wire(g, line([m, or - 24], [m, MODE_Y]), "md").dataset.line = 0;
  // Not FIQ.
  const f = modeX(2), n = f - 24;
  wire(g, line([f, 380], [n, 380], [n, 350]) + `M${n - 7} 350H${n + 7}L${n} 336Z` + dot(n, 334), "md");
  wire(g, line([n, 332], [n, MODE_Y + MODE_STEP]), "md").dataset.line = 1;
  fill(g, dot(f, 380), "md");
  label(g, PSR_X + 280, 632, "Mode decoder", "big mid");
}

function drawDecoderLines() {
  const mode = part("bank", "Bank select");
  BANK_LINES.forEach(([name], i) => {
    const y = MODE_Y + i * MODE_STEP;
    // Stop at the last column that listens.
    const x0 = Math.min(...COLS.filter((r) => bankLine(r) === i).map((r) => r.x)) + 46;
    const d = line([x0, y], [lineEnd(i), y]);
    wire(mode, d, "md bus").dataset.line = i;
    hit(mode, d, 13);
    label(mode, PSR_X - 60, y - 2, name, "tiny end");
  });
  label(mode, END + 170, MODE_Y - 14, "Bank select", "big");
  drawModeDecoder(mode);

  const sel = part("sel", "Register select");
  for (const { cls, y, name, phase } of BANDS) {
    el("rect", { x: -150, y: y - 8, width: END + 164, height: 192, rx: 6, class: "typ frame" }, sel);
    let d = "";
    let tri = "", pair = "", dots = "";
    for (let bit = 3; bit >= 0; bit--) {
      // One wire per bit of the register number, and an inverter to make its opposite.
      const ly = y + (3 - bit) * 24;
      d += line([CTL.x + CTL.w, ly], [END + 8, ly]) + line([-142, ly], [-142, ly + 12], [-136, ly + 12]) + line([-118, ly + 12], [END + 8, ly + 12]);
      tri += triangle(-136, ly + 12, 1, 4.5);
      pair += inverterPair(-136, ly + 12, 1);
      dots += dot(-142, ly);
      label(sel, -110, ly - 1.5, `bit ${bit}`, "tiny");
      label(sel, -110, ly + 10.5, `not bit ${bit}`, "tiny");
    }
    wire(sel, d, `${cls} bus`);
    inverters(sel, tri, pair, cls);
    fill(sel, dots, cls);
    hit(sel, d, 12);
    // Whether to use this port at all, and the clock phase to use it in.
    const extra = line([CTL.x + CTL.w, y + ENABLE], [END + 8, y + ENABLE]) + line([CTL.x + CTL.w, y + CLOCK], [END + 8, y + CLOCK]);
    wire(sel, extra, `${cls} bus`);
    hit(sel, extra, 12);
    label(sel, -110, y + ENABLE - 1.5, name.replace("decoder", "enable"), "tiny");
    label(sel, -110, y + CLOCK - 1.5, `phase ${phase}`, "tiny");
    label(sel, -166, y + 134, name, "big end");
  }
  // One outline round all three, as in the logic view.
  el("rect", { x: -150, y: BANDS[0].y - 8, width: END + 164, height: BANDS[2].y + 184 - BANDS[0].y + 8, rx: 6, class: "edge" }, sel);
}

function drawBuses() {
  const pcx = COLS[0].x;
  const rows = (f) => [31, 23, 15, 7].map((hi) => range(hi - 7, hi).map((bit) => f(rowY(bit), bit)).join(""));
  const bus = (g, f, cls) => rows(f).forEach((d) => { wire(g, d, `${cls} bus`); hit(g, d); });

  const { mul, alu: xalu, shift, write, fetch } = BLOCKS;
  const alu = part("alu", "ALU bus", { tab: -1 }), a = part("a", "A bus", { tab: -1 }), b = part("bb", "B bus", { tab: -1 });
  // Out of the ALU, back past the registers and on to the address register.
  bus(alu, (y) => line([xalu + 140, y + 46], [xalu + 140, y + ALU], [ADDR.node + 90, y + ALU]), "wr");
  fill(alu, BITS.map((i) => arrow(END + 122, rowY(i) + ALU, "l")).join(""), "wr");
  // Each wire carries on across the blocks, with a branch down into the ones that use it.
  const into = (x, y, from) => line([x, y + from], [x, y + 46]);
  bus(a, (y) => line([pcx + 91, y + ABUS], [xalu + 40, y + ABUS]) + into(mul + 60, y, ABUS) + into(xalu + 40, y, ABUS), "ra");
  bus(b, (y) => line([pcx + 109, y + BBUS], [fetch + 60, y + BBUS]) + line([fetch + 60, y + BBUS], [fetch + 60, y + 35]) + into(mul + 130, y, BBUS) + into(shift + 130, y, BBUS) + into(write + 95, y, BBUS), "rb");
  fill(a, BITS.map((i) => [mul + 60, xalu + 40].map((x) => arrow(x, rowY(i) + 46, "d")).join("") + dot(mul + 60, rowY(i) + ABUS)).join(""), "ra");
  fill(b, BITS.map((i) => [mul + 130, shift + 130, write + 95].map((x) => arrow(x, rowY(i) + 46, "d")).join("")
    + dot(mul + 130, rowY(i) + BBUS) + dot(shift + 130, rowY(i) + BBUS) + dot(write + 95, rowY(i) + BBUS)
    + arrow(fetch + 60, rowY(i) + BBUS + 1, "u", 4)).join(""), "rb");   // the fetch block drives the bus, so its arrow points up
  for (const bit of BITS) {
    const y = rowY(bit), x = mul + BLOCK_W + 3;
    label(alu, x, y + ALU - 1.2, `ALU bus ${bit}`, "tiny");
    label(a, x, y + ABUS - 1.2, `A bus ${bit}`, "tiny");
    label(b, x, y + BBUS - 1.2, `B bus ${bit}`, "tiny");
    label(layer, END + 141, y + 54, bit, "num mid");
  }
  // The shifter's output, bit by bit, to the ALU.
  const shifted = part("xshift", "Shifter to ALU", { also: "xalu", tab: -1 });
  bus(shifted, (y) => line([shift + 60, y + 54], [xalu + 100, y + 54]), "plain link shifted");
  fill(shifted, BITS.map((i) => arrow(xalu + 100, rowY(i) + 54, "l")).join(""), "plain link shifted");
  // The data pins: out of the write data register, and in to the pipeline and read data block.
  const data = part("data", "Data pins", { tab: -1 });
  bus(data, (y, bit) => line([write + 130, y + 46], [write + 130, y + DATA], [dataX(bit), y + DATA], [dataX(bit), MEM.y]) + line([fetch + 130, y + DATA], [fetch + 130, y + 54]), "plain");
  fill(data, BITS.map((i) => dot(fetch + 130, rowY(i) + DATA) + arrow(fetch + 130, rowY(i) + 54, "d")
    + arrow(dataX(i), MEM.y, "d", 5) + arrow(dataX(i), MEM.y - 14, "u", 5)   // both ways
    + arrow(PIN_X, rowY(i) + DATA, "r") + arrow(fetch + FETCH_W + 12, rowY(i) + DATA, "l")).join(""), "plain");
  for (const i of BITS) {
    label(data, fetch + FETCH_W + 24, rowY(i) + DATA - 1.5, `D${i}`, "tiny");
    label(data, PIN_X + 34, rowY(i) + 55, i, "num mid");
  }
  label(data, PIN_X, BOTTOM + 38, "Data pins", "side mid");
  label(data, PIN_X + 44, MEM.y - 30, "data, to and from memory", "side end");
  // The address pins: from the address register down to memory.
  const pins = part("apins", "Address pins", { tab: -1 }), out = ADDR.node - 206;
  bus(pins, (y, bit) => line([out, y + NODE], [addressX(bit), y + NODE], [addressX(bit), MEM.y]), "plain");
  fill(pins, BITS.map((i) => arrow(addressX(i), MEM.y, "d", 5)).join(""), "plain");
  label(pins, addressX(0) + 16, MEM.y - 30, "addresses, to memory", "side");
  // Instructions to the decoder: down, under everything else, and up into the control block.
  const instr = part("xfetch", "Instructions to the decoder", { tab: -1 });
  for (const i of BITS) {
    const x = fetch + 45 + i * 10, under = BOTTOM + 410 + i * 8, up = -1160 - i * 8;
    const d = line([x, BOTTOM + 6], [x, under], [up, under], [up, CTL.y + CTL.h]);
    wire(instr, d, "plain");
    hit(instr, d);
    fill(instr, arrow(up, CTL.y + CTL.h, "u"), "plain");
    label(instr, up + 14, under - 1, `instruction bit ${i}`, "tiny");
  }
  label(instr, 1500, BOTTOM + 690, "instructions, to the decoder", "side mid");
  label(alu, mul, TOP - 300, "ALU bus, from the ALU", "big wr");
  label(a, mul, TOP - 256, "A bus, to the ALU and multiplier", "big ra");
  label(b, mul, TOP - 212, "B bus, to the shifter, multiplier and write data", "big rb");

  const pre = part("pre", "Precharge");
  // A transistor from each wire to power. The circle means it switches on when its control line is low.
  outline(pre, END + 28, TOP - 18, 58, 32 * RH + 24);
  const pull = (ctl, c, y0, y) => transistor(ctl, c, y0, y + 54, y + 42, true) + line([c - 5, y + 54], [c + 5, y + 54]);
  for (const [ctl, c, bus, cls] of [[END + 36, END + 51, ABUS, "ra"], [END + 60, END + 75, BBUS, "rb"]]) {
    wire(pre, BITS.map((i) => pull(ctl, c, rowY(i) + bus, rowY(i))).join("") + line([ctl, TOP - 10], [ctl, BOTTOM - 22]), cls);
    fill(pre, BITS.map((i) => dot(c, rowY(i) + bus) + dot(ctl, rowY(i) + 42)).join(""), cls);
  }
  // On during phase 2, while every read line is off. An inverter turns "phase 2" into "low in phase 2".
  const py = BANDS[2].y + CLOCK;
  wire(pre, line([END + 8, py], [END + 14, py]) + line([END + 32, py], [END + 48, py], [END + 48, TOP - 10]) + line([END + 36, TOP - 10], [END + 60, TOP - 10]), "plain");
  inverters(pre, triangle(END + 14, py, 1), inverterPair(END + 14, py, 1), "plain");
  fill(pre, dot(END + 48, TOP - 10), "plain");
  label(pre, END + 52, py + 12, "low in phase 2", "tiny");
  for (const i of BITS) for (const c of [END + 51, END + 75]) label(pre, c, rowY(i) + 61, "+", "tiny mid");
  label(pre, END + 57, BOTTOM + 38, "Precharge", "side mid");
}

function drawPcPath() {
  const pcx = COLS[0].x, g = part("pc", "PC path"), n = ADDR.node;
  const pc = BITS.map((i) => line([pcx - 26, rowY(i) + BBUS], [n + 60, rowY(i) + BBUS])).join("");
  const inc = BITS.map((i) => line([pcx - 34, rowY(i) + INC], [n + 30, rowY(i) + INC])).join("");
  wire(g, pc + inc, "pc bus");
  hit(g, pc + inc);
  for (const i of BITS) {
    label(g, -140, rowY(i) + BBUS - 2, `PC bus ${i}`, "tiny");
    label(g, -140, rowY(i) + INC + 9, `inc bus ${i}`, "tiny");
  }
  drawLoadControl();
  drawAddressRegister();
  drawHoldLatch();
  drawIncrementer();
}

// The gates that load the address register and r15. Control picks a source, and phase 2 lets it in.
const LOAD = { gate: 896, out: 915, picks: [["next PC into r15", -46, 887], ["next into address", -474, 880], ["PC into address", -444, 873], ["ALU into address", -414, 866]] };
function drawLoadControl() {
  const g = part("load", "Load control"), phase = BANDS[2].y + CLOCK, from = CTL.x + CTL.w;
  let d = "", dots = "";
  // Round the gates: one on its own beside r15, and three above the address register.
  for (const [x, width] of [[-66, 40], [-494, 100]]) el("rect", { x, y: 861, width, height: 60, rx: 6, class: "typ frame" }, g);
  for (const [name, x, y] of LOAD.picks) {
    d += line([from, y], [x - 5, y], [x - 5, LOAD.gate]) + line([x + 5, phase], [x + 5, LOAD.gate]) + downGate(x, LOAD.gate, 9, 10);
    dots += dot(x + 5, phase);
    label(g, from + 26, y - 0.8, name, "tiny load");
  }
  wire(g, d, "plain");
  fill(g, dots, "plain");
  hit(g, d, 6);
}

// Holds the address steady for the incrementer. It is open in phase 1, and the address register
// and r15 load in phase 2, so a new address cannot race round the loop.
function drawHoldLatch() {
  const g = part("hold", "Incrementer input latch"), c = HOLD.in, node = c - 24, ctl = c - 14, phase = BANDS[1].y + CLOCK;
  outline(g, HOLD.x, TOP - 30, HOLD.w, 32 * RH + 36);
  let store = "", tri = "", pair = "", dots = "", taps = "", gates = "", out = "";
  for (const i of BITS) {
    const y = rowY(i), q = y + 34, cell = latch(node, q, y + 15, -1);
    gates += transistor(ctl, c, q, y + NODE, y + 44);
    taps += dot(c, y + NODE) + dot(ctl, y + 44);
    store += line([c, q], [node, q]) + cell.loop + line([node - 30, q], [node - 34, q]);
    tri += cell.tri + triangle(node - 34, q, -1);
    pair += cell.pair + inverterPair(node - 34, q, -1);
    dots += cell.dots;
    out += line([node - 52, q], [node - 60, q], [node - 60, y + FEED], [i ? (i === 31 ? -310 : -242) : -258, y + FEED]);
  }
  wire(g, gates + line([ctl, phase], [ctl, BOTTOM - 20]), "plain loop");
  fill(g, taps + dot(ctl, phase), "plain");
  wire(g, store, "st loop");
  inverters(g, tri, pair, "st loop");
  fill(g, dots, "st loop");
  wire(g, out, "plain loop");
  label(g, ctl + 3, TOP - 18, "phase 1", "tiny");
  label(g, HOLD.x + HOLD.w / 2, BOTTOM + 38, "Latch", "side mid");
}

// One storage loop per bit, loaded from the ALU bus, the PC bus or the incrementer bus.
function drawAddressRegister() {
  const g = part("addr", "Address register"), n = ADDR.node;
  outline(g, ADDR.x, TOP - 30, ADDR.w, 32 * RH + 36);
  const inputs = [[n + 90, ALU, "wr", "ALU"], [n + 60, BBUS, "pc", "PC"], [n + 30, INC, "pc", "next"]];
  for (const [c, bus, cls, name] of inputs) {
    wire(g, BITS.map((i) => transistor(c - 14, c, rowY(i) + bus, rowY(i) + NODE, rowY(i) + 44)).join("") + line([c - 14, LOAD.out], [c - 14, BOTTOM - 20]), cls);
    fill(g, BITS.map((i) => dot(c, rowY(i) + bus) + dot(c - 14, rowY(i) + 44)).join(""), cls);
    label(g, c - 11, TOP - 18, name, "tiny");
  }
  let store = "", tri = "", pair = "", dots = "", out = "", pins = "";
  for (const i of BITS) {
    const y = rowY(i), q = y + NODE, cell = latch(n, q, y + 34, -1);
    store += line([n + 90, q], [n, q]) + cell.loop + line([n - 30, q], [n - 40, q]);
    tri += cell.tri + triangle(n - 40, q, -1);
    pair += cell.pair + inverterPair(n - 40, q, -1);
    dots += cell.dots + dot(n + 60, q) + dot(n + 30, q);
    // To the pins, passing under the latch that feeds the incrementer.
    out += line([n - 58, q], [n - 206, q]);
    pins += arrow(n - 206, q, "l");
    label(g, n - 230, y + 47, i, "num mid");
  }
  wire(g, store, "st");
  inverters(g, tri, pair, "st");
  fill(g, dots, "st");
  wire(g, out, "plain loop");
  fill(g, pins, "plain");
  label(g, ADDR.x + ADDR.w / 2, BOTTOM + 38, "Address register", "side mid");
  label(g, -405, BOTTOM + 84, "Dashed outline: a typical circuit, not ARM's own", "side mid");
}

// Adds 2 or 4 by passing a carry up from bit to bit: the new bit is "bit XOR carry", and
// the next carry is "bit AND carry". The +2 comes in at bit 1 and the +4 at bit 2.
function drawIncrementer() {
  const g = part("incr", "Address incrementer");
  outline(g, INCR.x, TOP - 30, INCR.w, 32 * RH + 50);
  let d = "", dots = "", inc = "", incDots = "";
  for (const i of BITS) {
    const y = rowY(i), a = y + FEED, c = y + 56;
    if (i === 0) {                             // never changes, so it goes straight through
      inc += line([-258, a], [-258, y + INC]);
      incDots += dot(-258, y + INC);
      continue;
    }
    d += line([-310, a], [-310, y + 44], [-293, y + 44]) + line([-204, c], [-302, c], [-302, y + 50], [-293, y + 50]) + xorGate(-290, y + 47);
    dots += dot(-310, a);
    inc += line([-270, y + 47], [-258, y + 47], [-258, y + INC]);
    incDots += dot(-258, y + INC);
    if (i === 31) continue;                    // nothing left to carry into
    d += line([-242, a], [-242, y + 45], [-232, y + 45]) + line([-236, c], [-236, y + 51], [-232, y + 51]) + andGate(-232, y + 48);
    dots += dot(-236, c);
    // Carry out, up to the row above. Bit 1's goes through an OR gate with +4.
    if (i > 1) d += line([-212, y + 48], [-204, y + 48], [-204, y - 8]);
    else d += line([-212, y + 48], [-184, y + 48]) + orGate(-184, y + 45) + line([-164, y + 45], [-158, y + 45], [-158, y - 8], [-204, y - 8]);
  }
  const one = rowY(1), foot = BOTTOM + 6;
  d += line([-204, foot], [-204, one + 56]) + line([-192, foot], [-192, one + 42], [-184, one + 42]);
  label(g, -208, foot + 8, "+2 THUMB", "tiny end");
  label(g, -188, foot + 8, "+4 ARM", "tiny");
  wire(g, d, "plain");
  fill(g, dots, "plain");
  wire(g, inc, "pc");
  fill(g, incDots, "pc");
  label(g, INCR.x + INCR.w / 2, BOTTOM + 50, "Incrementer", "side mid");
}

function drawStatus() {
  const used = BITS.filter((b) => FIELD(b) !== "R");
  BANKS.forEach((bank, b) => {
    const x = psrX(b), width = b ? PSR_W : CPSR_W;
    const parent = b ? part(`spsr_${bank.id}`, `SPSR_${bank.id}`) : el("g");
    if (b) { parent.classList.add("spsr"); parent.dataset.bank = b; }
    for (const id of ["N", "Z", "C", "V", "R", "I", "F", "T", "M"]) {
      const bits = BITS.filter((i) => FIELD(i) === id), hi = Math.max(...bits);
      const g = b ? parent : part(id, INFO[id][0], { parent });
      el("rect", { x: x + 2, y: rowY(hi) + 1, width: width - 4, height: bits.length * RH - 2, class: id === "R" ? "box ghost" : `box typ ${id === "M" ? "md" : "st"}` }, g);
      if (id === "R") {
        label(g, 0, 0, "reserved", "side mid").setAttribute("transform", `translate(${x + width / 2 + 9} ${rowY(hi) + bits.length * RH / 2}) rotate(-90)`);
        continue;
      }
      let d = "", ctl = "", tri = "", pair = "", dots = "", taps = "";
      for (const i of bits) {
        const y = rowY(i), q = y + NODE;
        if (b) {
          // Saved from the CPSR's inverted side and read from its own, so the value comes back the right way up.
          const cell = latch(x + 32, q, y + 34);
          d += line([x + 26, q], [x + 32, q]) + cell.loop + line([x + 62, q], [x + 86, q]);
          ctl += transistor(x + 12, x + 26, y + SAVE, q, y + 36) + transistor(x + 72, x + 86, y + RESTORE, q, y + 38);
          tri += cell.tri; pair += cell.pair; dots += cell.dots;
          taps += dot(x + 26, y + SAVE) + dot(x + 86, y + RESTORE) + dot(x + 12, y + 36) + dot(x + 72, y + 38);
          label(g, x + 110, y + 52, id, "name mid");
        } else {
          const cell = latch(x + 62, q, y + 34);
          d += line([x + 24, q], [x + 62, q]) + cell.loop + line([x + 92, q], [x + 112, q]) + line([x + 104, q], [x + 104, y + SAVE])
            + line([x + 130, q], [x + 138, q], [x + 138, y + FEED], [x, y + FEED]);
          ctl += line([x, y + 30], [x + 24, y + 30]) + transistor(x + 10, x + 24, y + 30, q, y + 42) + transistor(x + 40, x + 54, y + RESTORE, q, y + 38);
          tri += cell.tri + triangle(x + 112, q, 1); pair += cell.pair + inverterPair(x + 112, q, 1);
          dots += cell.dots + dot(x + 104, q) + dot(x + 104, y + SAVE) + dot(x + 54, q);
          taps += dot(x + 10, y + 42) + dot(x + 40, y + 38) + dot(x + 54, y + RESTORE);
          const t = label(g, x + 174, y + 52, id === "M" ? "" : id, id === "M" ? "name mid mbit" : "name mid");
          t.dataset.bit = i;
        }
      }
      wire(g, d, "st");
      wire(g, ctl, "plain");
      inverters(g, tri, pair, "st");
      fill(g, dots, "st");
      fill(g, taps, "plain");
    }
    // One outline round the whole register, as in the logic view.
    el("rect", { x: x + 2, y: TOP + 1, width: width - 4, height: BOTTOM - TOP - 2, rx: 6, class: "edge" }, parent);
    // Control lines. The flags can be updated without touching the bits below them.
    const last = rowY(0) + 38;
    if (b) wire(parent, line([x + 12, TOP - 6], [x + 12, last]) + line([x + 72, TOP - 6], [x + 72, last]), "plain");
    else wire(parent, line([x + 10, TOP - 6], [x + 10, rowY(28) + 42]) + line([x + 10, rowY(7) - 6], [x + 10, rowY(0) + 42]) + line([x + 40, TOP - 6], [x + 40, last]), "plain");
    for (const [dx, text] of b ? [[12, "save"], [72, "restore"]] : [[10, "flags"], [40, "restore"]]) label(parent, x + dx, TOP - 9, text, "tiny mid");
    if (!b) label(parent, x + 14, rowY(7) - 8, "control bits", "tiny");
    label(parent, x + width / 2, TOP - 50, b ? "SPSR" : "CPSR", "side mid");
    if (b) label(parent, x + width / 2, TOP - 22, bank.id, "side mid");
  });
  label(layer, (psrX(0) + psrX(5) + PSR_W) / 2, BOTTOM + 44, "Typical circuits, not ARM's own", "side mid");

  const copy = part("copy", "Saving the CPSR"), end = psrX(5);
  const d = used.map((i) => line([PSR_X + 104, rowY(i) + SAVE], [end + 26, rowY(i) + SAVE]) + line([PSR_X + 54, rowY(i) + RESTORE], [end + 86, rowY(i) + RESTORE])).join("");
  wire(copy, d, "plain");
  hit(copy, d, 9);

  // What the CPSR bits connect to. Each has its own wire: the flags come straight across from
  // the ALU, and the rest run underneath to and from the control block.
  const text = (y, words) => label(layer, PSR_X - 236, y, words, "io end");
  for (const bit of [31, 30, 29, 28]) {
    const y = rowY(bit) + 30, d = line([BLOCKS.alu + 165, y], [PSR_X, y]);
    const g = part("xalu", `New ${BIT_NAMES[bit]} flag`, { also: bit === 29 ? "C xshift" : BIT_NAMES[bit], tab: -1 });
    wire(g, d, "plain link");
    hit(g, d);
    fill(g, arrow(PSR_X, y, "r"), "plain link");
    text(y - 5, bit === 29 ? "ALU or shifter" : "from ALU");
    text(y + 32, "to conditions");
  }
  // The shifter's carry out joins the C wire.
  const carry = part("xshift", "New C flag, from the shifter", { also: "C", tab: -1 });
  const up29 = line([BLOCKS.shift + 165, rowY(29) + 46], [BLOCKS.shift + 165, rowY(29) + 30]);
  wire(carry, up29, "plain link");
  hit(carry, up29);
  fill(carry, dot(BLOCKS.shift + 165, rowY(29) + 30), "plain link");
  const links = CPSR_LINKS.flatMap(({ bits, out, ...at }) => bits.map((bit, i) => [bit, out, at, (i - (bits.length - 1) / 2) * 8]));
  links.forEach(([bit, out, at, off]) => {
    const y = rowY(bit) + (out ? FEED : 30), x = at.x - off, under = at.under + off, up = at.up - off;
    const d = line([PSR_X, y], [x, y], [x, under], [up, under], [up, CTL.y + CTL.h]);
    const name = `${out ? "" : "new "}${BIT_NAMES[bit] || `mode bit ${bit}`}`;
    const g = part("xctl", out ? `${name}, to control` : `${name}, from control`, { also: FIELD(bit), tab: -1 });
    wire(g, d, "plain link");
    hit(g, d);
    fill(g, out ? arrow(up, CTL.y + CTL.h, "u") : arrow(PSR_X, y, "r"), "plain link");
    label(g, up + 14, under - 1, name, "tiny");
  });
  for (const { text: words, bits, under } of CPSR_LINKS) label(layer, 1500, under - bits.length * 4 - 8, words, "side mid");
  for (const bit of [7, 6, 5]) {
    text(rowY(bit) + 34, "from control");
    text(rowY(bit) + 62, { 7: "to IRQ logic", 6: "to FIQ logic", 5: "to decoder" }[bit]);
  }
  for (let i = 0; i < 5; i++) text(rowY(i) + 34, "new mode");
  label(layer, END - 100, BOTTOM + 694, "The register cell is the ARM1 and ARM2 one. ARM has not published the ARM7TDMI's, which may differ.", "side mid");
  label(layer, END - 100, BOTTOM + 730, "The order of the columns within each group is a guess.", "side mid");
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
      put(-3, y + 38, "PC out", "pc");
    }
  }
}

// The outline of the bank, in two parts. The first part steps in at the bottom left, because the
// address register and incrementer are separate.
const bankPath = `M-490 -14H${END + 112}V${BOTTOM + 92}H-86V857H-490ZM${PSR_X - 430} 256H${psrX(5) + PSR_W + 24}V${BOTTOM + 92}H${PSR_X - 430}Z`;
function drawSurroundings() {
  const g = part("regbank", "Register bank");
  const x0 = PSR_X - 430;
  el("path", { d: bankPath, class: "bankbox" }, g);
  hit(g, bankPath, 24);
  label(g, -480, -34, "Register bank", "banktitle");
  label(g, x0 + 20, 316, "Register bank:", "banktitle");
  label(g, x0 + 20, 366, "status registers", "banktitle");
  const top = TOP - 170;
  for (const [id, names] of [["mul", ["Multiplier"]], ["alu", ["ALU"]], ["shift", ["Barrel", "shifter"]], ["write", ["Write data", "register"]]]) {
    emptyBlock(`x${id}`, BLOCKS[id], top, BLOCK_W, BOTTOM + 6 - top, names, "large", 150);
  }
  emptyBlock("xfetch", BLOCKS.fetch, top, FETCH_W, BOTTOM + 6 - top, ["Instruction pipeline", "Read data register", "Thumb controller"], "large", 160);
  emptyBlock("xctl", CTL.x, CTL.y, CTL.w, CTL.h, ["Instruction", "decoder", "and control"], "large");
  // The inputs that interrupt or reset the CPU. Only nIRQ comes from another block.
  emptyBlock("xint", XINT.x, XINT.y, XINT.w, XINT.h, ["Interrupt controller", "outside the CPU"], "large");
  for (const { id, text, x, from } of PINS) {
    const pin = part(id, INFO[id][0]), d = line([x, from], [x, CTL.y]);
    wire(pin, d, "plain");
    hit(pin, d, 24);
    fill(pin, arrow(x, CTL.y, "d"), "plain");
    if (id === "nirq") label(pin, x + 16, 190, text, "side");
    else label(pin, x, from - 14, text, "side mid");
  }
  emptyBlock("xmem", MEM.x, MEM.y, MEM.w, MEM.h, ["Memory", "outside the CPU"], "large");
}

const circuitRoot = el("g", { class: "view circuit" }, document.getElementById("circuit"));
layer = circuitRoot;
drawSurroundings();
COLS.forEach(drawColumn);
drawGroups();
drawDecoderLines();
drawBuses();
drawPcPath();
drawStatus();
layer = null;

function render(mode, reg) {
  for (const w of circuitRoot.querySelectorAll("[data-line]")) w.classList.toggle("live", BANK_LINES[w.dataset.line][1](mode.bank));
  drawNames(reg);
}
// A close-up of a typical piece of a part. Buses and decoders use the column of register `regId`.
const BIT_SHOWN = 15;
function areaOf(id, regId) {
  const y = rowY(BIT_SHOWN), top = TOP - 170;
  const at = COLS.findIndex((r) => r.id === (COLS.some((c) => c.id === id) ? id : regId)), column = COLS[at];
  if (column.id === id) return cellAndNext(at, y, false);
  const spsr = BANKS.findIndex((b) => id === `spsr_${b.id}`);
  if (spsr > 0) return { x: psrX(spsr), y: rowY(31), w: PSR_W, h: RH };
  const bits = BITS.filter((i) => FIELD(i) === id);
  if (bits.length) return { x: PSR_X, y: rowY(Math.max(...bits)), w: CPSR_W, h: bits.length * RH };
  if (BLOCKS[id.slice(1)]) return { x: BLOCKS[id.slice(1)], y: top, w: id === "xfetch" ? FETCH_W : BLOCK_W, h: BOTTOM + 6 - top };
  switch (id) {
    case "st": return cellAndNext(at, y, false);
    case "alu": case "a": case "bb": case "regbank": return cellAndNext(at, y, true);
    case "pc": return { x: ADDR.x, y, w: CW - ADDR.x, h: RH * 2 };
    case "addr": return { x: ADDR.x, y, w: ADDR.w, h: RH };
    case "hold": return { x: HOLD.x, y, w: HOLD.w, h: RH };
    case "incr": return { x: INCR.x, y: rowY(2), w: INCR.w, h: BOTTOM + 20 - rowY(2) };  // where +2 and +4 come in
    case "pre": return { x: END + 10, y, w: 94, h: RH };
    case "load": return { x: -610, y: 845, w: 570, h: TOP - 845 };
    case "sel": return { x: column.x - 10, y: 275, w: CW + 20, h: 600 };
    case "bank": return { x: PSR_X - 60, y: 268, w: 666, h: 380 };
    case "copy": case "nospsr": return { x: PSR_X, y: rowY(31), w: psrX(1) + PSR_W - PSR_X, h: RH };
    case "data": return { x: PIN_X - 60, y, w: 320, h: RH * 3 };
    case "apins": return { x: -970, y, w: 290, h: RH * 3 };
    case "xctl": return CTL;
    case "xmem": return MEM;
    case "xint": return XINT;
    case "nirq": case "nfiq": case "nreset": case "abort": return { x: CTL.x, y: XINT.y, w: CTL.w, h: CTL.y + 160 };
  }
  return cellAndNext(at, y, false);            // nothing selected: an example cell
}
// One cell, or that and a neighbour, so that a bus can be seen running from one to the next.
function cellAndNext(at, y, pair) {
  const first = pair ? Math.min(at, COLS.length - 2) : at, last = COLS[pair ? first + 1 : at];
  const x = COLS[first].x - (COLS[first].n === 15 ? 58 : 0);
  return { x, y, w: last.x + CW - x, h: RH };
}
// Names that stay on screen while any of their part does. Each covers an area, and is only needed
// once its own label on the map, which ends at `from`, has gone off the top.
// Parts labelled only at the bottom have a `top` instead, and wear their name there until then.
const pinned = [
  ...COLS.map((r) => ({ id: r.id, text: r.id, x: r.n === 15 ? r.x - 52 : r.x, w: r.n === 15 ? CW + 52 : CW, from: 150, to: BOTTOM })),
  ...BANKS.map((bank, b) => ({ id: b ? `spsr_${bank.id}` : "M", text: b ? `SPSR_${bank.id}` : "CPSR", x: psrX(b), w: b ? PSR_W : CPSR_W, from: TOP - 15, to: BOTTOM })),
  ...[["xmul", "Multiplier"], ["xalu", "ALU"], ["xshift", "Barrel shifter"], ["xwrite", "Write data register"], ["xfetch", "Instruction pipeline"]]
    .map(([id, text]) => ({ id, text, x: BLOCKS[id.slice(1)], w: id === "xfetch" ? FETCH_W : BLOCK_W, from: TOP - 60, to: BOTTOM })),
  { id: "hold", text: "Latch", x: HOLD.x, w: HOLD.w, top: TOP - 30, to: BOTTOM },
  { id: "addr", text: "Address register", x: ADDR.x, w: ADDR.w, top: TOP - 30, to: BOTTOM },
  { id: "incr", text: "Incrementer", x: INCR.x, w: INCR.w, top: TOP - 30, to: BOTTOM },
];
// Names for rows, kept at the left edge in the same way.
const pinnedRows = [
  ...BANDS.map(({ name, y }) => ({ text: name, y: y + 88, x: -480, to: END })),
  ...BITS.map((bit) => ({ text: `bit ${bit}`, y: rowY(bit) + RH / 2, x: ADDR.x - 126, to: psrX(5) + PSR_W })),
];
// What the logic view needs to draw every part in the same place.
const geometry = { COLS, CW, RH, END, TOP, BOTTOM, rowY, ALU, ABUS, BBUS, INC, NODE, FEED, DATA, MODE_Y, BANDS,
  ADDR, INCR, BLOCKS, BLOCK_W, FETCH_W, CTL, MEM, XINT, PINS, PSR_X, CPSR_W, PSR_W, psrX, addressX, dataX, bankPath, CPSR_LINKS };
return { bounds: BOUNDS, info: INFO, render, areaOf, pinned, pinnedRows, geometry };
})();
