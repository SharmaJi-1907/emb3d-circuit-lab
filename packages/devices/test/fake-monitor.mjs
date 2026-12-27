#!/usr/bin/env node
// A stand-in for Arduino's serial-monitor helper with a pretend board behind it. It speaks the helper's own language
// (its answers are written as serial-monitor 0.15.0 writes them), and `plan.json` beside it says which board is there:
// `python` answers as MicroPython's REPL does (shared/runtime/pyexec.c, version 1.29), `esp` as an ESP32's boot program
// and then Espressif's stub (docs.espressif.com, "Serial Protocol"), `silent` never says a word.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { inflateSync } from 'node:zlib';

const here = dirname(process.argv[1]);
const plan = JSON.parse(readFileSync(join(here, 'plan.json'), 'utf8'));
const note = (what) => appendFileSync(join(here, 'heard.jsonl'), `${JSON.stringify(what)}\n`);
const answer = (eventType, more = {}) => process.stdout.write(`${JSON.stringify({ eventType, message: 'OK', ...more }, null, 2)}\n`);

let line;
const signals = { dtr: true, rts: true };
const boards = { python, esp, silent: () => ({ hear() {} }) };
const board = boards[plan.board]((data) => line?.write(data));

createInterface({ input: process.stdin }).on('line', async (command) => {
  note(command.replace(/127\.0\.0\.1:\d+/, 'HOST'));
  const [word, ...rest] = command.split(' ');
  if (word === 'HELLO') answer('hello', { protocolVersion: 1 });
  else if (word === 'CONFIGURE') {
    if (rest[0] in signals) {
      signals[rest[0]] = rest[1] === 'on';
      board.signals?.(signals);
    }
    answer('configure');
  } else if (word === 'OPEN') {
    if (plan.refuse) return answer('open', { error: true, message: plan.refuse });
    const [host, port] = rest[0].split(':');
    // Another program on this computer that was quicker than the helper.
    if (plan.intruder) await new Promise((there) => connect(Number(port), host, there).on('error', () => {}));
    line = connect(Number(port), host, () => answer('open'));
    line.on('data', (data) => board.hear(data));
    line.on('error', () => {});
    if (plan.pullOut) setTimeout(() => (answer('port_closed', { message: 'serial port closed' }), line.end()), plan.pullOut);
  }
}).on('close', () => process.exit(0));

