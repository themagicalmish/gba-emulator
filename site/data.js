// The ARM7TDMI register bank: facts, explanations and drawing helpers shared by both views.
// circuit.js draws it down to the transistors, logic.js as a block diagram, and main.js
// handles selection, modes and zooming.
//
// Sources
//   "TRM":  ARM7TDMI Technical Reference Manual, ARM DDI 0210C. Which buses reach the
//           bank (Figure 1-3), banking (2.6), status registers (2.7), exceptions (2.8).
//   "Furber slides": Milenkovic's lecture slides on ARM organisation. Two-phase clocking and
//           precharge (slides 19 and 20), register cell circuit (slide 34, ARM2) and register
//           bank floorplan (slide 35).
//   "ARM cell slides": a second lecture deck. The weak feedback inverter, and the cell's use
//           "up to ARM6" (slides 18 and 19).
//   "ARM1 die": Ken Shirriff's reverse engineering of the ARM1, which has the same cell.
//   "ARM1 bank", "ARM1 address bus": Dave Mugridge's ARM1 schematics. Decoder enables and
//           clock phases, r15's extra connections, and the latch before the incrementer.
//   "ARM6 model": Fox's formal model of the ARM6, the closest published description of how
//           the status registers connect (6.1.4 to 6.1.6).
//   GBATEK.
// ARM has not published the ARM7TDMI's own cell, so the cells here are the ARM1/ARM2 one. The
// slides only claim it up to the ARM6, so the real one may differ. r15's extra connections, the
// clock phases and the decoder enables follow the ARM1 too. Everything in a dashed outline is a
// typical circuit that does the documented job, not ARM's. The columns are grouped by number as
// on the ARM1, but the order within each group is a guess.
"use strict";

const LINKS = {
  "TRM": ["ARM7TDMI manual", "https://developer.arm.com/documentation/ddi0210/c"],
  "GBATEK": ["GBATEK", "https://rust-console.github.io/gbatek-gbaonly/"],
  "ARM1 die": ["ARM1 die analysis", "https://www.righto.com/2015/12/reverse-engineering-arm1-ancestor-of.html"],
  "Furber slides": ["ARM organisation slides", "http://www.ece.uah.edu/~milenka/cpe626-02S/lectures/cpe626-ARMorganization.pdf"],
  "ARM cell slides": ["ARM cell slides", "https://www.slideshare.net/slideshow/arm-organization-and-implementation/244143200"],
  "ARM1 bank": ["ARM1 register bank schematics", "https://daveshacks.blogspot.com/2015/12/inside-armv1-register-bank.html"],
  "ARM1 address bus": ["ARM1 address bus schematics", "https://daveshacks.blogspot.com/2016/01/inside-armv1-read-bus-b-alu-output-bus.html"],
  "ARM6 model": ["ARM6 formal model", "https://www.cl.cam.ac.uk/techreports/UCAM-CL-TR-548.pdf"],
};

// ------------------------------------------------------------------ hardware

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

// -------------------------------------------------------------- explanations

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

