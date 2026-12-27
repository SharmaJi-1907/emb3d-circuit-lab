// The power switch and everything about time.
import type { Commands } from '../app/commands.ts';
import type { Live } from '../app/live.ts';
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

export function runBar(live: Live, commands: Commands): HTMLElement {
  const word = h('span', { class: 'power-word' });
  const power = h('button', { type: 'button', class: 'power', role: 'switch', 'aria-label': 'Power', title: 'Switch the power on or off (P)', 'data-command': 'power', onclick: () => commands.run('power') }, icon('power'), word);
  const speed = h('select', { class: 'field', onchange: () => live.setSpeed(Number(speed.value)) }, ...SPEEDS.map(([value, text]) => h('option', { value }, text)));
  speed.value = '1';
  const time = h('output', { class: 'time', 'aria-label': 'Simulated time' });
  // Said in full where there is room and to screen readers, and in two words where there is not.
  const slow = h('span', { class: 'slow', hidden: true });
  const slowShort = h('span', { class: 'slow-short', 'aria-hidden': 'true', hidden: true });
  let slowSince = 0;
  let lastShown = 0;

  const state = (): void => {
    attr(power, 'aria-checked', String(live.on));
    setText(word, live.on ? 'Power is on' : 'Power is off');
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
  return h(
    'div',
    { class: 'run-bar', role: 'group', 'aria-label': 'Power and time' },
    power,
    commands.button('pause'),
    commands.button('reset'),
    h('label', { class: 'inline' }, h('span', { class: 'word' }, 'Speed'), speed),
    h('span', { class: 'inline' }, h('span', { class: 'word' }, 'Time'), time),
    slow,
    slowShort,
  );
}