function python(say) {
  const kept = join(here, 'files.json');
  const files = existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : {};
  const keep = () => writeFileSync(kept, JSON.stringify(files));
  const PROMPT = '>>> ';
  const HELLO = 'MicroPython v1.29.0 on 2026-08-24; Raspberry Pi Pico with RP2040\r\nType "help()" for more information.\r\n';
  const RAW = 'raw REPL; CTRL-B to exit\r\n>';
  let [raw, typed, opened, running, ignored, paste] = [false, '', undefined, undefined, plan.deaf ?? 0, undefined];
  const WINDOW = 32;
  const take = (code) => {
    note({ ran: code });
    const error = run(code.replaceAll('\r', '\n').trim(), '<stdin>');
    if (error !== undefined) ended(error);
  };
  const bytesOf = (literal) => Buffer.from(literal.replace(/\\x([0-9a-f]{2})/g, (_, code) => String.fromCharCode(Number.parseInt(code, 16))), 'latin1').toString('latin1');
  /** The few lines of Python that Anu and the tests send. Answers with the error, or nothing. */
  const run = (code, name) => {
    let found;
    if (code.startsWith('import os, hashlib')) return '';
    if ((found = /^print\(_anu\('([^']+)'\)\)$/.exec(code))) return say(`${files[found[1]] === undefined ? '' : createHash('sha256').update(files[found[1]], 'latin1').digest('hex')}\r\n`), '';
    if ((found = /^_f = open\('([^']+)', 'wb'\)$/.exec(code))) return (opened = found[1]), (files[opened] = ''), '';
    if ((found = /^_f\.write\(b'(.*)'\)$/.exec(code))) {
      if (plan.full) return 'Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nOSError: [Errno 28] ENOSPC\r\n';
      return (files[opened] += plan.garble ? 'x' : bytesOf(found[1])), say(`${bytesOf(found[1]).length}\r\n`), '';
    }
    if (code === '_f.close()') return keep(), '';
    if ((found = /^try:\n {4}os\.remove\('([^']+)'\)\nexcept OSError:\n {4}pass\nos\.rename\('([^']+)', '([^']+)'\)$/.exec(code))) return (files[found[3]] = files[found[2]]), delete files[found[2]], keep(), '';
    for (const [n, text] of code.split('\n').entries()) {
      if ((found = /^print\('(.*)'\)$/.exec(text))) say(`${found[1]}\r\n`);
      else if (text === 'while True: pass') return (running = { name, line: n + 1 }), undefined;
      else if ((found = /^raise (\w+)\('(.*)'\)$/.exec(text))) return `Traceback (most recent call last):\r\n  File "${name}", line ${n + 1}, in <module>\r\n${found[1]}: ${found[2]}\r\n`;
    }
    return '';
  };
  const ended = (error) => {
    running = undefined;
    if (raw) say(`\x04${error}\x04>`);
    else say(`${error}${HELLO}${PROMPT}`);
  };
  const restart = () => {
    say('MPY: soft reboot\r\n');
    if (raw) return say(RAW);
    const error = files['main.py'] === undefined ? '' : run(Buffer.from(files['main.py'], 'latin1').toString('utf8'), 'main.py');
    if (error !== undefined) ended(error);
  };
  if (plan.starts) (files['main.py'] = plan.starts), run(plan.starts, 'main.py');
  return {
    hear(data) {
      for (const letter of data.toString('latin1')) {
        if (running) {
          if (letter === '\x03' && ignored-- <= 0) ended(`Traceback (most recent call last):\r\n  File "${running.name}", line ${running.line}, in <module>\r\nKeyboardInterrupt: \r\n`);
        } else if (paste !== undefined) {
          // The way with a brake: a mark for every WINDOW bytes that were read.
          if (letter === '\x04') {
            const code = Buffer.from(typed, 'latin1').toString('utf8');
            [paste, typed] = [undefined, ''];
            say('\x04'), take(code);
          } else if (((typed += letter), ++paste > 2 * WINDOW)) say('too much at once'), (paste = -Infinity);
          else if (paste % WINDOW === 0) (paste -= WINDOW), say('\x01');
        } else if (raw && !plan.old && `${typed}${letter}` === '\x05A\x01') (paste = 0), (typed = ''), say(`R\x01${String.fromCharCode(WINDOW, 0)}\x01`);
        else if (letter === '\x03') {
          typed = '';
          if (!raw) say(`\r\n${PROMPT}`);
        } else if (letter === '\x01') (raw = true), (typed = ''), say(`\r\n${RAW}`);
        else if (letter === '\x02') (raw = false), (typed = ''), say(`\r\n${HELLO}${PROMPT}`);
        else if (letter === '\x04' && raw) {
          const code = Buffer.from(typed, 'latin1').toString('utf8');
          typed = '';
          say('OK');
          if (!code.trim()) say('\r\n'), restart();
          else take(code);
        } else if (letter === '\x04') say('\r\n'), restart();
        else if (raw) typed += letter;
        else if (letter === '\r') say(`\r\n${PROMPT}`), (typed = '');
        else (typed += letter), say(letter);
      }
    },
  };
}

function esp(say) {
  const flash = join(here, 'flash.bin');
  const MAGIC = plan.magic ?? 0x00f01d83; // what an ESP32 answers at 0x40001000
  let [waiting, stub, frame, begun, pieces, wasRts] = [false, false, undefined, undefined, [], true];
  const packet = (bytes) => {
    const out = [0xc0];
    for (const byte of bytes) byte === 0xc0 ? out.push(0xdb, 0xdc) : byte === 0xdb ? out.push(0xdb, 0xdd) : out.push(byte);
    say(Buffer.from([...out, 0xc0]));
  };
  const reply = (op, value = 0, data = Buffer.alloc(0), failed = 0) => {
    const tail = Buffer.from(stub ? [failed, 0] : [failed, failed ? 5 : 0, 0, 0]);
    const head = Buffer.alloc(8);
    head.writeUInt8(1, 0), head.writeUInt8(op, 1), head.writeUInt16LE(data.length + tail.length, 2), head.writeUInt32LE(value >>> 0, 4);
    packet(Buffer.concat([head, data, tail]));
  };
  const checked = (body, sum) => body.subarray(16).reduce((all, byte) => all ^ byte, 0xef) === sum;
  const take = (bytes) => {
    const [op, sum, body] = [bytes[1], bytes.readUInt32LE(4), bytes.subarray(8)];
    if (op !== 0x0a && op !== 0x11 && op !== 0x07) note({ op });
    if (op === 0x08) for (let n = 0; n < (stub ? 1 : 8); n++) reply(op);
    else if (op === 0x0a) reply(op, body.readUInt32LE(0) === 0x40001000 ? MAGIC : 0);
    else if (op === 0x14) reply(op, 0, undefined, 1); // an ESP32 does not know this one
    else if (op === 0x07) reply(op, 0, undefined, checked(body, sum) ? 0 : 1);
    else if (op === 0x06) reply(op), (stub = true), packet(Buffer.from('OHAI'));
    else if (op === 0xd0) writeFileSync(flash, Buffer.alloc(0)), reply(op);
    else if (op === 0x10) (begun = { size: body.readUInt32LE(0), at: body.readUInt32LE(12) }), (pieces = []), reply(op);
    else if (op === 0x11) {
      if (plan.breaks) return line.destroy();
      pieces.push(Buffer.from(body.subarray(16))), reply(op, 0, undefined, checked(body, sum) ? 0 : 1);
    } else if (op === 0x12) writeFileSync(flash, inflateSync(Buffer.concat(pieces))), note({ at: begun.at }), reply(op);
    else if (op === 0x13) reply(op, 0, createHash('md5').update(readFileSync(flash)).digest());
    else reply(op);
  };
  return {
    // The two signals as the usual circuit of two transistors joins them to EN and GPIO 0.
    signals({ dtr, rts }) {
      if (wasRts && !rts) {
        waiting = !plan.stubborn && dtr;
        if (waiting) stub = false;
        note(waiting ? 'waits for a program' : 'starts its program');
        say(waiting ? 'rst:0x1 (POWERON_RESET),boot:0x3 (DOWNLOAD_BOOT(UART0/UART1/SDIO_REI_REO_V2))\r\nwaiting for download\r\n' : 'rst:0x1 (POWERON_RESET),boot:0x13 (SPI_FAST_FLASH_BOOT)\r\n');
      }
      wasRts = rts;
    },
    hear(data) {
      if (!waiting) return;
      for (const byte of data) {
        if (byte === 0xc0) {
          if (frame?.length) take(Buffer.from(frame)), (frame = undefined);
          else frame = [];
        } else if (frame) {
          if (frame.escape) frame.push(byte === 0xdc ? 0xc0 : 0xdb), (frame.escape = false);
          else if (byte === 0xdb) frame.escape = true;
          else frame.push(byte);
        }
      }
    },
  };
}