const CELL_SOURCE = "Furber slides 34 and 35, ARM1 die. An ARM1 and ARM2 cell: the ARM7TDMI's is unpublished and may differ";
const INFO = {
  st: ["Storage", "Two inverters in a loop hold one bit: each one's output keeps the other in place. The upper one is weak, so a write can overpower it. Zoom in to see the transistors. The bank has 992 of these loops, 32 for each of its 31 registers. The address register, latch and status registers use loops too, but those are stand-ins.", "ARM cell slides 18 and 19, " + CELL_SOURCE],
  alu: ["Write: the ALU bus", "One wire per bit, running past every register. A write line switches on one column's 32 write transistors, and those cells take the value on the bus. The bus also feeds the address register, for loads, stores and branches.", `TRM Figure 1-3, ${CELL_SOURCE}`],
  a: ["Read: the A bus", "Carries the first register an instruction reads to the ALU or multiplier. The wires are charged high in phase 2. In phase 1, each cell in the chosen column either pulls its wire low or leaves it. Cells are read from the inverted side of the loop, so the wire carries the opposite of the stored bit.", `TRM Figure 1-3, ${CELL_SOURCE}`],
  bb: ["Read: the B bus", "Carries the second register an instruction reads to the barrel shifter, multiplier or write data register. It has its own transistor in every cell, which is why two registers can be read at once. Loaded data and constants inside instructions also use this bus, but come from the pipeline and read data block.", `TRM Figure 1-3, ${CELL_SOURCE}`],
  pc: ["PC path", "r15 has two extra connections per bit. An inverter drives the PC bus, which leads to the address register. It is needed because the cell is read from its inverted side. A transistor takes the next address from the incrementer bus, so the PC can move on while the ALU bus is busy with something else.", "TRM Figure 1-3 for the buses. ARM1 address bus for the circuit, which may differ on the ARM7TDMI"],
  addr: ["Address register", "Holds the address on the CPU's address pins. Three transistors per bit choose what to load, in phase 2: the ALU bus, the PC or the next address. It is separate from r15 because loads and stores need to put a data address there. The ARM1 and ARM6 have a fourth input, for exception addresses, which ARM's diagram of this CPU does not show.", "TRM Figure 1-3 for the connections, ARM1 address bus, ARM6 model 6.1.2. The circuit is a typical one, not ARM's"],
  incr: ["Address incrementer", "Works out the next address: 4 bytes on in ARM state, 2 in THUMB state. Each bit flips if a carry arrives from below, and passes the carry on if it was already 1. The +2 enters at bit 1 and the +4 at bit 2.", "TRM Figure 1-3 for the connections. The circuit is a typical one, not ARM's, and a real one may use a faster carry"],
  hold: ["Incrementer input latch", "Holds the current address steady while the next one is worked out. It is open in phase 1, and the address register loads in phase 2. Without it, each new address would run straight back through the incrementer and the count would never settle.", "ARM1 address bus, Furber slide 19. The circuit is a typical one, not ARM's"],
  load: ["Load control", "Control picks where the next address comes from, and whether r15 takes it too. Each gate lets that through only in phase 2. ARM's manual agrees that the address pins change in phase 2.", "TRM Figure 7-22 for the timing, ARM1 address bus. The gates are typical ones, not ARM's"],
  sel: ["Decoders", "Each column has two gates for each of write, read A and read B. The first connects to the four bits of a register number, or their opposites, so it only switches on for its own number, and for its own mode if banked. Turning off the enable wire selects no register, so CMP writes nothing. The second gate waits for the clock: phase 1 to read, phase 2 to write.", "Furber slide 35 for the position, ARM1 bank for the enables and clock phases. The gates do the same job as the ARM1's but are not its exact ones"],
  bank: ["Mode", "The five mode bits in the CPSR are decoded into one line per bank, and the banked columns need theirs to be on. This is why r13 can mean six different columns. Change the mode at the top to see which columns can be reached.", "TRM 2.6.1, 2.7.2. The gates are typical ones, not ARM's"],
  pre: ["Precharge", "Charges every A and B bus wire high in phase 2, so in phase 1 a cell only ever has to pull a wire low. One transistor per wire connects it to power, marked +. The reads are off in phase 2, so the two never fight.", "Furber slide 20. The circuit is a typical one, not ARM's"],
  copy: ["Saving the CPSR", "On an exception the CPU copies the CPSR into the new mode's SPSR, and returning copies it back. The ARM6 is described differently: new values come through one selector, and a status register can be read onto the A bus, which is how MRS works. That route, and the timing of the save, restore and write lines, are not drawn.", "TRM 2.8.2, 2.8.3, ARM6 model 6.1.5 and 6.1.6. The circuit is a typical one, not ARM's"],
  regbank: ["Register bank", "The hardware that holds all 37 registers, with the wiring that picks between them. A program only sees part of it at a time, the ARM-state register set: r0 to r15, the CPSR and, in most modes, one SPSR. The columns are grouped by number as on the ARM1. The order within each group is a guess.", "TRM 2.6, Figure 1-3, ARM1 bank"],
  xalu: ["ALU (not covered yet)", "Does the arithmetic and logic. Takes one value from the A bus and one from the barrel shifter, sends the result back to the registers on the ALU bus, and updates the flags.", "TRM Figure 1-3"],
  xshift: ["Barrel shifter (not covered yet)", "Can shift the value on the B bus before it reaches the ALU. The last bit shifted out can become the C flag.", "TRM Figure 1-3"],
  xmul: ["Multiplier (not covered yet)", "Takes its values from the A and B buses. The way its result gets back is not drawn yet.", "TRM Figure 1-3"],
  xwrite: ["Write data register (not covered yet)", "Holds a value from the B bus on its way out to memory through the data pins, for store instructions.", "TRM Figure 1-3"],
  xfetch: ["Instruction pipeline, read data register and Thumb controller (not covered yet)", "Where everything from memory enters the CPU. Instructions wait here for their turn and then go to the decoder. Loaded data, and constants inside instructions, go onto the B bus. The Thumb controller handles 16-bit THUMB instructions. ARM draws all three as one box, so this map does too.", "TRM Figure 1-3, 1.1.1. One wire per instruction bit to the decoder is an assumption"],
  data: ["Data pins: D[31:0]", "The CPU's 32 connections to memory for instructions and data. They work in both directions: the write data register drives them for a store, and the pipeline and read data block takes what arrives for a fetch or a load.", "TRM Figure 1-3"],
  apins: ["Address pins: A[31:0]", "The CPU's 32 address connections to memory. The address register drives them, for instructions as well as data. They only go one way: the CPU always chooses the address.", "TRM Figure 1-3"],
  xmem: ["Memory (not covered yet)", "Outside the CPU. The CPU sends an address, and memory takes or returns the data. On the GBA this is several separate memories and the hardware registers, and some only connect to 16 of the data wires. They are one box for now. The signals for read or write, size and waiting are not drawn yet.", "TRM Figure 1-3 for the pins, GBATEK"],
  nirq: ["Interrupt input: nIRQ", "How a normal interrupt reaches the CPU. The n means it is active when low. If the I bit in the CPSR allows it, the CPU finishes its current instruction and enters IRQ mode.", "TRM 2.8, Figure 1-3, GBATEK"],
  nfiq: ["Fast interrupt input: nFIQ", "Works like nIRQ, but has higher priority, its own F bit and more banked registers. A normal GBA ties this wire to power, so the hardware never triggers it.", "TRM 2.8, Figure 1-3, GBATEK"],
  nreset: ["Reset input: nRESET", "Starts the CPU from a known point. When it is released, the CPU enters Supervisor mode with interrupts off and starts running from address 0, which is the BIOS on the GBA.", "TRM 2.8, Figure 1-3, GBATEK"],
  abort: ["Abort input: ABORT", "Lets a memory system say that an access failed, which sends the CPU to Abort mode. It is meant for systems with virtual memory, which the GBA does not have.", "TRM 3.6.2, Figure 1-3, GBATEK"],
  xint: ["Interrupt controller (not covered yet)", "Outside the CPU. Collects interrupts from the GBA's other hardware, such as the screen, timers, DMA and buttons, and combines them into the one nIRQ wire. Games choose which ones are allowed through using the IE and IME hardware registers, and IF shows which are waiting.", "GBATEK"],
  xctl: ["Instruction decoder and control (not covered yet)", "Works out what each instruction needs and sends the register numbers to the bank. It uses the flags to decide whether an instruction runs, T to choose ARM or THUMB, and I and F to decide whether to accept interrupts. Its control signals to the other blocks are not drawn yet, and the debug hardware is left out of this map.", "TRM Figure 1-3, 2.7"],
  N: ["CPSR bit 31: N", "Negative. A copy of the top bit of the result.", "TRM 2.7.1, GBATEK"],
  Z: ["CPSR bit 30: Z", "Zero. Set when the result was 0.", "TRM 2.7.1, GBATEK"],
  C: ["CPSR bit 29: C", "Carry. For additions, 1 means a carry out. For subtractions and compares, 1 means no borrow. For shifts, the last bit shifted out.", "TRM 2.7.1, GBATEK"],
  V: ["CPSR bit 28: V", "Overflow. Set when a signed result did not fit in 32 bits.", "TRM 2.7.1, GBATEK"],
  R: ["CPSR bits 27 to 8", "Reserved. Unused on this CPU, and programs must leave them unchanged.", "TRM 2.7.3"],
  I: ["CPSR bit 7: I", "1 disables normal interrupts (IRQ). Programs can only change it in a privileged mode, which is any mode except User. Every exception sets it.", "TRM 2.7.2, Table 2-4"],
  F: ["CPSR bit 6: F", "1 disables fast interrupts (FIQ). Programs can only change it in a privileged mode. Reset and FIQ set it.", "TRM 2.7.2, Table 2-4"],
  T: ["CPSR bit 5: T", "0 is ARM state, 1 is THUMB state. Programs change it with BX. Every exception clears it, and returning puts the old value back. Writing it with MSR is unpredictable.", "TRM 2.7.2, 2.8.2, 2.8.3"],
  M: ["CPSR bits 4 to 0: mode", "Selects the CPU mode, and so which bank of registers is connected. Programs can only change it in a privileged mode. Try the modes at the top.", "TRM 2.7.2, Table 2-2"],
};
for (const bank of BANKS.slice(1)) {
  INFO[`spsr_${bank.id}`] = [`SPSR_${bank.id}`,
    `Holds the CPSR from before the CPU entered ${bank.name} mode, so the flags, state and mode can be put back afterwards. User and System modes have no SPSR.`,
    "TRM 2.6.1, 2.8.2"];
}
// Shorter versions for the logic view, which does not show transistors.
const LOGIC_INFO = {
  alu: ["Write: the ALU bus", "Carries results into the bank. Loaded data comes this way too, after passing through the B bus, shifter and ALU. It also feeds the address register, for loads, stores and branches.", "TRM Figure 1-3"],
  a: ["Read: the A bus", "Carries the first register an instruction reads to the ALU, or to the multiplier.", "TRM 6.5, Figure 1-3"],
  bb: ["Read: the B bus", "Carries the second register an instruction reads to the barrel shifter, multiplier or write data register. Constants inside instructions and loaded data also use this bus, but do not come from the bank.", "TRM 6.5, Figure 1-3"],
  pc: ["PC path", "The PC bus carries r15 to the address register, which drives the address pins. The incrementer bus brings the next address back to r15 and to the address register, so fetching can continue while the ALU does other work.", "TRM Figure 1-3, 6.5"],
  sel: ["Register select", "Turns the register numbers in an instruction into signals that connect the right rows to the buses. Drawn once here, but writing, reading to A and reading to B each have their own. The circuit view shows all three.", "Logical model, not published in the TRM"],
};

