import { describe, expect, it } from 'vitest';
import { isSketchName, languageOf, LANGUAGES, pythonError, starterProgram, whyNot, type LanguageId } from '../src/index.ts';

const BOARDS = ['arduino:avr:uno', 'arduino:avr:mega', 'arduino:avr:micro', 'arduino:mbed_rp2040:pico', 'rp2040:rp2040:rpipico', 'esp32:esp32:esp32', 'esp32:esp32:esp32c3', 'esp8266:esp8266:d1_mini', 'STMicroelectronics:stm32:GenF4:pnum=BLACKPILL_F411CE'];
const allowed = (board: string): LanguageId[] => LANGUAGES.filter(({ id }) => whyNot(id, board) === undefined).map(({ id }) => id);

describe('the languages of a program', () => {
  it('are told by the file it begins with', () => {
    for (const { id, main } of LANGUAGES) {
      expect(isSketchName(main)).toBe(true);
      expect(languageOf(['helper.h', main])?.id).toBe(id);
    }
    expect(languageOf(['helper.h', 'tools.py'])).toBeUndefined();
  });

  it('are offered only where they work, and the others say why', () => {
    expect(allowed('arduino:avr:uno')).toEqual(['arduino', 'cpp', 'c', 'asm']);
    expect(allowed('arduino:mbed_rp2040:pico')).toEqual(['arduino', 'python', 'cpp']);
    expect(allowed('esp32:esp32:esp32')).toEqual(['arduino', 'python', 'cpp']);
    expect(allowed('STMicroelectronics:stm32:GenF1:pnum=BLUEPILL_F103C8')).toEqual(['arduino', 'cpp']);
    // There is a MicroPython for the Pico and the Pico W of the other pack, and none that Anu knows for the Pico 2.
    expect(['rpipico', 'rpipicow', 'rpipico:flash=2097152_0', 'rpipico2', 'rpipico2w'].map((name) => whyNot('python', `rp2040:rp2040:${name}`) === undefined)).toEqual([true, true, true, false, false]);
    for (const board of BOARDS) {
      expect(whyNot('rust', board)).toContain('Not possible yet');
      for (const { id } of LANGUAGES) expect(whyNot(id, board) ?? 'fine').not.toBe('');
    }
  });

  it('begin with a program for the board: its own light, in words of that language', () => {
    for (const board of BOARDS) for (const id of allowed(board)) expect(starterProgram(id, board), `${id} ${board}`).toMatch(/[Bb]link/);
    expect(starterProgram('asm', 'arduino:avr:mega')).toContain('sbi DDRB, LIGHT');
    expect(starterProgram('c', 'arduino:avr:micro')).toContain('#define LIGHT PC7');
    expect(starterProgram('asm', 'arduino:avr:pro:cpu=8MHzatmega328')).toContain('#define TICKS 8000000');
    expect(starterProgram('python', 'rp2040:rp2040:rpipico')).toContain('Pin("LED", Pin.OUT)');
    expect(starterProgram('python', 'esp32:esp32:esp32')).toContain('Pin(2, Pin.OUT)');
  });
});

describe('an error of MicroPython', () => {
  const files = new Set(['main.py', 'tools.py']);
  // As MicroPython 1.29 writes them.
  const traceback = (...lines: string[]): string => ['Traceback (most recent call last):', ...lines, ''].join('\r\n');

  it('is found at the innermost line that is the user’s', () => {
    const text = traceback('  File "<stdin>", line 3, in <module>', '  File "tools.py", line 6, in wrong', '  File "asyncio/core.py", line 1, in run', 'ZeroDivisionError: divide by zero');
    expect(pythonError(text, files)).toEqual({ level: 'error', file: 'tools.py', line: 6, column: 1, text: 'ZeroDivisionError: divide by zero', hint: 'Something is divided by zero here.' });
    expect(pythonError(traceback('  File "<stdin>", line 3', 'SyntaxError: invalid syntax'), files)).toMatchObject({ file: 'main.py', line: 3, hint: expect.stringContaining('colon') });
    expect(pythonError(traceback('  File "/tools.py", line 2, in <module>', "NameError: name 'x' isn't defined"), files)).toMatchObject({ file: 'tools.py', line: 2, hint: expect.stringContaining('The name x is not known') });
  });

  it('keeps its text when the line or the kind is not known', () => {
    expect(pythonError(traceback('  File "other.py", line 9, in f', 'OSError: [Errno 5] EIO'), files)).toEqual({ level: 'error', file: null, line: 0, column: 1, text: 'OSError: [Errno 5] EIO' });
  });

  it('is none when the program just ended, or was stopped', () => {
    for (const text of ['', '\r\n', traceback('  File "<stdin>", line 4, in <module>', 'KeyboardInterrupt: '), traceback('  File "<stdin>", line 4, in <module>', 'SystemExit: ')]) expect(pythonError(text, files)).toBeNull();
  });
});
