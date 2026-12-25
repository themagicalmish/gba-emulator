// The logic view: the same CPU as a block diagram, one box per part and one line per bus.
// It is drawn on the circuit's own layout, so every part covers its own circuit. Buses run
// exactly along one of their 32 wires. Sources are in data.js.
"use strict";

const LOGIC = (() => {
// ------------------------------------------------------------------ geometry

const { COLS, CW, RH, END, TOP, BOTTOM, rowY, ALU, ABUS, BBUS, INC, NODE, FEED, DATA, MODE_Y, BANDS,
  ADDR, INCR, BLOCKS, BLOCK_W, FETCH_W, CTL, MEM, XINT, PINS, PSR_X, CPSR_W, PSR_W, psrX, addressX, dataX, bankPath } = CIRCUIT.geometry;
const FOOT = rowY(7);                          // the boxes stop here, and the buses run underneath
const HEAD = TOP - 170;                        // top of the blocks beside the registers
const WR = rowY(6) + ALU, RA = rowY(4) + ABUS, RB = rowY(2) + BBUS;  // one wire of each bus
const tap = { wr: 28, ra: 91, rb: 109, sel: 14, md: 46 };            // where a column meets each wire
const SEL = { x: -150, y: 282, w: END + 164, h: 560 };
const MODE_LINE = MODE_Y + 42;
const PC_OUT = rowY(24) + BBUS, PC_IN = rowY(15) + INC;
const INCR_BOX = { x: INCR.x, y: rowY(20), w: INCR.w, h: RH * 11 };
const ADDR_R = ADDR.x + ADDR.w;
const boxX = (r) => (r.n === 15 ? r.x - 52 : r.x + 5);
const ALU_OUT = BLOCKS.alu + 140, SHIFT_OUT = rowY(20) + 54, INCR_IN = rowY(12) + FEED;

// ------------------------------------------------------------------- helpers

const root = el("g", { class: "view logic" }, document.getElementById("logic"));
const HEAD_SIZE = 34;
const lines = (g, points, cls) => { const d = line(...points); wire(g, d, cls); hit(g, d, 40); };
const heads = (g, cls, ...list) => fill(g, list.map(([x, y, dir]) => arrow(x, y, dir, HEAD_SIZE)).join(""), cls);
const joints = (g, cls, ...list) => fill(g, list.map(([x, y]) => dot(x, y, 10)).join(""), cls);
const box = (g, x, y, w, h, cls = "") => el("rect", { x, y, width: w, height: h, rx: 6, class: `box ${cls}` }, g);
// Text running up the page, for tall boxes.
const upright = (g, x, y, text, cls = "") => label(g, 0, 0, text, `mid ${cls}`).setAttribute("transform", `translate(${x} ${y}) rotate(-90)`);
// A block whose contents are not drawn yet.
function block(id, { x, y, w, h }, names, tall = false) {
  const g = part(id, INFO[id][0]), rows = [...names, "not covered yet"], step = tall ? 70 : 76;
  g.classList.add("empty");
  box(g, x, y, w, h);
  rows.forEach((text, i) => {
    const cls = i < names.length ? "" : "note", off = (i - (rows.length - 1) / 2) * step + 20;
    if (tall) upright(g, x + w / 2 + off, y + h / 2, text, cls);
    else label(g, x + w / 2, y + h / 2 + off, text, `mid ${cls}`);
  });
}

// ------------------------------------------------------------------- drawing

function drawBlocks() {
  const g = part("regbank", "Register bank");
  el("path", { d: bankPath, class: "bankbox" }, g);
  hit(g, bankPath, 40);
  label(g, -480, -30, "Register bank", "title");
  label(g, PSR_X - 405, 340, "Status", "title");
  label(g, PSR_X - 405, 420, "registers", "title");
  const tall = (x, w) => ({ x, y: HEAD, w, h: FOOT - HEAD });
  block("xmul", tall(BLOCKS.mul, BLOCK_W), ["Multiplier"], true);
  block("xalu", tall(BLOCKS.alu, BLOCK_W), ["ALU"], true);
  block("xshift", tall(BLOCKS.shift, BLOCK_W), ["Barrel shifter"], true);
  block("xwrite", tall(BLOCKS.write, BLOCK_W), ["Write data register"], true);
  block("xfetch", tall(BLOCKS.fetch, FETCH_W), ["Instruction pipeline", "Read data register", "Thumb controller"], true);
  block("xctl", CTL, ["Instruction decoder", "and control"]);
  block("xmem", MEM, ["Memory, outside the CPU"]);
  const x = part("xint", INFO.xint[0]);
  x.classList.add("empty");
  box(x, XINT.x, XINT.y, XINT.w, XINT.h);
  label(x, XINT.x + XINT.w / 2, XINT.y + 72, "Interrupt", "mid");
  label(x, XINT.x + XINT.w / 2, XINT.y + 136, "controller", "mid");
}

function drawSelect() {
  const g = part("sel", "Register select"), y = SEL.y + SEL.h / 2;
  box(g, SEL.x, SEL.y, SEL.w, SEL.h);
  label(g, SEL.x + SEL.w / 2, y, "Register select", "mid title");
  label(g, SEL.x + SEL.w / 2, y + 80, "connects the registers an instruction names to the buses", "mid note");
  const numbers = part("sel", "Register numbers", { also: "xctl", tab: -1 });
  lines(numbers, [[CTL.x + CTL.w, y], [SEL.x, y]], "plain ctl");
  heads(numbers, "plain", [SEL.x, y, "r"]);
  label(g, -325, y - 80, "register", "mid note");
  label(g, -325, y - 30, "numbers", "mid note");
  for (const r of COLS) {
    wire(g, line([r.x + tap.sel, SEL.y + SEL.h], [r.x + tap.sel, TOP]), "plain ctl");
    heads(g, "plain", [r.x + tap.sel, TOP, "d"]);
  }
}

function drawBankSelect() {
  const g = part("bank", "Bank select"), out = PSR_X + 250;
  const banked = COLS.filter((r) => r.n >= 8 && r.n <= 14);
  box(g, PSR_X - 4, 268, 606, 380);
  label(g, PSR_X + 299, 478, "Mode decoder", "mid");
  lines(g, [[PSR_X, rowY(2) + FEED], [PSR_X - 32, rowY(2) + FEED], [PSR_X - 32, 458], [PSR_X - 4, 458]], "md ctl");
  heads(g, "md", [PSR_X - 4, 458, "r"]);
  lines(g, [[out, 268], [out, MODE_LINE], [banked[0].x + tap.md, MODE_LINE]], "md ctl");
  for (const r of banked) {
    const drop = el("g", { "data-column": r.id }, g);
    wire(drop, line([r.x + tap.md, MODE_LINE], [r.x + tap.md, SEL.y]), "md ctl");
    heads(drop, "md", [r.x + tap.md, SEL.y, "d"]);
  }
  label(g, END + 170, MODE_LINE - 22, "bank select, from the mode bits", "note");
}

function drawBuses() {
  const { mul, alu: xalu, shift, write, fetch } = BLOCKS;
  const bus = (id, name, also, cls, y, from, to) => {
    const g = part(id, name, { also, tab: -1 });
    lines(g, [[from, y], [to, y]], cls);
    return g;
  };
  const alu = bus("alu", "ALU bus", "xalu", "wr", WR, ADDR_R, ALU_OUT);
  lines(alu, [[ALU_OUT, FOOT], [ALU_OUT, WR]], "wr");
  heads(alu, "wr", [ADDR_R, WR, "l"]);
  const a = bus("a", "A bus", "xalu xmul", "ra", RA, COLS[0].x + tap.ra, xalu + 40);
  const b = bus("bb", "B bus", "xshift xmul xwrite xfetch", "rb", RB, COLS[0].x + tap.rb, fetch + 60);
  for (const r of COLS) {
    // One group per register, so that the ones this mode cannot reach fade with their register.
    const [w, ra, rb] = [alu, a, b].map((g) => el("g", { "data-column": r.id }, g));
    lines(w, [[r.x + tap.wr, WR], [r.x + tap.wr, FOOT]], "wr");
    heads(w, "wr", [r.x + tap.wr, FOOT, "u"]);
    joints(w, "wr", [r.x + tap.wr, WR]);
    lines(ra, [[r.x + tap.ra, FOOT], [r.x + tap.ra, RA]], "ra");
    lines(rb, [[r.x + tap.rb, FOOT], [r.x + tap.rb, RB]], "rb");
    if (r.n !== 15) { joints(ra, "ra", [r.x + tap.ra, RA]); joints(rb, "rb", [r.x + tap.rb, RB]); }
  }
  for (const [g, cls, y, xs] of [[a, "ra", RA, [mul + 60, xalu + 40]], [b, "rb", RB, [mul + 130, shift + 130, write + 95]]]) {
    for (const x of xs) {
      lines(g, [[x, y], [x, FOOT]], cls);
      heads(g, cls, [x, FOOT, "u"]);
      if (x !== xalu + 40) joints(g, cls, [x, y]);
    }
  }
  // Loaded data and constants join the B bus from the pipeline block.
  lines(b, [[fetch + 60, FOOT], [fetch + 60, RB]], "rb");
  heads(b, "rb", [fetch + 60, RB, "d"]);
  // Just outside the bank, where nothing crosses them.
  for (const [g, y, cls, text] of [[alu, WR, "wr", "ALU"], [a, RA, "ra", "A"], [b, RB, "rb", "B"]]) label(g, END + 122, y - 14, text, `buslabel ${cls}`);

  // The shifter's result goes on to the ALU.
  const y = SHIFT_OUT, shifted = part("xshift", "Shifter to ALU", { also: "xalu", tab: -1 });
  lines(shifted, [[shift, y], [xalu + BLOCK_W, y]], "plain shifted");
  heads(shifted, "plain shifted", [xalu + BLOCK_W, y, "l"]);

  const data = part("data", "Data pins", { also: "xwrite xfetch xmem", tab: -1 }), foot = rowY(0) + DATA;
  lines(data, [[write + 130, FOOT], [write + 130, foot], [dataX(0), foot], [dataX(0), MEM.y]], "plain");
  lines(data, [[fetch + 130, foot], [fetch + 130, FOOT]], "plain");
  joints(data, "plain", [fetch + 130, foot]);
  heads(data, "plain", [fetch + 130, FOOT, "u"], [dataX(0), MEM.y, "d"], [dataX(0), MEM.y - 80, "u"]);
  label(data, dataX(0) - 30, MEM.y - 34, "data", "end");

  const instr = part("xfetch", "Instructions to the decoder", { also: "xctl", tab: -1 }), under = BOTTOM + 530, up = -1280;
  lines(instr, [[fetch + 195, FOOT], [fetch + 195, under], [up, under], [up, CTL.y + CTL.h]], "plain");
  heads(instr, "plain", [up, CTL.y + CTL.h, "u"]);
  label(instr, 900, under - 18, "instructions", "note");
}

function drawAddress() {
  const pc = part("pc", "PC path", { also: "addr incr", tab: -1 }), edge = boxX(COLS[0]);
  lines(pc, [[edge, PC_OUT], [ADDR_R, PC_OUT]], "pc");
  lines(pc, [[INCR_BOX.x + INCR_BOX.w, PC_IN], [edge, PC_IN]], "pc");
  lines(pc, [[-100, PC_IN], [-100, rowY(21) + INC], [ADDR_R, rowY(21) + INC]], "pc");
  joints(pc, "pc", [-100, PC_IN]);
  heads(pc, "pc", [ADDR_R, PC_OUT, "l"], [edge, PC_IN, "r"], [ADDR_R, rowY(21) + INC, "l"]);
  label(pc, -365, PC_OUT - 20, "PC bus", "pc note");

  const addr = part("addr", "Address register");
  box(addr, ADDR.x, TOP, ADDR.w, BOTTOM - TOP);
  upright(addr, ADDR.x + ADDR.w / 2 + 20, (TOP + BOTTOM) / 2, "Address register");
  const incr = part("incr", "Address incrementer");
  box(incr, INCR_BOX.x, INCR_BOX.y, INCR_BOX.w, INCR_BOX.h);
  upright(incr, INCR.x + INCR.w / 2 - 14, INCR_BOX.y + INCR_BOX.h / 2, "Address");
  upright(incr, INCR.x + INCR.w / 2 + 56, INCR_BOX.y + INCR_BOX.h / 2, "incrementer");
  // The step that closes the loop: the current address goes into the incrementer.
  lines(pc, [[ADDR_R, INCR_IN], [INCR_BOX.x, INCR_IN]], "plain loop");
  heads(pc, "plain loop", [INCR_BOX.x, INCR_IN, "r"]);

  const pins = part("apins", "Address pins", { also: "addr xmem", tab: -1 }), x = addressX(15), at = rowY(15) + NODE;
  lines(pins, [[ADDR.x, at], [x, at], [x, MEM.y]], "plain");
  heads(pins, "plain", [x, MEM.y, "d"]);
  label(pins, x + 30, MEM.y - 34, "addresses");
}

function drawRegisters() {
  for (const r of COLS) {
    const g = part(r.id, r.id + (ALIAS[r.n] || "")), x = boxX(r);
    g.classList.add("reg");
    box(g, x, TOP, r.x + CW - 2 - x, FOOT - TOP);
    upright(g, (x + r.x + CW - 2) / 2 + 21, (TOP + FOOT) / 2, r.id + (ALIAS[r.n] || ""), "mono");
  }
  for (const [n, m, text] of [[14, 14, "Link registers"], [13, 13, "Stack pointers"], [12, 8, "r8 to r12, with a second set for FIQ"], [7, 0, "Low registers"]]) {
    const x0 = COLS.find((r) => r.n === n).x + 8, x1 = COLS.findLast((r) => r.n === m).x + CW - 8;
    wire(root, line([x0, 122], [x0, 104], [x1, 104], [x1, 122]), "plain");
    label(root, (x0 + x1) / 2, 78, text, "mid");
  }
}

const BIT_NAMES = { 31: "N", 30: "Z", 29: "C", 28: "V", 7: "I", 6: "F", 5: "T" };

function drawStatus() {
  const copy = part("copy", "Saving the CPSR", { also: BANKS.slice(1).map((b) => `spsr_${b.id}`).join(" ") }), y = rowY(2) + 10, foot = rowY(4);
  lines(copy, [[PSR_X + CPSR_W, y], [psrX(5) + PSR_W / 2, y]], "plain");
  heads(copy, "plain", [PSR_X + CPSR_W, y, "l"]);
  BANKS.forEach((bank, b) => {
    if (!b) return;
    const x = psrX(b) + PSR_W / 2;
    lines(copy, [[x, y], [x, foot]], "plain");
    heads(copy, "plain", [x, foot, "u"]);
    if (b < 5) joints(copy, "plain", [x, y]);
    if (b === 1) label(copy, x - 40, y + 70, "the whole CPSR", "note");
    const g = part(`spsr_${bank.id}`, `SPSR_${bank.id}`);
    g.classList.add("spsr");
    g.dataset.bank = b;
    box(g, psrX(b) + 6, TOP, PSR_W - 12, foot - TOP);
    upright(g, x + 21, (TOP + foot) / 2, `SPSR_${bank.id}`, "mono");
  });

  label(root, PSR_X + CPSR_W / 2, TOP - 24, "CPSR", "mono mid");
  const field = (id, hi, lo) => {
    const g = part(id, INFO[id][0]);
    box(g, PSR_X + 2, rowY(hi) + 1, CPSR_W - 4, (hi - lo + 1) * RH - 2, id === "R" ? "ghost" : "");
    if (id === "R") return upright(g, PSR_X + CPSR_W / 2 + 16, (rowY(hi) + rowY(lo) + RH) / 2, "reserved", "note");
    for (let bit = hi; bit >= lo; bit--) {
      if (bit < hi) el("path", { d: line([PSR_X + 2, rowY(bit)], [PSR_X + CPSR_W - 2, rowY(bit)]), class: "tick" }, g);
      const t = label(g, PSR_X + CPSR_W / 2, rowY(bit) + 49, BIT_NAMES[bit] || "", `mono mid bit ${id === "M" ? "mbit" : ""}`);
      if (id === "M") t.dataset.bit = bit;
    }
  };
  for (const bit of [31, 30, 29, 28]) field(BIT_NAMES[bit], bit, bit);
  field("R", 27, 8);
  for (const bit of [7, 6, 5]) field(BIT_NAMES[bit], bit, bit);
  field("M", 4, 0);

  // New flags come over the top of the blocks. The rest runs underneath, to and from control.
  const over = HEAD - 70, FLAGS = [31, 30, 29, 28];
  const link = (id, name, also) => part(id, name, { also, tab: -1 });
  const fromAlu = link("xalu", "New flags", "xshift N Z C V"), bar = PSR_X - 70;
  lines(fromAlu, [[BLOCKS.alu + 95, HEAD], [BLOCKS.alu + 95, over], [bar, over], [bar, rowY(28) + 20]], "plain");
  for (const bit of FLAGS) {
    lines(fromAlu, [[bar, rowY(bit) + 20], [PSR_X, rowY(bit) + 20]], "plain");
    heads(fromAlu, "plain", [PSR_X, rowY(bit) + 20, "r"]);
  }
  const carry = link("xshift", "New C flag, from the shifter", "xalu C");
  lines(carry, [[BLOCKS.shift + 95, HEAD], [BLOCKS.shift + 95, over]], "plain");
  joints(carry, "plain", [BLOCKS.shift + 95, over]);
  label(fromAlu, BLOCKS.shift + 140, over - 18, "new flags (C can be from the shifter)", "note");

  const cy = CTL.y + CTL.h;
  // Lines from some CPSR bits down and round to control. Each bit joins the line at x.
  const toControl = (id, name, also, bits, x, under, up) => {
    const g = link(id, name, also);
    lines(g, [[PSR_X - x, rowY(bits[0]) + FEED], [PSR_X - x, BOTTOM + under], [up, BOTTOM + under], [up, cy]], "plain ctl");
    for (const bit of bits) lines(g, [[PSR_X, rowY(bit) + FEED], [PSR_X - x, rowY(bit) + FEED]], "plain ctl");
    if (bits.length > 1) joints(g, "plain", ...bits.slice(1).map((bit) => [PSR_X - x, rowY(bit) + FEED]));
    heads(g, "plain", [up, cy, "u"]);
    label(g, 900, BOTTOM + under - 16, name, "note");
  };
  toControl("xctl", "flags, for conditions", "N Z C V", FLAGS, 210, 400, -1130);
  toControl("xctl", "I and F: interrupts off", "I F", [7, 6], 165, 320, -1080);
  toControl("xctl", "T: ARM or THUMB", "T", [5], 120, 240, -1030);
  const fresh = link("xctl", "New I, F, T and mode bits", "I F T M"), enter = rowY(5) + 30;
  lines(fresh, [[-980, cy], [-980, BOTTOM + 160], [PSR_X - 75, BOTTOM + 160], [PSR_X - 75, enter], [PSR_X, enter]], "plain ctl");
  heads(fresh, "plain", [PSR_X, enter, "r"]);
  label(fresh, 900, BOTTOM + 144, "new I, F, T and mode bits, from control", "note");

  for (const { id, text, x, from } of PINS) {
    const pin = part(id, INFO[id][0], { also: id === "nirq" ? "xint xctl" : "xctl" });
    lines(pin, [[x, from], [x, CTL.y]], "plain");
    heads(pin, "plain", [x, CTL.y, "d"]);
    if (id === "nirq") label(pin, x + 24, 196, text, "note");
    else label(pin, x, from - 16, text, "mid note small");
  }
}

// Light up everything connected to one register.
let overlay;
function drawPath(r) {
  const { x, n } = r, p = (points, cls) => el("path", { d: line(...points), class: `path ${cls}` }, overlay);
  const { alu: xalu, shift } = BLOCKS;
  p([[ALU_OUT, FOOT], [ALU_OUT, WR], [x + tap.wr, WR], [x + tap.wr, FOOT]], "wr");
  p([[x + tap.ra, FOOT], [x + tap.ra, RA], [xalu + 40, RA], [xalu + 40, FOOT]], "ra");
  p([[x + tap.rb, FOOT], [x + tap.rb, RB], [shift + 130, RB], [shift + 130, FOOT]], "rb");
  p([[shift, SHIFT_OUT], [xalu + BLOCK_W, SHIFT_OUT]], "rb");
  p([[x + tap.sel, SEL.y + SEL.h], [x + tap.sel, TOP]], "st ctl");
  if (n >= 8 && n <= 14) p([[PSR_X + 250, 268], [PSR_X + 250, MODE_LINE], [x + tap.md, MODE_LINE], [x + tap.md, SEL.y]], "md ctl");
  if (n === 15) {
    p([[boxX(r), PC_OUT], [ADDR_R, PC_OUT]], "pc");
    p([[INCR_BOX.x + INCR_BOX.w, PC_IN], [boxX(r), PC_IN]], "pc");
    p([[ADDR_R, INCR_IN], [INCR_BOX.x, INCR_IN]], "pc");
  }
}

layer = root;
drawBlocks();
drawSelect();
drawBankSelect();
drawBuses();
drawAddress();
overlay = el("g");
drawRegisters();
drawStatus();
layer = null;

function render(mode, reg) {
  for (const g of root.querySelectorAll("[data-column]")) {
    const r = COLS.find((c) => c.id === g.dataset.column);
    g.classList.toggle("off", bankFor(r.n, mode.bank) !== r.b);
  }
  overlay.replaceChildren();
  if (reg) drawPath(reg);
}
return { info: { ...INFO, ...LOGIC_INFO }, render };
})();
