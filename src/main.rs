mod bus;
mod cpu;

use bus::Bus;
use cpu::Cpu;
use std::env;
use std::fs;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    if args.len() != 3 {
        eprintln!("usage: {} <bios.bin> <rom.gba>", args[0]);
        return ExitCode::FAILURE;
    }

    let bios = match fs::read(&args[1]) {
        Ok(data) => data,
        Err(e) => {
            eprintln!("failed to read BIOS '{}': {e}", args[1]);
            return ExitCode::FAILURE;
        }
    };
    let rom = match fs::read(&args[2]) {
        Ok(data) => data,
        Err(e) => {
            eprintln!("failed to read ROM '{}': {e}", args[2]);
            return ExitCode::FAILURE;
        }
    };

    let mut bus = Bus::new(bios, rom);
    let mut cpu = Cpu::new();

    // Instruction execution isn't implemented yet; this is the seam where
    // the main fetch/decode/execute loop will run.
    cpu.step(&mut bus);

    ExitCode::SUCCESS
}