// How the selected part of the logic view relates to the circuit beside it.
const COMPARE = {
  st: "Each register in the logic view holds 32 of these loops, one per bit.",
  alu: "The one ALU bus line in the logic view is 32 wires, one per bit.",
  a: "The one A bus line in the logic view is 32 wires, one per bit.",
  bb: "The one B bus line in the logic view is 32 wires, one per bit.",
  pc: "Each PC path line in the logic view is 32 wires, one per bit.",
  addr: "The one box in the logic view is 32 rows like this, one per bit.",
  incr: "The one box in the logic view is 32 rows like this, one per bit.",
  sel: "The one box in the logic view is these three decoders.",
  bank: "The one dashed line in the logic view is seven wires, from this decoder.",
  copy: "The arrows in the logic view are 24 wires: save and restore, for 12 bits.",
  regbank: "The same 37 registers. Rows in the logic view are columns here.",
  data: "The one data line in the logic view is 32 wires, D0 to D31.",
  apins: "The one address line in the logic view is 32 wires, A0 to A31.",
  M: "The five mode boxes in the logic view are five of these cells.",
  R: "Nothing is stored here in either view.",
};
function compare(id) {
  if (COMPARE[id]) return COMPARE[id];
  if (REGS.some((r) => r.id === id)) return `The one ${id} box in the logic view is 32 of these cells, one per bit.`;
  if (id.startsWith("spsr_")) return "The one box in the logic view is 12 of these cells, one per bit in use.";
  if ("NZCVIFT".includes(id)) return `The ${id} box in the logic view is this one cell.`;
  if (["hold", "load", "pre"].includes(id)) return "Only drawn in the circuit view.";
  if (id === "xmem" || id === "xint") return "Outside the CPU, so its circuit is not drawn.";
  if (id.startsWith("x")) return "The circuit inside this block is not drawn yet.";
  return "One wire in both views.";
}

