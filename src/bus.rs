//! System memory bus: owns all RAM regions and routes reads/writes across
//! the address space described in docs/hardware/memory-map.md.

pub const BIOS_SIZE: usize = 0x4000; // 16 KB
pub const EWRAM_SIZE: usize = 0x40000; // 256 KB
pub const IWRAM_SIZE: usize = 0x8000; // 32 KB
pub const PALETTE_SIZE: usize = 0x400; // 1 KB
pub const VRAM_SIZE: usize = 0x18000; // 96 KB
pub const OAM_SIZE: usize = 0x400; // 1 KB
pub const MAX_ROM_SIZE: usize = 0x2000000; // 32 MB
pub const SRAM_SIZE: usize = 0x10000; // 64 KB

pub struct Bus {
    pub bios: Vec<u8>,
    pub ewram: Vec<u8>,
    pub iwram: Vec<u8>,
    pub palette: Vec<u8>,
    pub vram: Vec<u8>,
    pub oam: Vec<u8>,
    pub rom: Vec<u8>,
    pub sram: Vec<u8>,
}

impl Bus {
    pub fn new(bios: Vec<u8>, rom: Vec<u8>) -> Self {
        assert_eq!(bios.len(), BIOS_SIZE, "BIOS image must be exactly 16 KB");
        Self {
            bios,
            ewram: vec![0; EWRAM_SIZE],
            iwram: vec![0; IWRAM_SIZE],
            palette: vec![0; PALETTE_SIZE],
            vram: vec![0; VRAM_SIZE],
            oam: vec![0; OAM_SIZE],
            rom,
            sram: vec![0; SRAM_SIZE],
        }
    }

    pub fn read8(&self, addr: u32) -> u8 {
        match addr {
            0x0000_0000..=0x0000_3FFF => self.bios[addr as usize],
            0x0200_0000..=0x02FF_FFFF => self.ewram[(addr as usize) % EWRAM_SIZE],
            0x0300_0000..=0x03FF_FFFF => self.iwram[(addr as usize) % IWRAM_SIZE],
            0x0400_0000..=0x0400_03FE => {
                // I/O registers: unimplemented until PPU/timers/DMA land.
                0
            }
            0x0500_0000..=0x0500_03FF => self.palette[(addr as usize - 0x0500_0000) % PALETTE_SIZE],
            0x0600_0000..=0x0601_7FFF => self.vram[(addr as usize - 0x0600_0000) % VRAM_SIZE],
            0x0700_0000..=0x0700_03FF => self.oam[(addr as usize - 0x0700_0000) % OAM_SIZE],
            0x0800_0000..=0x0DFF_FFFF => {
                let offset = (addr as usize - 0x0800_0000) % 0x0200_0000;
                *self.rom.get(offset).unwrap_or(&0xFF)
            }
            0x0E00_0000..=0x0E00_FFFF => self.sram[(addr as usize - 0x0E00_0000) % SRAM_SIZE],
            _ => 0,
        }
    }

    pub fn read16(&self, addr: u32) -> u16 {
        let lo = self.read8(addr) as u16;
        let hi = self.read8(addr.wrapping_add(1)) as u16;
        lo | (hi << 8)
    }

    pub fn read32(&self, addr: u32) -> u32 {
        let lo = self.read16(addr) as u32;
        let hi = self.read16(addr.wrapping_add(2)) as u32;
        lo | (hi << 16)
    }

    pub fn write8(&mut self, addr: u32, val: u8) {
        match addr {
            0x0200_0000..=0x02FF_FFFF => {
                let i = (addr as usize) % EWRAM_SIZE;
                self.ewram[i] = val;
            }
            0x0300_0000..=0x03FF_FFFF => {
                let i = (addr as usize) % IWRAM_SIZE;
                self.iwram[i] = val;
            }
            0x0400_0000..=0x0400_03FE => {
                // I/O registers: unimplemented until PPU/timers/DMA land.
            }
            0x0500_0000..=0x0500_03FF => {
                let i = (addr as usize - 0x0500_0000) % PALETTE_SIZE;
                self.palette[i] = val;
            }
            0x0600_0000..=0x0601_7FFF => {
                let i = (addr as usize - 0x0600_0000) % VRAM_SIZE;
                self.vram[i] = val;
            }
            0x0700_0000..=0x0700_03FF => {
                let i = (addr as usize - 0x0700_0000) % OAM_SIZE;
                self.oam[i] = val;
            }
            0x0E00_0000..=0x0E00_FFFF => {
                let i = (addr as usize - 0x0E00_0000) % SRAM_SIZE;
                self.sram[i] = val;
            }
            _ => {}
        }
    }

    pub fn write16(&mut self, addr: u32, val: u16) {
        self.write8(addr, (val & 0xFF) as u8);
        self.write8(addr.wrapping_add(1), (val >> 8) as u8);
    }

    pub fn write32(&mut self, addr: u32, val: u32) {
        self.write16(addr, (val & 0xFFFF) as u16);
        self.write16(addr.wrapping_add(2), (val >> 16) as u16);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_bus() -> Bus {
        Bus::new(vec![0; BIOS_SIZE], vec![0; 0x1000])
    }

    #[test]
    fn ewram_roundtrip() {
        let mut bus = test_bus();
        bus.write32(0x0200_1000, 0xDEAD_BEEF);
        assert_eq!(bus.read32(0x0200_1000), 0xDEAD_BEEF);
    }

    #[test]
    fn ewram_mirrors_every_256kb() {
        let mut bus = test_bus();
        bus.write8(0x0200_0000, 0x42);
        assert_eq!(bus.read8(0x0204_0000), 0x42);
    }

    #[test]
    fn iwram_mirrors_every_32kb() {
        let mut bus = test_bus();
        bus.write8(0x0300_0000, 0x7F);
        assert_eq!(bus.read8(0x0300_8000), 0x7F);
    }
}
