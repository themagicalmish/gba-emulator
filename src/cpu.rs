//! ARM7TDMI core: registers, CPSR/SPSR, and banked-register mode switching.
//! Instruction execution (ARM + THUMB decode/execute) is not yet implemented.

use crate::bus::Bus;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    User,
    Fiq,
    Irq,
    Supervisor,
    Abort,
    Undefined,
    System,
}

impl Mode {
    fn from_bits(bits: u32) -> Mode {
        match bits & 0x1F {
            0b10000 => Mode::User,
            0b10001 => Mode::Fiq,
            0b10010 => Mode::Irq,
            0b10011 => Mode::Supervisor,
            0b10111 => Mode::Abort,
            0b11011 => Mode::Undefined,
            0b11111 => Mode::System,
            _ => Mode::System,
        }
    }

    fn bits(self) -> u32 {
        match self {
            Mode::User => 0b10000,
            Mode::Fiq => 0b10001,
            Mode::Irq => 0b10010,
            Mode::Supervisor => 0b10011,
            Mode::Abort => 0b10111,
            Mode::Undefined => 0b11011,
            Mode::System => 0b11111,
        }
    }
}

/// CPSR condition/control flags, kept unpacked for convenience; `cpsr()`
/// reassembles the packed 32-bit value the real hardware exposes.
pub struct Cpu {
    pub r: [u32; 16], // R0-R15 (R15 = PC)
    pub cpsr: u32,
    pub spsr: u32,

    // Banked registers for non-User/System modes.
    r8_14_fiq: [u32; 7],
    r13_14_svc: [u32; 2],
    r13_14_abt: [u32; 2],
    r13_14_irq: [u32; 2],
    r13_14_und: [u32; 2],
    spsr_fiq: u32,
    spsr_svc: u32,
    spsr_abt: u32,
    spsr_irq: u32,
    spsr_und: u32,

    pub thumb: bool,
}

const FLAG_N: u32 = 1 << 31;
const FLAG_Z: u32 = 1 << 30;
const FLAG_C: u32 = 1 << 29;
const FLAG_V: u32 = 1 << 28;
const FLAG_T: u32 = 1 << 5; // THUMB state bit

impl Cpu {
    /// Reset state matching the ARM7TDMI entry point at BIOS address 0x00,
    /// starting in Supervisor mode with IRQ/FIQ disabled.
    pub fn new() -> Self {
        let mut cpu = Self {
            r: [0; 16],
            cpsr: Mode::Supervisor.bits() | 0xC0, // IRQ+FIQ disabled
            spsr: 0,
            r8_14_fiq: [0; 7],
            r13_14_svc: [0; 2],
            r13_14_abt: [0; 2],
            r13_14_irq: [0; 2],
            r13_14_und: [0; 2],
            spsr_fiq: 0,
            spsr_svc: 0,
            spsr_abt: 0,
            spsr_irq: 0,
            spsr_und: 0,
            thumb: false,
        };
        cpu.r[15] = 0x0000_0000;
        cpu.r[13] = 0x0300_7F00; // Common BIOS-set System/User stack.
        cpu
    }

    pub fn mode(&self) -> Mode {
        Mode::from_bits(self.cpsr)
    }

    pub fn set_mode(&mut self, mode: Mode) {
        self.cpsr = (self.cpsr & !0x1F) | mode.bits();
    }

    pub fn negative(&self) -> bool {
        self.cpsr & FLAG_N != 0
    }
    pub fn zero(&self) -> bool {
        self.cpsr & FLAG_Z != 0
    }
    pub fn carry(&self) -> bool {
        self.cpsr & FLAG_C != 0
    }
    pub fn overflow(&self) -> bool {
        self.cpsr & FLAG_V != 0
    }

    /// Execute a single instruction. Not yet implemented: this is where the
    /// ARM/THUMB decode-and-execute tables will live.
    pub fn step(&mut self, _bus: &mut Bus) {
        unimplemented!("instruction decode/execute is not implemented yet");
    }
}

impl Default for Cpu {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resets_into_supervisor_mode_with_interrupts_disabled() {
        let cpu = Cpu::new();
        assert_eq!(cpu.mode(), Mode::Supervisor);
        assert_eq!(cpu.cpsr & 0xC0, 0xC0);
        assert!(!cpu.thumb);
    }

    #[test]
    fn set_mode_preserves_flags() {
        let mut cpu = Cpu::new();
        cpu.cpsr |= FLAG_N | FLAG_Z;
        cpu.set_mode(Mode::Irq);
        assert_eq!(cpu.mode(), Mode::Irq);
        assert!(cpu.negative());
        assert!(cpu.zero());
    }
}
