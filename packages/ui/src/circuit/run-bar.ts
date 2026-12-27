// Run and Stop for the top bar, and everything about time for the status bar.
import type { Commands } from '../app/commands.ts';
import type { Live } from '../app/live.ts';
import type { Run } from '../app/run.ts';
import { attr, h, setText } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { showTime } from '../logic/values.ts';

const SPEEDS = [
  [0.0001, '10,000 × slower'],
  [0.001, '1,000 × slower'],
  [0.01, '100 × slower'],
  [0.1, '10 × slower'],
  [1, 'Real time'],
  [10, '10 × faster'],
] as const;

/** It counts as too slow only after this long, so one slow moment shows nothing. */
const SLOW_AFTER = 1000;
const EVERY = 80;

/** The one big button of the window. Its word says what a click does; the switch behind it says whether the power is on. */
export function runButton(live: Live, commands: Commands, run: Run): HTMLElement {
  const word = h('span', { class: 'run-word' });
  const picture = h('span', { class: 'run-icon' });
  const el = h('button', { type: 'button', class: 'run', role: 'switch', title: 'Run or stop the simulation, with the program of its board (P)', 'data-command': 'power', onclick: () => commands.run('power') }, picture, word);
  const state = (): void => {
    const says = run.building ? 'Building…' : live.on ? 'Stop' : 'Run';
    attr(el, 'aria-checked', String(live.on));
    attr(el, 'data-building', run.building ? 'yes' : null);
    // The name holds the word on the button, for people who speak to their computer, and "power", which is what the switch is.
    attr(el, 'aria-label', run.building ? 'Building the program. Stop it: the power is off' : live.on ? 'Stop: the power is on' : 'Run: the power is off');
    if (word.textContent !== says) picture.replaceChildren(icon(says === 'Run' ? 'play' : 'stop'));
    setText(word, says);
  };
  live.stateChanged.on(state);
  run.changed.on(state);
  state();
  return el;
}

/** What the simulation is doing, how fast, and how far it has come. */
export function runStatus(live: Live): HTMLElement {
  const word = h('span', { class: 'run-state' });
  const speed = h('select', { class: 'field quiet', 'aria-label': 'Speed', title: 'How fast simulated time runs', onchange: () => live.setSpeed(Number(speed.value)) }, ...SPEEDS.map(([value, text]) => h('option', { value }, text)));
  speed.value = '1';
  const time = h('output', { class: 'time', 'aria-label': 'Simulated time', title: 'Simulated time' });
  // Said in full where there is room and to screen readers, and in two words where there is not.
  const slow = h('span', { class: 'slow', hidden: true });
  const slowShort = h('span', { class: 'slow-short', 'aria-hidden': 'true', hidden: true });
  let slowSince = 0;
  let lastShown = 0;
  const el = h('div', { class: 'run-bar', role: 'group', 'aria-label': 'Simulation' }, word, speed, time, slow, slowShort);

  const state = (): void => {
    const now = !live.on ? 'off' : live.paused ? 'paused' : 'running';
    attr(el, 'data-state', now);
    setText(word, now === 'off' ? 'Stopped' : now === 'paused' ? 'Paused' : 'Running');
    speed.value = String(live.speed);
    slowSince = 0;
    values();
  };
  const values = (): void => {
    const { frame } = live;
    lastShown = performance.now();
    setText(time, frame ? showTime(frame.time, live.speed) : '—');
    const behind = frame?.running === true && !live.paused && frame.rate < live.speed * 0.9;
    if (!behind) slowSince = 0;
    else slowSince ||= performance.now();
    const say = behind && performance.now() - slowSince > SLOW_AFTER;
    attr(slow, 'hidden', !say);
    attr(slowShort, 'hidden', !say);
    if (say && frame) {
      const share = Math.max(1, Math.round((frame.rate / live.speed) * 100));
      setText(slow, `Running at ${share} % of ${live.speed === 1 ? 'real time' : 'the chosen speed'}`);
      setText(slowShort, `Slow: ${share} %`);
      attr(slowShort, 'title', slow.textContent);
    }
  };
  live.stateChanged.on(state);
  live.changed.on(() => {
    // Off, paused or a reset: at once. While running, no faster than anybody can read.
    if (!live.frame?.running || performance.now() - lastShown > EVERY) values();
  });
  state();
  return el;
}
