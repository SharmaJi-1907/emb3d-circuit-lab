// Putting MicroPython on a real board: which one, over which port or drive, how much is downloaded, and what is lost.
import type { BoardId, CodeEvent, CodeTools, Firmware, Outcome, Port } from '@anu/contract';
import { openDialog } from '../app/dialogs.ts';
import { attr, h, setText } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import type { Signal } from '../core/signal.ts';
import { sizeText } from '../logic/values.ts';

export interface FirmwareNeeds {
  readonly code: CodeTools;
  readonly events: Signal<CodeEvent>;
  readonly board: BoardId;
  /** The port chosen on the screen, or an empty text. */
  readonly port: string;
  /** Closes the serial monitor of a port, so that the firmware can be written through it. */
  letGo(port: string): Promise<void>;
}

/** The drive of a board comes and goes with its button, so it is looked for as long as the window is open. */
const LOOK_EVERY = 1000;
const textOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Something unexpected went wrong.');

export async function showFirmware({ code, events, board, port, letGo }: FirmwareNeeds): Promise<void> {
  const all = await code.firmware();
  let ports: readonly Port[] = await code.ports().catch(() => []);
  let working = false;

  const which = h('select', { class: 'field', id: 'firmware-which', onchange: () => show() }, ...all.map((f) => h('option', { value: f.id }, f.name)));
  which.value = all.find((f) => f.boards.includes(board))?.id ?? all[0]?.id ?? '';
  const place = h('select', { class: 'field', id: 'firmware-place', onchange: () => show() });
  const steps = h('ol', { class: 'how-to' });
  const size = h('p', { class: 'soft' });
  const failed = h('p', { class: 'error', role: 'alert', hidden: true });
  const done = h('p', { class: 'verdict', 'data-look': 'good', role: 'status', hidden: true });
  const told = h('span', {});
  const bar = h('progress', { class: 'working', max: 1 });
  const busy = h('div', { class: 'busy', role: 'status', hidden: true }, told, bar);
  const go = h('button', { type: 'button', class: 'button main', onclick: () => void install() }, 'Download and install');
  const close = h('button', { type: 'button', class: 'button', onclick: () => dialog.close() }, 'Close');

  const chosen = (): Firmware | undefined => all.find((f) => f.id === which.value);
  const show = (): void => {
    const f = chosen();
    if (!f) return;
    const places = ports.filter((p) => (p.drive === true) === (f.by === 'drive'));
    const before = place.value || port;
    const none = f.by === 'port' ? 'No board found' : 'No drive found yet';
    place.replaceChildren(...(places.length ? places.map((p) => h('option', { value: p.id }, p.name)) : [h('option', { value: '' }, none)]));
    if (places.some((p) => p.id === before)) place.value = before;
    const lines =
      f.by === 'port'
        ? ['Join the board to this computer with a USB cable that can carry data.', 'Choose its port below.', 'If it does not begin, hold the button BOOT on the board while you press Download and install.']
        : ['Pull the USB cable out of the board.', 'Hold its button BOOTSEL, put the cable back in, then let go. The board shows up as a drive called RPI-RP2.', 'Choose that drive below.'];
    if (steps.dataset.by !== f.by) {
      steps.dataset.by = f.by;
      steps.replaceChildren(...lines.map((line) => h('li', {}, line)));
    }
    setText(size, `MicroPython ${f.version}, ${sizeText(f.download)} to download from micropython.org. It takes the place of everything that is on the board now.`);
    attr(go, 'disabled', working || !places.length);
    attr(which, 'disabled', working);
    attr(place, 'disabled', working);
    attr(close, 'disabled', working);
  };
  const look = async (): Promise<void> => {
    if (working) return;
    ports = await code.ports().catch(() => ports);
    show();
  };
  const install = async (): Promise<void> => {
    const f = chosen();
    if (!f || !place.value || working) return;
    working = true;
    attr(failed, 'hidden', true);
    attr(done, 'hidden', true);
    attr(busy, 'hidden', false);
    setText(told, 'Getting ready…');
    bar.removeAttribute('value');
    show();
    if (f.by === 'port') await letGo(place.value);
    const outcome = await code.installFirmware(f.id, place.value).catch((error: unknown): Outcome => ({ ok: false, text: textOf(error) }));
    working = false;
    attr(busy, 'hidden', true);
    if (outcome.ok) done.replaceChildren(icon('check'), h('strong', {}, 'MicroPython is on the board. Choose its port and press Run on the board.'));
    else setText(failed, outcome.text);
    attr(outcome.ok ? done : failed, 'hidden', false);
    await look();
  };

  const dialog = openDialog(
    'Put MicroPython on a board',
    [
      h('p', {}, 'A board needs this once. After that it understands Python programs.'),
      h('label', { class: 'stack', for: 'firmware-which' }, 'Board', which),
      steps,
      h('label', { class: 'stack', for: 'firmware-place' }, 'Where', place),
      size,
      h('p', { class: 'note', role: 'note' }, 'This is new: Anu’s makers have tested it with a stand-in, but not yet with a real board. If something goes wrong, the board is not broken: the way it starts lies in a part that cannot be written over, so you can try again.'),
      busy,
      done,
      failed,
    ],
    [close, go],
    true,
  );
  dialog.addEventListener('cancel', (e) => {
    if (working) e.preventDefault();
  });
  const quiet = events.on((event) => {
    if (event.type !== 'progress' || !working) return;
    setText(told, event.share === null ? event.text : `${event.text} ${Math.round(event.share * 100)}%`);
    if (event.share === null) bar.removeAttribute('value');
    else bar.value = event.share;
  });
  const timer = setInterval(() => void look(), LOOK_EVERY);
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    quiet();
  });
  show();
  void look();
}
