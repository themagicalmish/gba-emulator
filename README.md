# GBA Emulator

A low-level emulation project targeting the Game Boy Advance hardware.

## System Specifications
* **CPU:** ARM7TDMI (ARMv4T) @ 16.78 MHz.
* **Pipeline:** 3-stage (Fetch, Decode, Execute).
* **Resolution:** 240x160 pixels at 59.727 Hz.
* **Memory:** * 32 KB IWRAM (32-bit bus).
    * 256 KB EWRAM (16-bit bus).
    * 96 KB VRAM (16-bit bus).

## Primary Resources
* **[GBATEK](https://rust-console.github.io/gbatek-gbaonly/):** The essential hardware technical reference.
* **[ARM7TDMI Manual](https://developer.arm.com/documentation/ddi0029/latest/):** Official documentation for the CPU instruction set and pipeline behavior.
* **[Tonc](https://www.coranac.com/tonc/text/toc.htm):** Definitive guide for GBA graphics and video modes.
* **[Copetti's Architecture Study](https://www.copetti.org/writings/consoles/game-boy-advance/):** High-level overview of system interconnects.

## Documentation Index
Detailed technical documentation for this repository:
* `ARCHITECTURE.md`: High-level system topology and component breakdown.
* [`docs/hardware/arm7tdmi.md`](docs/hardware/arm7tdmi.md): How the ARM7TDMI CPU works (in progress).
* [`docs/hardware/memory-map.md`](docs/hardware/memory-map.md): Reference for the 32-bit address space and wait states.

## CPU Map
[Open the CPU map](https://themagicalmish.github.io/gba-emulator/), a zoomable map of the ARM7TDMI, with the register bank drawn as a full circuit: every bit of every register, down to the transistors. ARM has not published the ARM7TDMI's own cell circuit, so it uses the documented ARM1/ARM2 one, which may differ. Clock phases and the PC's extra connections follow the ARM1. Parts in dashed outlines are typical circuits standing in for unpublished ones. It starts as a block diagram and turns into the circuit as you zoom in. Both are drawn on the same layout, so pressing C swaps between them on the spot. The source is in `site/`. It has no build step or dependencies.

## TODO
Next up: finish the `## Modes` section in [`docs/hardware/arm7tdmi.md`](docs/hardware/arm7tdmi.md), then `## Exceptions`, before the ALU. Points to cover:
- [x] **The same register name can mean different physical registers, depending on the mode.** There are six r13s! (banked registers)
- [ ] Why: an interrupt handler needs its own stack pointer and return address, without overwriting the game's
- [x] Which registers are shared, and which have copies (37 physical registers, but a program sees 17 or 18 at a time)
- [x] What a mode is, and privileged vs unprivileged
- [ ] What the SPSR is for (the modes table mentions it, but nothing explains it)
- [ ] What happens on entering and leaving a mode, using an IRQ as the example (in `## Exceptions`)
- [ ] Which modes matter on the GBA
- [x] Move the modes table into this section

## Status
Early scaffolding: memory bus (`src/bus.rs`) and CPU register/mode state
(`src/cpu.rs`) are in place. ARM/THUMB instruction decode and execution,
the PPU, APU, DMA, and timers are not implemented yet.

## Building
Requires a Rust toolchain (`cargo build`, `cargo test`).

```sh
cargo build
cargo test
cargo run -- <bios.bin> <rom.gba>
```

A BIOS dump is required to run anything and is not included — the GBA BIOS
is copyrighted and must be sourced/dumped by the user. `.gitignore` excludes
`*.gba` and `*.bin` so ROMs and BIOS images are never committed.
