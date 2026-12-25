# Agent Guide

A Game Boy Advance emulator, built to learn low-level computing and to serve as a public portfolio project.

Hamish is the architect and reviewer: designs the system, writes the design docs, sets tasks, and reviews changes. AI agents write the code. **Success means Hamish understands the whole system**, not just that games run.

## Before implementing
- Read the design doc for the component you are changing. Design docs live in `docs/`.
- If you are about to implement a component or behaviour that no design doc covers, stop and warn explicitly before writing code:
  > ⚠️ **Not documented:** <what is missing>. You may not understand this part yet.

  Name the decisions you would be making on Hamish's behalf. Go ahead if told to, and list those decisions in your summary.
- If a doc is wrong, ambiguous, or conflicts with the hardware reference, say so. Don't silently work around it.
- Bug fixes, refactors, tests and tooling don't need a doc or a warning, unless they change the documented design.

## Design docs: Hamish is the author
This covers `docs/`, `ARCHITECTURE.md`, decision records and debugging write-ups.
- **Allowed when asked:** formatting, fixing links, cleaning up diagrams Hamish has drawn (layout, alignment, styling, redrawing neatly) without changing what they say, reference tables of hardware facts (register layouts, bit fields, cycle counts).
- **Always welcome:** review comments, pointing out errors and gaps, explaining the hardware, citing references, asking questions.
- **Not allowed, even if asked:** writing or rewriting prose, drafting sections, or creating diagrams or images from scratch. Point to this rule and offer review or an explanation instead.

## Code
- Fix bugs freely. Explain the root cause, not just the change, and add a regression test where practical.
- Keep changes small and focused enough to review in one sitting.
- Prefer clear code over clever code. Comment on hardware quirks and cite the GBATEK or ARM7TDMI manual section.
- Don't guess at hardware behaviour. Check the references in `README.md`, and say when something is unverified.
- Tests written by the agent that wrote the code can share its mistakes. Check against public test ROMs or an established emulator where possible.
- Report failing tests and known inaccuracies plainly.
- After a substantial change, summarise what to review most carefully and offer to quiz Hamish on it.

## Technical direction
- **Accuracy:** count cycles per memory access and drive the PPU, timers and DMA from an event scheduler. Full cycle accuracy is not a goal for now.
- **Dependencies (provisional):** none in the emulator core. A small library for window, audio and input is fine in a separate frontend. Ask before adding any.
- **Language:** Rust. Avoid `unsafe` unless a measured need justifies it, and explain any use.

## Roadmap
Docs are written in this order. `docs/hardware/` describes how the GBA works; `docs/design/` describes how this emulator works and links back to the hardware docs.
1. `docs/hardware/arm7tdmi.md`, only what the core loop needs: registers, ALU and barrel shifter, buses, pipeline, memory cycles, interrupts.
2. `docs/design/core-loop.md`: who owns the clock, how accesses are charged, when events fire.
3. More of `arm7tdmi.md`: modes and banked registers, instruction sets, flag and shifter details, memory access details, exceptions in full.
4. `docs/design/cpu.md`, then CPU implementation, with just enough memory to run test ROMs.

Once Modes is written, build one small slice early: a short registers section in `cpu.md`, then the registers and bank swapping in code.

After the CPU, take one part at a time: hardware doc, design doc, code, then review and testing. Don't document every part up front.
1. Memory in full.
2. The simplest graphics mode and a window, for a first picture.
3. Interrupts, input, timers and DMA.
4. The rest of graphics.
5. Saving, then sound.

For each section, the agent teaches the topic and asks questions, Hamish writes it, and the agent reviews it.

### CPU visualiser (idea, not designed yet)
A zoomable, interactive diagram of the CPU on GitHub Pages, for learning and for the portfolio. Hamish sketches the layout; the agent builds the page.
1. **Static map:** registers, shifter, ALU, buses and pipeline, with explanations or doc links. The register bank is done, in `site/`. Add the other parts as their doc sections are written.
   - **Memory** is one empty box for now. After the buses and memory cycles sections, split it into the GBA's memories, each with its address range, bus width and speed. In the circuit view it stays a box, because it is outside the CPU.
   - **Connections still to draw:** clock and memory control signals (with buses and memory cycles); multiplier output, `MRS`/`MSR` path and carry into the ALU and shifter (with the ALU); shift amount (with the shifter); control signals to each block as it is filled in.
2. **Scripted playback:** step through prepared instructions and watch values move between parts, including an `LDR` going out to memory and back.
3. **Live:** the Rust core compiled to WebAssembly, showing its real state after each step. Movement along wires is an animation of what the instruction did, not a signal-level simulation. Could include a heat map of memory accesses.

This needs a core with no window or file handling that can report what each step did; cover that in `core-loop.md`. Ship only self-written test programs, never a BIOS or commercial ROMs.

### After the emulator works (ideas, not designed yet)
In this order. Each step should be worth showing by itself, and the GBA without any of this stays the default and the accurate baseline.
1. **CPU cache, one core:** add an optional cache to the emulated CPU and measure what it does to real games. The GBA has no CPU cache.
   - Start with instructions read from cartridge ROM only. Caching RAM comes later, because DMA can leave stale data. Never cache hardware registers.
   - Check that games behave the same with it on and off, apart from timing.
   - Measure hit rate, cycles spent waiting for memory, busy cycles per frame, and which addresses miss most.
   - Compare designs with recorded input, and by running one recorded list of memory accesses through each design.
2. **Dual core, no caches:** a second ARM7TDMI that stays asleep until core 1 wakes it, so existing games run as before. Design wake-up, signalling and who goes first when both want memory. Run both cores in a repeatable order, so bugs can be replayed.
3. **Two-core demo:** small self-written software that splits its work, such as a 3D scene with each core drawing half the screen. Existing games never use core 2, so this is what tests it.
4. **Dual core with caches:** solve cache coherence, then run the demo on all four versions (one or two cores, with and without cache) and compare.
5. **Port a real game:** profile an open-source or decompiled game, move one heavy, independent job to core 2, check it against the one-core version with recorded input, and compare the gain with Amdahl's law. Never commit a commercial game's code or assets.

Separate from these, at any point once the emulator is accurate:
- **Emulator performance:** profile the Rust code itself in real time (`perf`, flame graphs, benchmarks). The steps above are measured in emulated cycles instead.
- **Other big projects:** a Nintendo DS emulator (ARM7TDMI plus an ARM9 with caches), or the CPU on an FPGA.

To keep these possible, cover in `core-loop.md`: cycles counted per memory access, all memory accesses going through one place, CPU state with no globals, and optional reporting of what each step did (also needed by the live visualiser).

## Commands
```sh
cargo build
cargo test
cargo run -- <bios.bin> <rom.gba>
```

## Public repo
- Never commit BIOS images, ROMs, or code copied from other emulators.
- Keep personal details out of the repo.
- Be open about AI use, and keep the AI co-author lines on commits.
