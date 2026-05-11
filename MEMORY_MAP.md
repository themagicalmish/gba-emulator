# GBA Memory Map Reference

The GBA uses a 32-bit address space. Addresses are generally byte-aligned, but hardware registers and memory regions often require 16-bit or 32-bit aligned access.

## General Memory Layout

| Address Range | Name | Size | Bus Width | Wait States (Access) | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `00000000-00003FFF` | System ROM | 16 KB | 32-bit | 0 | BIOS - System Boot & Services |
| `02000000-0203FFFF` | EWRAM | 256 KB | 16-bit | 3, 3, 6 | External Work RAM |
| `03000000-03007FFF` | IWRAM | 32 KB | 32-bit | 0 | Internal Work RAM |
| `04000000-040003FE` | I/O Registers | 1 KB | 32-bit | 0 | Memory Mapped I/O |
| `05000000-050003FF` | Palette RAM | 1 KB | 16-bit | 1, 1, 2 | BG/OBJ Palettes |
| `06000000-06017FFF` | VRAM | 96 KB | 16-bit | 1, 1, 2 | Video RAM |
| `07000000-070003FF` | OAM | 1 KB | 32-bit | 0 | Object Attribute Memory |
| `08000000-09FFFFFF` | Game Pak WS0 | 32 MB | 16-bit | Configurable | Game Cartridge (Wait State 0) |
| `0A000000-0BFFFFFF` | Game Pak WS1 | 32 MB | 16-bit | Configurable | Game Cartridge (Wait State 1) |
| `0C000000-0DFFFFFF` | Game Pak WS2 | 32 MB | 16-bit | Configurable | Game Cartridge (Wait State 2) |
| `0E000000-0E00FFFF` | SRAM | 64 KB | 8-bit | Configurable | Battery Backed RAM / Flash |

## Mirroring and Behavioral Nuances
* **Internal RAM Mirroring:** `03000000` is mirrored every `0x8000` bytes up to `03FFFFFF`.
* **External RAM Mirroring:** `02000000` is mirrored every `0x40000` bytes up to `02FFFFFF`.
* **VRAM Handling:** In modes 3, 4, and 5, VRAM layout changes significantly. Address `06010000-06017FFF` is only used for sprites in certain modes.
* **Wait States:** Access cycles are defined as `Non-sequential`, `Sequential`, and `32-bit` (which often takes two 16-bit cycles).

## Key I/O Register Groups
* **04000000:** LCD Control & Status (DISPCNT, DISPSTAT, VCOUNT).
* **04000008:** Background Control (BG0CNT - BG3CNT).
* **040000B0:** DMA Transfers (DMA0SAD - DMA3CNT_H).
* **04000100:** Timers (TM0CNT_L - TM3CNT_H).
* **04000200:** Interrupt & System Control (IE, IF, WAITCNT, IME).
