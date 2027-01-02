# ARM7TDMI CPU

The ARM7TDMI is a 32-bit CPU for the ARM/THUMB instruction sets which has the following registers:
- r0-r12 for general purpose
- r13 Stack pointer (SP)
- r14 Link register (LR)
- r15 Program counter (PC)
- Current Program Status Register (CPSR)

## ARM-state register set

A register is one of the most important pieces of circuitry that make up a CPU. The first ones to understand are called the ARM-state register set. These are the ones that programs can read and write to. Note that a register in the general sense is just a useful piece of circuitry for storing bits that is faster than memory, and there are other registers elsewhere in the CPU hardware. These registers are special since they are what programs actually see and use.

![ARM-state register set: r0-r12, SP, LR, PC and the CPSR](images/registers.svg)

The registers that programs can actually read/write to are determined by the current CPU mode.

### General Purpose

These registers are used by programs to run computations. ARM instructions can use them freely to contain numbers, pointers, or whatever data they please. Most THUMB instructions can only use r0-r7. This is due to THUMB being a 16-bit instruction set rather than a 32-bit one.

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

A mode is a state the CPU can be in which determines two things: what programs are allowed to do, and what physical hardware names refer to. For example, depending on the mode, r13 refers to different hardware. Therefore, for the r0-r15 registers, there are actually more than 16 physical registers that these names can refer to depending on the mode.

The CPU is always in exactly one mode, which is set by the bottom 5 bits of the CPSR.

### Privilege

One reason modes exist is to protect the CPU from buggy or malicious programs taking over the machine. Therefore there are usually at least two modes: privileged and unprivileged. Privileged mode is usually given to the operating system, which has the ability to do anything. Unprivileged mode is usually for user space programs, which can only do specific things.

If unprivileged code needs to do something privileged, it will need to temporarily jump to some privileged code and let that handle it. This is referred to as a system call.

### Banked Registers

Each mode does not necessarily see the same set of registers. Rather than there being 17 registers (r0-r15, CPSR), there are actually 37 physical registers!

This means it is important to remember that when swapping modes, a particular register may or may not refer to the same physical hardware as just before in the previous mode.

R13 (stack pointer) and r14 (link register) are among the registers that are "banked", i.e. some modes have separate physical hardware for these registers. These registers need banking when swapping modes because they tell us where the stack is in memory and which address to return to - these are things which are separate for all modes except for User/System which share the same r13 and r14 hardware.

To illustrate why it is important to have multiple hardware instances of these two registers, consider the following scenarios:

Imagine there is only one r14 and one r13.

**r14 (LR):**

1. Some user space code calls a function, and r14 is filled with a return address which says "go back to line 50 of the code". This is a leaf function, so the assembly here has not pushed the return address to the stack. We are completely dependent on using the link register to return from this function.
2. Partway through that function, say, at line 200, an interrupt happens.
3. The CPU needs to remember where to return to after handling the interrupt, so it puts "line 200" into r14.
4. Now, "line 50" has been wiped out.
5. The interrupt finishes, we return to line 200 and move on. At the end of the function, rather than correctly returning to line 50, we return to line 200 and repeat the same instructions forever.

To avoid this, the interrupt has a separate mode with a separate LR, and instead of overwriting the user space LR with the interrupt's return address, it uses its own private LR.

**r13 (SP):**

1. Some user space code is running and r13 points to that program's stack.
2. An interrupt arrives. The interrupt code needs to use a register like r0, but the user space has values in there, so it must save them to the stack first.
3. It could use the user space SP value, but a bug in the user space program may have left it pointing somewhere wrong. This is an important case to consider since some exceptions happen because of errors. If the stack pointer is pointing to, for example, the interrupt's own instructions it is about to execute, then saving to the stack will corrupt the interrupt code itself.
4. It could instead point r13 at its own new stack, but this overwrites the user space stack pointer. When we go back to the user space program, it will have lost its stack.

To avoid this, the interrupt has a separate mode with a separate SP, and instead of overwriting the user space SP with the interrupt's one, it uses its own private SP.

Note that the only modes that share r13 and r14 are User mode and System mode. This is because no exceptions exist that can take us into System mode or User mode. Therefore, it is always the responsibility of the privileged code doing the switch to look after r13 and r14 here, rather than the hardware.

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

The CPSR describes the current state of the CPU. Therefore, if an interrupt happens, when we return to a user space program, we must restore the CPSR to the state it was previously in. The interrupt may have changed some flags with its own instructions, and it will certainly have changed the mode bits.

