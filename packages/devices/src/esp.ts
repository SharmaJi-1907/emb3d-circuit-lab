// Writing firmware to an ESP board over its serial port. Espressif's own library does the work (esptool-js, Apache-2.0);
// it was made for a browser's serial port, so our line is dressed up as one.
// Tested with a pretend chip. Not yet tried on a real board.
import { ESPLoader, Transport } from 'esptool-js';
import type { Outcome } from '@anu/contract';
import type { Line } from './line.ts';

const ROM_BAUD = 115_200;
/** Four times as fast as the chip starts with. Faster ones fail with some USB chips and long cables. */
const BAUD = 460_800;

/** The library writes a log to the console, whether asked or not. */
class QuietTransport extends Transport {
  override trace(): void {}
}

type BrowserPort = ConstructorParameters<typeof Transport>[0];

/** The parts of a browser's serial port that the library uses. Like a browser's, it has a new stream after the old one was closed. */
function browserPort(line: Line): BrowserPort {
  let reading: { readonly stream: ReadableStream<Uint8Array>; readonly to: ReadableStreamDefaultController<Uint8Array> } | undefined;
  let writing: WritableStream<Uint8Array> | undefined;
  let gone = false;
  const readable = (): ReadableStream<Uint8Array> => {
    let to!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({ start: (controller) => void (to = controller), cancel: () => void (reading = undefined) });
    reading = { stream, to };
    return stream;
  };
  line.listen((bytes) => reading?.to.enqueue(bytes));
  void line.closed.then(() => {
    gone = true;
    reading?.to.close();
    reading = undefined;
  });
  const port = {
    get readable() {
      return gone ? null : (reading?.stream ?? readable());
    },
    get writable() {
      return gone ? null : (writing ??= new WritableStream<Uint8Array>({ write: (bytes) => line.write(bytes), close: () => void (writing = undefined) }));
    },
    getInfo: () => ({ usbVendorId: line.port.vid, usbProductId: line.port.pid }),
    // Our line is open already, and is closed by the one who opened it.
    open: async () => {},
    close: async () => {},
    setSignals: ({ dataTerminalReady, requestToSend }: { dataTerminalReady?: boolean; requestToSend?: boolean }) => line.signals({ dtr: dataTerminalReady, rts: requestToSend }),
    setBaudRate: (speed: number) => line.baud(speed),
  };
  return port as unknown as BrowserPort;
}

export interface EspJob {
  readonly bytes: Uint8Array;
  readonly address: number;
  /** The library's name of the chip the firmware is for. */
  readonly chip: string;
}

/** Asks the chip what it is, and only when it is the right one empties it and writes the firmware. */
export async function writeEsp(line: Line, { bytes, address, chip }: EspJob, progress: (share: number | null) => void): Promise<Outcome> {
  let begun = false;
  try {
    const loader = new ESPLoader({
      transport: new QuietTransport(browserPort(line)),
      baudrate: BAUD,
      romBaudrate: ROM_BAUD,
      terminal: { clean: () => {}, writeLine: () => {}, write: () => {} },
    });
    await loader.main();
    const found = loader.chip.CHIP_NAME;
    if (found !== chip) {
      await loader.after('hard_reset');
      return { ok: false, text: `The chip on this board is an ${found}, and this MicroPython is for the ${chip}. Nothing was written. Choose the board that is really connected.` };
    }
    begun = true;
    progress(null);
    await loader.writeFlash({
      fileArray: [{ data: bytes, address }],
      flashMode: 'keep',
      flashFreq: 'keep',
      // The ESP8266 reads from the file how much memory it has, and its boards differ (docs.micropython.org, "Getting started with MicroPython on the ESP8266").
      flashSize: chip === 'ESP8266' ? 'detect' : 'keep',
      // What an earlier program kept in the chip can stop MicroPython from starting, so micropython.org says to empty it first.
      eraseAll: true,
      compress: true,
      reportProgress: (_, written, total) => progress(total > 0 ? Math.min(1, written / total) : null),
    });
    await loader.after('hard_reset');
    return { ok: true };
  } catch (error) {
    const said = error instanceof Error ? error.message.trim().slice(0, 200) : '';
    return begun
      ? { ok: false, text: `The writing was cut off, so the board has no whole program now. It is not broken: try again.${said ? ` The chip said: ${said}` : ''}` }
      : { ok: false, text: 'The chip did not answer. Hold the button BOOT on the board, press Download and install again, and let go when the writing begins.' };
  }
}
