// Building, libraries, board packs, serial ports and uploading. All of it is done by the host with arduino-cli; the window only asks.
// Nothing here ever carries a real path: files are named as in the project, and programs are named by tickets.

/** A board as arduino-cli names it, for example `arduino:avr:uno`. */
export type BoardId = string;

export interface BuildIssue {
  readonly level: 'error' | 'warning';
  /** The file's name in the sketch, or null when the trouble is somewhere else, such as in a library. */
  readonly file: string | null;
  /** From 1. 0: not known. */
  readonly line: number;
  readonly column: number;
  /** As the compiler says it. */
  readonly text: string;
  /** The same for a beginner, when we know this kind of mistake. */
  readonly hint?: string;
}

export type BuildResult =
  | {
      readonly ok: true;
      /** For `upload`. Good until the next build. */
      readonly program: string;
      /** For a virtual board, when this board has one: Intel HEX. */
      readonly hex: string | null;
      /** For a Raspberry Pi Pico: the file its drive takes. A virtual Pico runs the same one. */
      readonly uf2?: Uint8Array;
      readonly issues: readonly BuildIssue[];
      readonly flash: { readonly used: number; readonly of: number };
      readonly memory: { readonly used: number; readonly of: number };
      /** Only from a build for debugging. Such a build is never the one `upload` sends: its `program` is good for nothing. */
      readonly debug?: DebugInfo;
    }
  | {
      readonly ok: false;
      /** `no-tools`: arduino-cli is missing. `no-pack`: the board's pack is. */
      readonly reason: 'errors' | 'no-tools' | 'no-pack' | 'stopped' | 'failed';
      readonly issues: readonly BuildIssue[];
      readonly text: string;
    };

/** A line of the user's code: the file's place in `DebugInfo.files`, and the line from 1. */
export interface SourceLine {
  readonly file: number;
  readonly line: number;
}

/** Where a value is kept while the program runs. */
export type DebugPlace =
  /** In the chip's memory, at this address. */
  | { readonly at: 'memory'; readonly address: number }
  /** In memory, `offset` bytes from where two registers point: `register` and the one after it, or the stack pointer for 32. */
  | { readonly at: 'pointer'; readonly register: number; readonly offset: number }
  /** In registers, one for each byte, the lowest byte first. */
  | { readonly at: 'registers'; readonly registers: readonly number[] }
  /** Nowhere: the compiler knows the value and never stores it (`const int led = 13;`). Its bytes, the lowest first. */
  | { readonly at: 'constant'; readonly bytes: readonly number[] };

export interface DebugVariable {
  readonly name: string;
  /** Its place in `DebugInfo.types`. */
  readonly type: number;
  /** Where it is written. */
  readonly file: number;
  readonly line: number;
  /** It is one of the things its function takes (`value` in `int twice(int value)`): it has its value before the first line runs. */
  readonly parameter?: true;
  /**
   * The stretches of the program (addresses in bytes, `to` not included) in which the name means this variable, and where
   * its value is kept in each. Null: it has no value that can be read there. A variable outside every function has one
   * stretch, the whole program.
   */
  readonly places: readonly { readonly from: number; readonly to: number; readonly place: DebugPlace | null }[];
}

/** What kind of value a variable holds. `size` is in bytes. Other types are named by their place in `DebugInfo.types`. */
export type DebugType = { readonly name: string; readonly size: number } & (
  | { readonly kind: 'int' | 'char'; readonly signed: boolean }
  | { readonly kind: 'bool' | 'float' | 'other' }
  /** `reference`: written with `&`, so it stands for the value itself. */
  | { readonly kind: 'pointer'; readonly to: number | null; readonly reference: boolean }
  | { readonly kind: 'array'; readonly of: number; readonly count: number }
  | { readonly kind: 'struct'; readonly members: readonly { readonly name: string; readonly type: number; readonly offset: number }[] }
  | { readonly kind: 'enum'; readonly signed: boolean; readonly values: readonly { readonly name: string; readonly value: number }[] }
);

export interface DebugFunction {
  /** As it is written in the code: `loop`, `blink`. */
  readonly name: string;
  /** Its stretch of the program, addresses in bytes, `to` not included. */
  readonly from: number;
  readonly to: number;
  /** Where the user wrote it, or -1 and line 0 for a function that is not in the user's files (a library). */
  readonly file: number;
  readonly line: number;
  /** It runs when something interrupts the chip (an ISR). */
  readonly interrupt: boolean;
  /** What it takes and what it keeps. Empty for a function that is not the user's. */
  readonly variables: readonly DebugVariable[];
}

/** From `address` (bytes) to the next one, the program does what this line says. Only for lines of the user's files. */
export interface DebugLine extends SourceLine {
  readonly address: number;
  /** The line begins here: a stop on the line stops the program at this address, before the line has run. */
  readonly start: boolean;
}

/**
 * How to find the function that called another one, for a stretch of the program. The caller's stack pointer is `offset`
 * more than what `register` holds (32: the stack pointer, 28: r28 and r29). The address to go back to lies in the two
 * bytes just below it, high byte first, counted in instructions.
 */
export interface DebugUnwind {
  readonly from: number;
  readonly to: number;
  readonly register: number;
  readonly offset: number;
  /** Registers the function has put away, and where each lies, counted from the caller's stack pointer. */
  readonly saved: readonly (readonly [register: number, offset: number])[];
}

