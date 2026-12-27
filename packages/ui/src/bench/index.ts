// The bench: the open circuit on a breadboard, in 3D.
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { attr, h, setText } from '../core/dom.ts';
import { makeTip } from './tip.ts';
import type { BenchView } from './view.ts';

export interface BenchParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly commands: Commands;
  say(text: string): void;
}

export interface Bench {
  /** Fills the place it is put in. */
  readonly el: HTMLElement;
  /** On the screen or not. It loads Three.js the first time it is shown, and draws nothing while hidden. */
  show(on: boolean): void;
  fit(): void;
  zoom(by: number): void;
}

export function makeBench(parts: BenchParts): Bench {
  const { editor, commands } = parts;
  let view: BenchView | null = null;
  let asked = false;
  let on = false;

  commands.addFor(
    'circuit',
    { id: 'bench-fit', name: 'Breadboard: show everything', group: 'View', words: ['fit', 'zoom', '3d'], icon: 'fit', run: () => view?.view('fit'), ready: () => view !== null },
    { id: 'bench-top', name: 'Breadboard: from above', group: 'View', words: ['top', '3d'], icon: 'sheet', run: () => view?.view('top'), ready: () => view !== null },
    { id: 'bench-front', name: 'Breadboard: from the front', group: 'View', words: ['3d'], run: () => view?.view('front'), ready: () => view !== null },
    { id: 'bench-3d', name: 'Breadboard: from the corner', group: 'View', words: ['3d', 'start', 'home'], icon: 'cube', run: () => view?.view('3d'), ready: () => view !== null },
    { id: 'bench-closer', name: 'Breadboard: closer', group: 'View', words: ['zoom', '3d'], icon: 'plus', run: () => view?.zoom(1.25), ready: () => view !== null },
    { id: 'bench-further', name: 'Breadboard: further away', group: 'View', words: ['zoom', '3d'], icon: 'minus', run: () => view?.zoom(0.8), ready: () => view !== null },
    { id: 'bench-turn', name: 'Turn on the breadboard', group: 'Circuit', words: ['rotate', '3d'], run: () => view?.turn(), ready: () => view !== null && editor.picked.size > 0 },
    {
      id: 'bench-tidy',
      name: 'Tidy up the breadboard',
      group: 'Circuit',
      words: ['automatic', 'arrange', 'layout', '3d'],
      run: () => void editor.run('Tidy up the breadboard', { do: 'tidy-bench' }),
      ready: () => editor.circuit.bench.size > 0,
    },
  );

  const canvas = h('canvas', {
    class: 'bench-canvas',
    tabindex: 0,
    role: 'img',
    'aria-label': 'The circuit on a breadboard, in 3D',
    'aria-describedby': 'bench-help',
  });
  const help = h(
    'p',
    { id: 'bench-help', class: 'unseen' },
    'Drag to turn the view, Shift and drag to move it, wheel or pinch to zoom. Drag a part to other holes. R turns the picked part. Double-click looks at a part closely. The rails run the whole length here. If yours have a gap in the middle, bridge it with a wire.',
  );
  const note = h('p', { class: 'bench-note soft', role: 'status' });
  const problem = h('p', { class: 'bench-problem', role: 'status' });
  const tool = (id: string): HTMLElement => commands.button(id, { bare: true });
  const views = h('div', { class: 'bench-views', role: 'group', 'aria-label': 'View of the breadboard' }, tool('bench-fit'), tool('bench-top'), tool('bench-3d'), tool('bench-closer'), tool('bench-further'));
  const tip = makeTip();
  const el = h('div', { class: 'bench', 'data-state': 'waiting' }, canvas, views, note, problem, tip.el, help);

  const cannot = (why: string): void => {
    canvas.hidden = true;
    views.hidden = true;
    setText(note, `${why} The breadboard cannot be shown here. The drawing works as before.`);
    attr(el, 'data-state', 'none');
  };
  const start = async (): Promise<void> => {
    setText(note, 'Loading the breadboard…');
    try {
      const { ask3d, makeBenchView } = await import('./view.ts');
      const can = ask3d();
      if ('why' in can) return cannot(can.why);
      view = makeBenchView(canvas, tip, parts, can.soft, (text) => setText(problem, text));
      setText(note, '');
      attr(el, 'data-state', 'ready');
      view.show(on);
    } catch {
      cannot('The 3D view could not be started on this computer.');
    }
    commands.refreshed.emit();
  };

  return {
    el,
    show(now) {
      on = now;
      if (now && !asked) {
        asked = true;
        void start();
      }
      view?.show(now);
    },
    fit: () => view?.view('fit'),
    zoom: (by) => view?.zoom(by),
  };
}