This necessitates registers to save what the current CPSR is before an interrupt starts. The CPU itself handles this by saving the CPSR when an interrupt starts to a "saved program status register" (SPSR) that belongs to that interrupt's mode. The CPSR is then re-populated with that value when the interrupt code runs a special return instruction.

This is necessary for the same reason we need separate LR and SP registers for interrupts: those registers can be changed in ways that are unrecoverable if there is only one of them. However, note that rather than having a CPSR for different modes, we instead have an SPSR for the different modes. This is the case for two reasons:

1. Conceptually, the CPSR is the current state of the CPU, so having multiple of these is confusing.
2. The mode itself is stored in this register, so if there are multiple CPSRs, it becomes unclear what mode the CPU is currently in.

All modes but User and System have an SPSR, as User and System are the only modes that exceptions cannot enter.

### Modes on the GBA

#### User

User mode is for normal programs that we don't want to have full control over the CPU. They cannot turn interrupts off, and they cannot change the mode and keep running their own code. The only way out of User mode is an exception, for example, `SWI`, the syscall instruction. This protects the system from a misbehaving user space program as it does not allow the user space program to choose the instructions that run once the CPU is privileged.

#### System

System mode is identical to User mode aside from permissions. It uses the exact same registers, but is able to change the mode and disable interrupts whenever it likes. No exception enters here, so privileged code from one of the modes below must enter it.

On the GBA, the BIOS swaps to System mode just before starting the game. System mode suits the GBA since there is just one game that runs on it at a time, and there is no operating system.

#### IRQ

IRQ stands for interrupt request. This is essential for hardware that needs to send a signal to the CPU on some external event. Otherwise, the program would have to constantly check what is going on in hardware.

IRQ mode is the mode the CPU switches to when such an interrupt is triggered. If IRQ is the event, IRQ mode is where the CPU handles it. The mode has its own LR, SP and SPSR to ensure that the interrupted program's LR, SP and CPSR are safe.

An example:
1. A program is running in System mode, and some hardware sends an IRQ.
2. If the CPSR's I bit is 0, the CPU accepts it. Otherwise, the request waits.
3. The CPU switches to IRQ mode and jumps to a fixed address in the BIOS.
4. The BIOS saves r0-r3, r12 and LR, then calls the program's own handler.
5. The handler deals with the event, and then the CPU goes back to exactly where the program was.

On the GBA, the following hardware can trigger an IRQ:
- Screen
- Timers
- DMA
- Buttons
- Link cable
- Cartridge

#### FIQ

FIQ stands for fast interrupt request. It's the second kind of interrupt, for hardware that cannot wait. Everything about IRQ applies here, with some important differences.

Firstly, it has its own r8-r12. This means a FIQ handler can avoid having to push registers to the stack in order to save program state, as long as it only uses its own registers.

