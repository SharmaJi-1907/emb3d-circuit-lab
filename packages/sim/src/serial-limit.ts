// Keeps a program that prints without end from flooding the window. The Pico can print more than 500,000 characters in
// a second. More than a certain amount is not passed on: its newest part is, with a mark where text is missing.
import type { PartId } from '@anu/contract';

/** The most characters of a board in one message, and that are kept back for the next one. */
export const MOST_AT_ONCE = 12_000;
/** This many characters more may be sent each millisecond: ten times what a serial port at 115,200 baud can print. */
const PER_MS = 120;
export const LEFT_OUT = '… some text was left out here: the program prints too much';

interface Port {
  /** What waits to be sent. */
  text: string;
  /** Text before it was dropped. */
  cut: boolean;
  /** How many characters may be sent now, and since when that is so. */
  room: number;
  at: number;
}

export class SerialLimit {
  private readonly ports = new Map<PartId, Port>();

  /** The board has printed this. */
  add(part: PartId, text: string, now: number): void {
    const port = this.ports.get(part) ?? { text: '', cut: false, room: MOST_AT_ONCE, at: now };
    this.ports.set(part, port);
    port.text += text;
    if (port.text.length <= MOST_AT_ONCE) return;
    // From the start of a line, if there is one.
    const tail = port.text.slice(-MOST_AT_ONCE);
    port.text = tail.slice(tail.indexOf('\n') + 1);
    port.cut = true;
  }

  /** What may be sent now. `all`: whatever waits, because nothing comes after it. */
  take(now: number, all: boolean): { part: PartId; text: string }[] {
    const ready: { part: PartId; text: string }[] = [];
    for (const [part, port] of this.ports) {
      port.room = Math.min(MOST_AT_ONCE, port.room + (now - port.at) * PER_MS);
      port.at = now;
      if (!port.text || (!all && port.text.length > port.room)) continue;
      ready.push({ part, text: port.cut ? `\n${LEFT_OUT}\n${port.text}` : port.text });
      port.room = Math.max(0, port.room - port.text.length);
      port.text = '';
      port.cut = false;
    }
    return ready;
  }

  /** Another program starts on this board, or on all of them: what the old one said and that is not sent yet is dropped. */
  forget(part?: PartId): void {
    if (part === undefined) this.ports.clear();
    else this.ports.delete(part);
  }
}
