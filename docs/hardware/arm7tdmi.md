# ARM7TDMI CPU

The ARM7TDMI is a 32 bit CPU for the ARM/THUMB instruction sets which has the following registers:
- r0-r12 for general purpose
- r13 Stack pointer (SP)
- r14 Link register (LR)
- r15 Program counter (PC)
- Current Program Status Register (CPSR)

## ARM-state register set

A register is one of the most important pieces of circuitry that make up a CPU. The first ones that are important to understand are what is referred to as the ARM-state register set. These are the ones that programs can read and write to. Note that a register in the general sense is just a useful piece of circuitry for storing bits that is faster than memory, and there are other registers elsewhere in the CPU hardware. These registers are special since they are what programs actually see and use. 

![ARM-state register set: r0-r12, SP, LR, PC and the CPSR](images/registers.svg)

The registers that programs can actually read/write to are determined by the current CPU mode.

### General Purpose

These registers are used by programs to run computations. ARM instructions can use them freely to contain numbers, pointers, or whatever data they please. Most THUMB instructions can only use r0-r7. This is due to THUMB being a 16 bit instruction set rather than a 32 bit one.

### Stack Pointer

This register points to the location in memory of the top of the stack - where we keep memory for running programs. The stack consists of saved return addresses, registers and local variables and grows downwards in memory. This means pushing something to the stack decreases the address in SP. 

### Link Register

This register holds the return address of where to continue once a function finishes. This means that for leaf calls (functions that do not have any call to a function within them), they can use this address which is already in a CPU register. Otherwise, they would have to use the stack pointer to find the return address which was pushed to the stack, which would involve memory operations and be slower. The register is populated by the call itself, before the function starts running. 

### Program Counter

This register points to the location in memory of the instruction currently being fetched. As this CPU is pipelined, we will go into what this means in more depth later.

### Current Program Status Register

The CPSR describes the state of the CPU right now. Most of its bits are unused. The following table describes the role of each bit:

| Bits | Field | Meaning |
|---|---|---|
| 31 | N | Result was negative (a copy of its top bit) |
| 30 | Z | Result was zero |
| 29 | C | Addition: 1 = carry out (unsigned overflow). Subtraction and compare: 1 = no borrow. Shifts: the last bit shifted out |
| 28 | V | Signed overflow: the result didn't fit in a signed 32-bit number |
| 27-8 | Reserved | Unused on this CPU |
| 7 | I | 1 = normal interrupts (IRQ) disabled |
| 6 | F | 1 = fast interrupts (FIQ) disabled |
| 5 | T | 0 = ARM state, 1 = THUMB state |
| 4-0 | Mode | Which mode the CPU is in, such as User, System or IRQ |

## Modes

A mode is a state the CPU can be in which determines two things: what programs can see, and what physical hardware names refer to. For example, depending on the mode, r13 refers to different hardware. Therefore, for the r0-r15 registers, there are actually more than 16 physical registers that these names can refer to depending on the mode.

The CPU is always in exactly one mode, which is set by the bottom 5 bits of the CPSR.

### Privilege

Modes exist to protect the CPU from buggy or malicious programs taking over the machine. Therefore there are usually at least two modes: privileged and unprivileged. Privileged mode is usually given to the operating system, which has the ability to do anything. Unprivileged mode is usually a user space program, which can only do specific things.

If unprivileged code needs to do something privileged, it will need to temporarily jump to some privileged code and let that handle it. This is referred to as a system call.

### Banked Registers

Each mode does not necessarily see the same set of registers. Rather than there being 17 registers (r0-r15, CPSR), there are actually 37 physical registers!

This means it is important to remember that when swapping modes, a particular register may or may not refer to the same physical hardware as just before in the previous mode.

<!-- TODO: why do r13 and r14 need banking? -->

| Mode | CPSR bits 4-0 | Entered when | Registers it has its own copy of |
|---|---|---|---|
| User | `10000` | Running normal code, unprivileged | None |
| System | `11111` | Running normal code, privileged | None (shares User's) |
| IRQ | `10010` | A normal interrupt arrives | r13, r14, SPSR |
| FIQ | `10001` | A fast interrupt arrives | r8-r14, SPSR |
| Supervisor | `10011` | Reset, or a program runs `SWI` | r13, r14, SPSR |
| Abort | `10111` | A memory access is rejected | r13, r14, SPSR |
| Undefined | `11011` | An unrecognised instruction is executed | r13, r14, SPSR |

### Saved Program Status Register

<!-- TODO: what does it hold? Why do User and System not have one? -->

### Modes on the GBA

<!-- TODO: which modes will we actually see, and when? -->

## Exceptions

<!-- TODO: what is an exception? What are the different kinds? -->

### Entering an Exception

<!-- TODO: what does the hardware do by itself when an IRQ arrives? -->

### Handling an Exception

<!-- TODO: what must the handler save before it does anything, and where? -->

### Returning from an Exception

<!-- TODO: what has to be put back, and how? -->

### Interrupts on the GBA

<!-- TODO: what does the BIOS do before and after the game's handler? -->