Secondly, a FIQ can jump to its own handler immediately, whereas an IRQ usually needs two jumps. This is because of where these interrupts jump to in memory. See [Exception Vectors](#exception-vectors) for the location of each exception's handler. FIQ is unique in that it is at the end of this section of memory. This means that when we jump there, we could put the handler we want executed immediately there, meaning only that single jump is needed. For all other exceptions, their initial handlers are stored in memory blocks one after another, leaving space for only one ARM instruction (4 bytes) each. This means that they often need another jump to some other code where a longer handler is stored.

The GBA never uses FIQ as nothing on the chip is wired to it. All hardware is connected to IRQ.

#### Supervisor

This is the CPU's mode for trusted system code. On a computer, this would be the operating system's kernel. A user space program is unprivileged, so it can use the `SWI` instruction to jump into this mode which can run privileged code. When this happens, the system code can do its job and then return to the user space program.

This mode is also where the CPU starts when powering on. This is because the first code that runs must set up the machine, and thus needs full control of the CPU.

It has its own SP, LR and SPSR to ensure it can safely return to the program that called it.

On the GBA, the system code is [the BIOS](#the-gba-bios), and games use `SWI` to call its functions, such as division.

#### Abort

This is the CPU's mode for dealing with programs that access memory they shouldn't. On a computer, when a program tries to access memory, the CPU talks to the Memory Management Unit (MMU) to read/write. If a program tries to access memory it should not, the MMU triggers the abort signal. The CPU sees this and triggers an exception, jumping to code for a handler in the system code.

This can never happen on the GBA since it has no MMU or other hardware that sends aborts. Nothing ever refuses an access with an abort.

#### Undefined

This mode is for dealing with unrecognised instructions. The CPU will blindly fetch whatever instruction is in memory that the PC points to. This could go wrong if, for example, the PC has been pointed to memory that actually stores graphics or other data. If the decoder does not recognise the instruction, this triggers an exception that causes the CPU to jump to the undefined handler at `0x04` in memory.

## Exceptions

An exception is an event, from hardware or from an instruction, that causes the CPU to save what it is currently doing to execute a handler.

### Exception Vectors

| Address | Exception | Mode entered |
| :--- | :--- | :--- |
| `0x00` | Reset (power-on) | Supervisor |
| `0x04` | Undefined instruction | Undefined |
| `0x08` | `SWI` | Supervisor |
| `0x0C` | Prefetch abort (fetching an instruction) | Abort |
| `0x10` | Data abort (reading or writing data) | Abort |
| `0x14` | Reserved | - |
| `0x18` | IRQ | IRQ |
| `0x1C` | FIQ | FIQ |

### Entering an Exception

If an exception is raised and the CPU immediately points the PC to new instructions, we may lose the state of the currently running program. Therefore, when entering an exception, the CPU does the following:

1. Saves the CPSR to the new mode's SPSR, since step 3 changes it.
2. Saves the return address to the new mode's LR so the CPU can find its way back.
3. Updates the CPSR by changing the mode bits, setting ARM state and disabling IRQs.
4. Sets the PC to the exception's [vector](#exception-vectors).

r0-r12 are not saved.

### Handling an Exception

After the CPU has jumped to the handler, the handler must do the following things:

1. Push r0-r12 to its own mode's stack if needed, i.e., if the handler is going to use them.
2. Deal with the event.
3. Pop any saved registers from the stack, restoring them to the registers.
4. [Return](#returning-from-an-exception).

### Returning from an Exception

To return, the handler runs one instruction that does both of the following at once, to ensure we continue in a clean state:

- Sets the PC to the return address in the LR (minus 4 for an IRQ).
- Sets the CPSR to the exception mode's SPSR.

For an IRQ, this instruction is `SUBS PC, LR, #4`.

The CPSR and the PC must be restored in one instruction, otherwise the CPU will start executing new code potentially with an invalid CPSR. Conversely, if we updated the CPSR first, the mode would change, so r14 would no longer be the exception mode's LR and we would be unable to update the PC to where we need to go.

### Interrupts on the GBA

A game can set what interrupts it wants using the following hardware registers:

| Register | Address | What it does |
| :--- | :--- | :--- |
| `IE` (interrupt enable) | `0x04000200` | Which kinds of interrupt the game wants, one bit each |
| `IF` (interrupt flags) | `0x04000202` | Which kinds have happened and are waiting. Writing a 1 to a bit clears it |
| `IME` (interrupt master enable) | `0x04000208` | Turns all interrupts on or off |

Although games cannot trigger interrupts (hardware does), they can provide handlers for interrupts and place them in memory. Then, the BIOS's handler can jump to that handler. E.g., the vector for IRQs is in BIOS memory at `0x18`. The game stores its handler's address at `0x03007FFC`, and the BIOS code jumps to that address.

The IRQ handler must also clear the `IF` bit before returning, otherwise the same interrupt will fire again as soon as we return to the game.

## The GBA BIOS

The Basic Input Output System (BIOS) is a program stored in the ROM inside the GBA which starts at memory address zero. Other programs cannot read its code, but they can use it by using the `SWI` instruction.

When an interrupt arrives, the BIOS runs first because the IRQ vector at `0x18` is inside of it. It doesn't handle the interrupt itself. It's the middleman that saves state before jumping to the interrupt code in the game (see [Interrupts on the GBA](#interrupts-on-the-gba)).

### Starting Up

When the GBA starts up, it runs the BIOS code at address zero. It sets up memory and stack pointers, shows the GBA logo, checks the cartridge, swaps to System mode and jumps to the game at `0x08000000`.

### BIOS Functions

The BIOS also serves as a helper library, offering functions that other programs can call, such as division, waiting, copying etc. Some of these are things that the CPU has no instruction for, such as division. Having these as helper functions in the BIOS helps avoid each program re-implementing the same functions.

To call one of these functions, a game puts the inputs in the relevant registers, then runs `SWI` with the function's number, and then reads the result from the relevant registers after the BIOS has jumped back to the game code.