/** What a debugger needs to know about a built program. Made by the host from the build; nothing in it is a real path. */
export interface DebugInfo {
  /** The names of the code files, as in the sketch. */
  readonly files: readonly string[];
  /** In the order of their addresses. */
  readonly lines: readonly DebugLine[];
  readonly functions: readonly DebugFunction[];
  /** Variables written outside every function, in the user's files. */
  readonly globals: readonly DebugVariable[];
  readonly types: readonly DebugType[];
  readonly unwind: readonly DebugUnwind[];
}

export interface Pack {
  /** Such as `arduino:avr`. */
  readonly id: string;
  readonly name: string;
  /** Null when it is not installed. */
  readonly installed: string | null;
  readonly newest: string;
  /** Bytes to download, when known. Always shown before downloading. */
  readonly download: number | null;
  readonly boards: readonly { readonly id: BoardId; readonly name: string }[];
  /** Whose pack it is, when it does not come from Arduino itself. */
  readonly maker?: string;
  /** What else the user has to know before downloading it: what it needs, or what does not work yet. */
  readonly note?: string;
}

/** MicroPython for one kind of board, as micropython.org gives it out. */
export interface Firmware {
  /** Such as `RPI_PICO`: the name micropython.org uses. */
  readonly id: string;
  readonly name: string;
  readonly version: string;
  /** Bytes to download. Always shown before downloading. */
  readonly download: number;
  /** `port`: written over a serial port. `drive`: copied to the drive the board shows when its BOOTSEL button is held while it is plugged in (`Port.drive`). */
  readonly by: 'port' | 'drive';
  /** The boards it is for. */
  readonly boards: readonly BoardId[];
}

export interface Library {
  readonly name: string;
  readonly author: string;
  readonly about: string;
  readonly installed: string | null;
  readonly newest: string;
}

export interface Port {
  /** An opaque name for `upload` and `openSerial`. */
  readonly id: string;
  /** What the user sees: "USB port 1 (Arduino Uno)". */
  readonly name: string;
  readonly board: BoardId | null;
  /** A Raspberry Pi Pico that waits for a new program and shows itself as a drive. It takes `upload` and `installFirmware`; there is nothing to talk to. */
  readonly drive?: true;
}

/** What the connection doctor found, in the order it looked. */
export interface Finding {
  readonly check: 'cable' | 'permission' | 'busy' | 'chip' | 'board' | 'wiring';
  readonly state: 'ok' | 'problem' | 'unknown';
  /** What is wrong and what to do. */
  readonly text: string;
}

export type Outcome = { readonly ok: true } | { readonly ok: false; readonly text: string; readonly findings?: readonly Finding[] };

export type CodeEvent =
  /** A line about the work that is going on. `share` is 0 to 1, or null when not known. */
  | { readonly type: 'progress'; readonly text: string; readonly share: number | null }
  | { readonly type: 'ports'; readonly ports: readonly Port[] }
  | { readonly type: 'serial'; readonly text: string }
  | { readonly type: 'serial-closed'; readonly text: string }
  /** The Python program that `runPython` started on a real board has ended: by itself, or with these errors. What it printed came as `serial`. */
  | { readonly type: 'python-ended'; readonly issues: readonly BuildIssue[] };

export interface CodeTools {
  /** `null`: arduino-cli is not there yet, and `getTools` can fetch it. */
  tools(): Promise<{ readonly version: string } | null>;
  /** Downloads arduino-cli from its maker and checks it. The user has agreed to `download` bytes. */
  getTools(): Promise<Outcome>;
  /** One build at a time: a new one stops the old. */
  /** `debug`: built so that it can be stopped line by line on a virtual board, and answered with `BuildResult.debug`. */
  build(sketch: Readonly<Record<string, string>>, board: BoardId, options?: { readonly debug?: boolean }): Promise<BuildResult>;
  /** Stops a build or a download. Never an upload or the writing of firmware. */
  stop(): Promise<void>;
  packs(): Promise<readonly Pack[]>;
  installPack(id: string): Promise<Outcome>;
  removePack(id: string): Promise<Outcome>;
  /** An empty text lists what is installed. */
  libraries(search: string): Promise<readonly Library[]>;
  installLibrary(name: string): Promise<Outcome>;
  removeLibrary(name: string): Promise<Outcome>;
  ports(): Promise<readonly Port[]>;
  /** Only ever after the user pressed Upload for this port. Never stopped or repeated by itself. */
  upload(program: string, board: BoardId, port: string): Promise<Outcome>;
  examine(port: string | null, board: BoardId): Promise<readonly Finding[]>;
  openSerial(port: string, baud: number): Promise<Outcome>;
  writeSerial(text: string): Promise<void>;
  closeSerial(): Promise<void>;
  /**
   * MicroPython on a real board. `runPython` copies the other .py files to the board and starts main.py without keeping
   * it there; the port stays open, as after `openSerial`. Each of these only ever after the user pressed for it.
   */
  runPython(files: Readonly<Record<string, string>>, port: string): Promise<Outcome>;
  /** Stops the program, as Ctrl-C does. The board stays connected and answers in the serial monitor. */
  stopPython(): Promise<Outcome>;
  /** Keeps every .py file on the board and starts it anew, so that main.py runs whenever the board gets power. */
  savePython(files: Readonly<Record<string, string>>, port: string): Promise<Outcome>;
  firmware(): Promise<readonly Firmware[]>;
  /** Downloads MicroPython, checks it, and writes it over what is on the board. `port` is one with or without `drive`, as `Firmware.by` says. The user has agreed to both. */
  installFirmware(id: string, port: string): Promise<Outcome>;
  listen(on: (event: CodeEvent) => void): void;
}