// --------------------------------------------------------------- svg helpers

let layer = null;                              // where new shapes go: the view being drawn
function el(tag, attrs = {}, parent = layer, text) {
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
  u: `M${x - s / 2} ${y + s}L${x} ${y}L${x + s / 2} ${y + s}Z`, d: `M${x - s / 2} ${y - s}L${x} ${y}L${x + s / 2} ${y - s}Z` })[dir];
const wire = (g, d, cls) => el("path", { d, class: `w ${cls}` }, g);
const fill = (g, d, cls) => el("path", { d, class: `f ${cls}` }, g);
// A clickable part of the map. Its data-id is the entry it opens.
const part = (id, name, parent = layer) => el("g", { "data-id": id, tabindex: 0, role: "button", "aria-label": name }, parent);
const hit = (g, d, width = 7) => el("path", { d, class: "hit", "stroke-width": width }, g);
// Another part of the CPU, left empty until its section is written.
function emptyBlock(id, x, y, w, h, names, size = "", textHeight = h) {
  const g = part(id, INFO[id][0]);
  g.classList.add("empty");
  el("rect", { x, y, width: w, height: h, rx: 6, class: "box" }, g);
  const rows = [...names, "not covered yet"], step = size ? 42 : 24;
  rows.forEach((text, i) => el("text", { x: x + w / 2, y: y + textHeight / 2 + (i - (rows.length - 1) / 2) * step + step / 3,
    class: `mid ${i < names.length ? "blockname" : "blocknote"} ${size}` }, g, text));
}
