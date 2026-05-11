# GBA Emulator Architecture Overview

This document outlines the high-level architecture of the Game Boy Advance (GBA) system to guide the emulation implementation.

## 1. Central Processing Unit (CPU)
* **Processor:** ARM7TDMI (ARMv4T Architecture)
* **Clock Speed:** 16.78 MHz (2^24 Hz)
* **Instruction Sets:**
    * **ARM State (32-bit):** High performance, standard 32-bit instructions.
    * **THUMB State (16-bit):** High code density, subset of 32-bit functionality.
* **Pipeline:** 3-stage (Fetch, Decode, Execute). Note that $PC$ is typically 2 instructions ahead of the one being executed.
* **Registers:** 16 general-purpose registers (R0-R15) plus CPSR/SPSR, with banked registers for different processor modes (System, IRQ, FIQ, Supervisor, Abort, Undefined).

## 2. Memory Bus & Interconnects
The GBA uses a 32-bit address bus. However, the data bus widths vary by region (8, 16, or 32-bit).
* **Wait States:** Different memory regions (EWRAM, Game Pak, VRAM) require different numbers of clock cycles for access.
* **DMA (Direct Memory Access):** Four independent channels (DMA0-DMA3) used for high-speed data transfer without CPU intervention. DMA0 has the highest priority.

## 3. Video Processing Unit (PPU)
* **Resolution:** 240x160 pixels.
* **Refresh Rate:** 59.727 Hz.
* **Rendering Modes:**
    * **Modes 0, 1, 2:** Tiled (Background) modes.
    * **Modes 3, 4, 5:** Bitmap modes.
* **Layers:** Up to 4 backgrounds and a sprite (OBJ) layer.
* **Special Effects:** Alpha blending, rotation/scaling (Affine), and mosaic.

## 4. Audio Processing Unit (APU)
* **Legacy (PSG):** Four channels derived from the original Game Boy (Square 1, Square 2, Wave, Noise).
* **Direct Sound:** Two 8-bit digital-to-analog converters (DACs) fed by FIFOs, often used for sampled music and voice.

## 5. Timers & Interrupts
* **Timers:** Four 16-bit timers that can be cascaded.
* **Interrupts:** Managed by the IE (Interrupt Enable) and IF (Interrupt Flag) registers. Sources include V-Blank, H-Blank, V-Counter, Timers, Serial, DMA, and Keypad.
