// A board that sends more than anybody can read, or marks that only MicroPython itself should send.
import type { CodeEvent } from '@anu/contract';
import { describe, expect, it } from 'vitest';
import { Flow } from '../src/flow.ts';
import { PythonBoard } from '../src/python.ts';

type Line = ConstructorParameters<typeof PythonBoard>[0];

/** A board that answers as MicroPython does, and then says what the test wants. */
function board(): { readonly line: Line; say(text: string): void } {
  let hear: (bytes: Uint8Array) => void = () => {};
  const say = (text: string): void => hear(Buffer.from(text, 'latin1'));
  const greeting = 'raw REPL; CTRL-B to exit\r\n>';
  let entered = false;
  const write = async (bytes: Uint8Array): Promise<void> => {
    const text = Buffer.from(bytes).toString('latin1');
    if (text === '\r\x01') {
      entered = true;
      queueMicrotask(() => say(greeting));
    } else if (text === '\x05A\x01') queueMicrotask(() => say('R\x01\x00\x80\x01'));
    else if (text === '\x04') {
      const answer = entered ? `soft reboot\r\n${greeting}` : '\x04';
      queueMicrotask(() => say(answer));
      entered = false;
    }
  };
  return { line: { closed: new Promise<string | undefined>(() => {}), listen: (on: typeof hear) => void (hear = on), write } as unknown as Line, say };
}

describe('a Python program that prints the mark of its own end', () => {
  it('is listened to like any other, and nothing piles up', async () => {
    const events: CodeEvent[] = [];
    const tell = (event: CodeEvent): void => void events.push(event);
    const flow = new Flow(tell);
    const { line, say } = board();
    const python = new PythonBoard(line, flow, tell);
    await python.run(new Map([['main.py', 'print(chr(4))']]));
    say('hello\x04');
    // 64 MB. Kept and searched again for each piece, as it was once, this took minutes.
    const piece = 'x'.repeat(64 * 1024);
    for (let i = 0; i < 1000; i++) say(piece);
    say('the end');
    flow.flush();
    const said = events.flatMap((event) => (event.type === 'serial' ? [event.text] : []));
    expect(said.join('')).toMatch(/the end$/);
    expect(Math.max(...said.map((text) => text.length))).toBeLessThan(300 * 1024);
    expect(events.filter((event) => event.type === 'python-ended')).toEqual([]);
  });

  it('still tells the end and the error of an honest program, whatever the pieces', async () => {
    const events: CodeEvent[] = [];
    const tell = (event: CodeEvent): void => void events.push(event);
    const { line, say } = board();
    const python = new PythonBoard(line, new Flow(tell), tell);
    await python.run(new Map([['main.py', 'nobody()']]));
    for (const letter of 'hi\x04Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nNameError: name \'nobody\' isn\'t defined\r\n\x04>') say(letter);
    expect(events.filter((event) => event.type === 'python-ended')).toMatchObject([{ issues: [{ file: 'main.py', line: 1 }] }]);
  });
});

it('one piece that is too big is cut, and says so', () => {
  const events: CodeEvent[] = [];
  const flow = new Flow((event) => void events.push(event));
  flow.take(`${'x'.repeat(3 * 1024 * 1024)}the end`);
  flow.flush();
  const [event] = events;
  expect(event).toMatchObject({ type: 'serial', text: expect.stringMatching(/skipped[\s\S]*the end$/) });
  expect(event?.type === 'serial' && event.text.length).toBeLessThan(300 * 1024);
});
