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
- **Allowed when asked:** formatting, fixing links, small changes to existing diagrams.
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
