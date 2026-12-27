#!/usr/bin/env node
// A stand-in for arduino-cli in the tests. It writes down how it was called and answers as `plan.json` in the data
// folder tells it to. It never touches a real board or the internet.
import { spawn } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const data = process.env.ARDUINO_DIRECTORIES_DATA ?? '.';
mkdirSync(data, { recursive: true });
const args = process.argv.slice(2);
const plan = existsSync(join(data, 'plan.json')) ? JSON.parse(readFileSync(join(data, 'plan.json'), 'utf8')) : {};
const words = args.filter((arg, i) => !arg.startsWith('-') && args[i - 1] !== '--config-dir');
const dashes = args.indexOf('--');
const last = dashes < 0 ? undefined : args[dashes + 1];
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(ARDUINO_|LC_ALL$|https?_proxy$)/i.test(key)));
appendFileSync(join(data, 'calls.jsonl'), `${JSON.stringify({ args, env, files: words[0] === 'compile' && last ? readdirSync(last).sort() : undefined })}\n`);

const key = ['core', 'lib', 'board'].includes(words[0]) ? `${words[0]} ${words[1]}` : words[0];
const step = plan[key] ?? {};
const fill = (text) => text.replaceAll('$SKETCH', last ?? '').replaceAll('$DATA', data);

if (key === 'version' && plan.version !== null) process.stdout.write(JSON.stringify({ VersionString: plan.version ?? '1.5.1' }));
if (key === 'monitor' && step.fail) {
  // The port could not be opened: arduino-cli says why and ends, without a word on its output.
  process.stderr.write(step.fail);
  process.exitCode = 1;
} else if (key === 'monitor') {
  process.stdout.write(`open ${args[args.indexOf('--port') + 1]} ${args[args.indexOf('--config') + 1]}\n`);
  for (let n = 0; n < (step.flood ?? 0); n++) process.stdout.write(`${String(n).padStart(6, '0')} ${'x'.repeat(1000)}\n`);
  process.stdin.on('data', (piece) => process.stdout.write(`echo:${piece}`));
  process.stdin.on('end', () => process.exit(0));
  if (step.dies) setTimeout(() => (process.stderr.write(step.dies), process.exit(1)), step.after ?? 50);
} else if (step.hang) {
  // Like a build: it starts another program and waits for it.
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  writeFileSync(join(data, 'pids'), `${process.pid} ${child.pid}`);
  // A program that does not listen to a polite request must still be ended.
  if (step.stubborn) process.on('SIGTERM', () => {});
  setInterval(() => {}, 1000);
} else {
  if (step.pid) writeFileSync(join(data, 'pids'), String(process.pid));
  if (key === 'compile') mkdirSync(args[args.indexOf('--build-path') + 1], { recursive: true });
  if (step.hex !== undefined) writeFileSync(join(args[args.indexOf('--build-path') + 1], 'sketch.ino.hex'), step.hex);
  // The program file a debugger reads: a copy of the file named.
  if (step.elf !== undefined) copyFileSync(step.elf, join(args[args.indexOf('--build-path') + 1], 'sketch.ino.elf'));
  for (const [name, text] of Object.entries(step.write ?? {})) writeFileSync(join(data, name), text);
  if (step.out !== undefined) process.stdout.write(fill(typeof step.out === 'string' ? step.out : JSON.stringify(step.out)));
  if (step.err !== undefined) process.stderr.write(fill(step.err));
  setTimeout(() => process.exit(step.code ?? 0), step.after ?? 0);
}
