// Our own icons: strokes on a 24 × 24 square, in the colour of the text beside them.
import { svg } from './dom.ts';

const ICONS = {
  circuit: 'M2 12h4l2-5 3 10 3-10 3 10 1-5h4',
  fresh: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6',
  open: 'M3 6h6l2 2h10v11H3zM3 11h18',
  save: 'M4 4h13l3 3v13H4zM8 4v5h8V4M7 20v-7h10v7',
  undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H9',
  redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  moon: 'M19 14A8 8 0 0 1 10 5a8 8 0 1 0 9 9z',
  search: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15 15l6 6',
  help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17.5v.5M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
  power: 'M12 3v9M7 6a8 8 0 1 0 10 0',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l13 8-13 8z',
  reset: 'M5 12a7 7 0 1 0 3-6M8 2v4h4',
  pointer: 'M5 3l14 8-6 2-3 6z',
  wire: 'M3 18h7V7h11M3 16v4M21 5v4',
  turn: 'M19 12a7 7 0 1 1-3-6M16 2v4h-4',
  mirror: 'M12 3v18M9 7L3 17h6zM15 7l6 10h-6z',
  copies: 'M8 8h12v12H8zM16 8V4H4v12h4',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 11v6M12 7v.5',
  warn: 'M12 3L2 20h20zM12 9v6M12 17v.5',
  danger: 'M8 2h8l6 6v8l-6 6H8l-6-6V8zM12 7v6M12 16v.5',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  build: 'M13 3l8 8-3 3-8-8zM12 10l-8 8 2 2 8-8',
  stop: 'M6 6h12v12H6z',
  debug: 'M4 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0M13 12h8M17 8l4 4-4 4',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  board: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  packs: 'M5 4h13v16H5zM9 4v16M12 8h3',
  check: 'M5 12l5 5 9-10',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  plot: 'M4 4v16h16M7 15l4-5 3 3 5-7',
  ask: 'M4 4h16v12h-9l-5 4v-4H4zM8 8h8M8 12h5',
  send: 'M4 12l16-8-6 16-2-7z',
} as const;

export type IconName = keyof typeof ICONS;

export const icon = (name: IconName): SVGElement =>
  svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true', focusable: 'false' }, svg('path', { d: ICONS[name] }));
