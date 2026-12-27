// The 3D view of a board or a part: the picture, the camera that the user turns, and what is under the pointer.
// This file and what it uses are loaded only when the Library screen is opened, because Three.js is large.
//
// A picture is drawn only when something changed: the view, the size, the marks or a light.
import {
  CanvasTexture,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RingGeometry,
  Scene,
  ShadowMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
  type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { calmMotion } from '../app/theme.ts';
import { soon } from '../core/frame.ts';
import { WheelKind } from '../logic/view.ts';
import type { Item } from './items.ts';
import type { Labels } from './labels.ts';
import { makeLook, readPalette, type Look } from './look.ts';
import { build3d, type Model3d, type PinSpot } from './model3d.ts';
import type { BoardLight, MaskColour } from './model.ts';
import { between, eyeOf, FOV, moved, sameView, turned, upOf, viewOf, zoomed, type Orbit, type ViewName } from './orbit.ts';
import { paintFloor, paintTag } from './paint.ts';
import { hit, type Target } from './shape.ts';

export interface View3dEvents {
  /** The pointer is over a pin, over a part of the board, or over neither. `x` and `y` are in the window. */
  over(target: Target | null, x: number, y: number): void;
  /** A pin was clicked. */
  pick(pin: string): void;
}

export interface View3d {
  /** Shows a board or a part, from the start view. */
  show(item: Item, colour: MaskColour): void;
  /** The names of the pins round the model, or none. */
  names(on: boolean): void;
  /** The picked pin, with its name tag. */
  mark(pin: string | null): void;
  /** The pin that is pointed at, here or in the table. */
  point(pin: string | null): void;
  /** Asks how bright each light is, and draws again only if one changed. */
  lights(level: (light: BoardLight) => number): void;
  view(name: ViewName): void;
  zoom(factor: number): void;
  /** The colours of the window changed. */
  themed(): void;
  dispose(): void;
}

/** How long a change of view takes, in milliseconds. */
const GLIDE = 320;
/** Radians for each dot the pointer moves, and for each press of an arrow key. */
const TURN = 0.008;
const KEY_TURN = Math.PI / 12;
/** A press that moves less than this many dots is a click. */
const CLICK = 4;

/**
 * Throws when this computer cannot draw 3D.
 * `soft`: the pictures are worked out by the processor, not by a graphics card. Then every dot is expensive,
 * so the picture is drawn with far fewer of them while the board is being turned, and sharp again when it rests.
 * The room that metal mirrors is left out as well: making it alone takes such a computer several seconds.
 */
export function makeView3d(canvas: HTMLCanvasElement, labels: Labels, events: View3dEvents, soft = false): View3d {
  const renderer = new WebGLRenderer({ canvas, antialias: !soft, powerPreference: 'high-performance' });
  const dots = soft ? 1 : Math.min(devicePixelRatio, 2);
  let dotsNow = dots;
  renderer.setPixelRatio(dots);
  renderer.shadowMap.enabled = true;
  // The shadow is the same from every side, so it is made once for each board and not for each picture.
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = NeutralToneMapping;
  const sharp = soft ? 1 : renderer.capabilities.getMaxAnisotropy();

  const scene = new Scene();
  let mirrored: WebGLRenderTarget | null = null;
  if (!soft) {
    // Metal only looks like metal when it has a room to mirror. This one is made in code.
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    mirrored = pmrem.fromScene(room, 0.04);
    scene.environment = mirrored.texture;
    scene.environmentIntensity = 0.55;
    room.dispose();
    pmrem.dispose();
  }

  const camera = new PerspectiveCamera(FOV, 1, 1, 2000);
  const sky = new HemisphereLight();
  // Without the room, the sky gives the light that the room would have given.
  sky.intensity = soft ? 1.5 : 0.35;
  const sun = new DirectionalLight();
  sun.intensity = 1.9;
  sun.castShadow = true;
  sun.shadow.mapSize.set(soft ? 1024 : 2048, soft ? 1024 : 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 2.5;
  const fill = new DirectionalLight();
  fill.intensity = 0.3;
  // A weak light from under the table, so that the underside of the board can be looked at too.
  const low = new DirectionalLight();
  low.intensity = soft ? 1.2 : 0.6;
  low.position.set(0.3, -1, 0.4);
  const floor = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.3 }));
  floor.receiveShadow = true;
  scene.add(sky, sun, sun.target, fill, low, floor);

  // The marks lie over everything, so a pin is also found when a part stands in front of it.
  const over = { depthTest: false, depthWrite: false, transparent: true, side: DoubleSide } as const;
  const ring = (inner: number, outer: number): Mesh<RingGeometry, MeshBasicMaterial> => {
    const mesh = new Mesh(new RingGeometry(inner, outer, 48), new MeshBasicMaterial(over));
    mesh.visible = false;
    mesh.renderOrder = 10;
    scene.add(mesh);
    return mesh;
  };
  const pointed = ring(1.5, 1.85);
  const marked = ring(1.45, 2.25);
  const tag = new Sprite(new SpriteMaterial({ ...over, sizeAttenuation: false }));
  tag.center.set(0.5, -0.45);
  tag.visible = false;
  tag.renderOrder = 11;
  scene.add(tag);

  let look: Look | null = null;
  let item: Item | null = null;
  let model: Model3d | null = null;
  let named = true;
  let backdrop: Texture | null = null;
  let colour: MaskColour = 'green';
  let orbit: Orbit = viewOf('start', [0, 0, 0], 50, 1);
  let glide: { from: Orbit; to: Orbit; start: number } | null = null;
  let middle: readonly [number, number, number] = [0, 0, 0];
  let radius = 50;
  let markedPin: string | null = null;
  let pointedPin: string | null = null;
  let tagFor = '';
  let size: readonly [number, number] = [0, 0];
  let sized = false;
  let gone = false;
  let draws = 0;
  let moving = false;
  let still: ReturnType<typeof setTimeout> | undefined;

  const redraw = (): void => soon(draw);
  const aspect = (): number => (size[1] > 0 ? size[0] / size[1] : 1);

  const applyColours = (): void => {
    look?.dispose();
    backdrop?.dispose();
    const palette = readPalette(canvas);
    look = makeLook(palette, true, !soft);
    backdrop = new CanvasTexture(paintFloor(palette));
    backdrop.colorSpace = SRGBColorSpace;
    scene.background = backdrop;
    sky.groundColor.set(palette.floor);
    pointed.material.color.set(palette.point);
    marked.material.color.set(palette.mark);
    tagFor = '';
  };

  const build = (next: Item): void => {
    const started = performance.now();
    if (model) {
      scene.remove(model.object);
      model.dispose();
    }
    item = next;
    model = look && build3d(next, look, colour, sharp);
    if (!model) return;
    scene.add(model.object);
    const { min, max } = model.bounds;
    middle = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    // The names stand round a part, and need room in the picture too.
    radius = (Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2) * (next.board ? 1 : 1.3);
    for (const mesh of [pointed, marked]) mesh.scale.setScalar(Math.min(1, Math.max(0.35, radius / 32)));
    floor.position.set(middle[0], min[1] - 0.05, middle[2]);
    floor.scale.setScalar(radius * 8);
    // The light comes from the upper left, as on a desk lamp, and its shadow box holds just the board.
    sun.position.set(middle[0] - radius * 0.7, middle[1] + radius * 2, middle[2] + radius * 0.5);
    sun.target.position.set(...middle);
    fill.position.set(middle[0] + radius, middle[1] + radius * 0.6, middle[2] - radius);
    const cam = sun.shadow.camera;
    [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = [-radius * 1.3, radius * 1.3, radius * 1.3, -radius * 1.3, radius * 0.2, radius * 5];
    cam.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    canvas.dataset.board = next.id;
    canvas.dataset.pieces = String(model.pieces);
    canvas.dataset.built = (performance.now() - started).toFixed(1);
  };

  /** Where a pin is touched: its upper end, or its lower end when the board is seen from below. */
  const endOf = (pin: PinSpot): Vector3 => new Vector3(...(orbit.tilt > Math.PI / 2 ? pin.bottom : pin.top));
  /** Where a point is in the picture. */
  const onScreen = (at: Vector3): readonly [x: number, y: number, depth: number] => {
    const p = at.clone().project(camera);
    return [((p.x + 1) / 2) * size[0], ((1 - p.y) / 2) * size[1], p.z];
  };
  const home = (): ViewName => (item?.board ? 'start' : 'part');
  const placeNames = (): void => {
    if (!model || !named) return;
    const asks = model.pins.map((pin) => {
      const at = endOf(pin);
      const [x, y, depth] = onScreen(at);
      const [ox, oy] = onScreen(at.add(new Vector3(...pin.out)));
      return { id: pin.id, x, y, out: [ox - x, oy - y] as const, depth };
    });
    // The picked pin has its name first, then those in front of the others.
    asks.sort((a, b) => Number(b.id === markedPin) - Number(a.id === markedPin) || a.depth - b.depth);
    labels.place(asks, size);
  };

  const place = (mesh: Mesh, pin: string | null): Vector3 | null => {
    const spot = model?.pins.find((p) => p.id === pin);
    const at = spot ? endOf(spot) : null;
    mesh.visible = at !== null;
    if (at) mesh.position.copy(at);
    // The rings face the viewer, so they are round from every side.
    mesh.quaternion.copy(camera.quaternion);
    return at;
  };

  const draw = (): void => {
    if (gone || !model || !look) return;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    // Hidden, as when another screen is in front: nothing to draw, and it is asked again when it comes back.
    if (!w || !h) return;
    const want = soft && moving ? 0.4 : dots;
    if (w !== size[0] || h !== size[1] || !sized || want !== dotsNow) {
      const first = !sized;
      dotsNow = want;
      renderer.setPixelRatio(want);
      size = [w, h];
      sized = true;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // The first picture, and any picture before the user has changed the view, shows the whole board.
      if (first) orbit = viewOf(home(), middle, radius, aspect());
    }
    if (glide) {
      const t = Math.min(1, (performance.now() - glide.start) / GLIDE);
      orbit = between(glide.from, glide.to, t);
      if (t < 1) redraw();
      else glide = null;
    }
    camera.position.set(...eyeOf(orbit));
    camera.up.set(...upOf(orbit));
    camera.lookAt(...orbit.target);
    camera.near = Math.max(0.5, orbit.distance - radius * 3);
    camera.far = orbit.distance + radius * 6;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    place(pointed, pointedPin === markedPin ? null : pointedPin);
    const at = place(marked, markedPin);
    // With all the names round the model, the picked one is marked among them.
    tag.visible = at !== null && !named;
    if (at && markedPin !== null) {
      const name = item?.pins.find((p) => p.id === markedPin)?.name ?? '';
      if (name !== tagFor) {
        tag.material.map?.dispose();
        const [picture, wide] = paintTag(name, look.palette);
        tag.material.map = new CanvasTexture(picture);
        tag.material.map.colorSpace = SRGBColorSpace;
        tag.material.needsUpdate = true;
        tag.scale.set(0.036 * wide, 0.036, 1);
        tagFor = name;
      }
      tag.position.copy(at);
    }

    placeNames();
    const started = performance.now();
    renderer.render(scene, camera);
    // For the tests, and for measuring by hand: what the picture shows, how many were drawn and how long the last one took.
    canvas.dataset.eye = `${Math.round((orbit.around * 180) / Math.PI)},${Math.round((orbit.tilt * 180) / Math.PI)},${Math.round(orbit.distance)}`;
    canvas.dataset.lights = model.lights.map((l) => `${l.from}=${l.level.toFixed(2)}`).join(' ');
    canvas.dataset.drawn = String(++draws);
    canvas.dataset.ms = (performance.now() - started).toFixed(1);
    canvas.dataset.memory = `${renderer.info.memory.geometries},${renderer.info.memory.textures}`;
    canvas.dataset.markedAt = at ? onScreen(at).slice(0, 2).map(Math.round).join() : '';
  };

  const go = (to: Orbit, glides = true): void => {
    // Without a graphics card a glide would stutter: there the view jumps.
    if (glides && !soft && !calmMotion.matches && sized && !sameView(orbit, to)) glide = { from: orbit, to, start: performance.now() };
    else [orbit, glide] = [to, null];
    redraw();
  };
  /** The user is turning, moving or zooming with the pointer. */
  const change = (next: Orbit): void => {
    go(next, false);
    if (!soft) return;
    // Coarse while it moves, fine again once it rests.
    moving = true;
    clearTimeout(still);
    still = setTimeout(() => {
      moving = false;
      redraw();
    }, 180);
  };

  // The pointer

  const ray = new Raycaster();
  const under = (e: PointerEvent | MouseEvent): Target | null => {
    if (!model) return null;
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const found = hit(model.targets, ray.ray.origin.toArray(), ray.ray.direction.toArray());
    return found && (found.pin !== undefined || found.solid !== undefined) ? found : null;
  };
  /** How long one dot of the screen is at the point looked at. */
  const dot = (): number => (2 * orbit.distance * Math.tan((FOV * Math.PI) / 360)) / Math.max(1, size[1]);

  const fingers = new Map<number, { x: number; y: number }>();
  let press: { x: number; y: number; far: boolean; moves: boolean } | null = null;
  let spread = 0;
  const down = (e: PointerEvent): void => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    press = { x: e.clientX, y: e.clientY, far: false, moves: e.button !== 0 || e.shiftKey };
    spread = 0;
    canvas.focus({ preventScroll: true });
  };
  const move = (e: PointerEvent): void => {
    const last = fingers.get(e.pointerId);
    if (!last || !press) {
      events.over(under(e), e.clientX, e.clientY);
      return;
    }
    const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK) press.far = true;
    if (!press.far) return;
    events.over(null, 0, 0);
    if (fingers.size === 2) {
      // Two fingers: apart or together zooms, side by side moves.
      const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const now = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread) change(zoomed(moved(orbit, (-dx * dot()) / 2, (dy * dot()) / 2, radius), now / spread, radius));
      spread = now;
    } else if (press.moves) change(moved(orbit, -dx * dot(), dy * dot(), radius));
    else change(turned(orbit, -dx * TURN, -dy * TURN));
  };
  const up = (e: PointerEvent): void => {
    const was = press;
    fingers.delete(e.pointerId);
    spread = 0;
    if (fingers.size === 0) press = null;
    if (!was || was.far || was.moves || e.type !== 'pointerup') return;
    const pin = under(e)?.pin;
    if (pin !== undefined) events.pick(pin);
  };
  const wheels = new WheelKind();
  const wheel = (e: WheelEvent): void => {
    e.preventDefault();
    // Two fingers pinched on a touchpad arrive as a wheel with Ctrl held.
    if (e.ctrlKey) change(zoomed(orbit, Math.exp(-e.deltaY * 0.012), radius));
    else if (wheels.isWheel(e)) change(zoomed(orbit, Math.exp(-(e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY) * 0.0016), radius));
    else if (e.shiftKey) change(moved(orbit, e.deltaX * dot(), -e.deltaY * dot(), radius));
    else change(turned(orbit, e.deltaX * TURN, e.deltaY * TURN));
  };
  const key = (e: KeyboardEvent): void => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    const [x, y] = way as [number, number];
    if (e.shiftKey) change(moved(orbit, (x * radius) / 8, (-y * radius) / 8, radius));
    else change(turned(orbit, x * KEY_TURN, y * KEY_TURN));
  };
  const leave = (): void => events.over(null, 0, 0);
  const menu = (e: Event): void => e.preventDefault();
  const lost = (e: Event): void => e.preventDefault();
  const back = (): void => {
    renderer.shadowMap.needsUpdate = true;
    redraw();
  };
  const listeners: readonly (readonly [string, (e: never) => void, AddEventListenerOptions?])[] = [
    ['pointerdown', down],
    ['pointermove', move],
    ['pointerup', up],
    ['pointercancel', up],
    ['pointerleave', leave],
    ['wheel', wheel, { passive: false }],
    ['keydown', key],
    ['contextmenu', menu],
    ['webglcontextlost', lost],
    ['webglcontextrestored', back],
  ];
  for (const [name, listener, options] of listeners) canvas.addEventListener(name, listener as EventListener, options);
  // Fires when the canvas gets its size, changes it, or comes back from being hidden.
  const watcher = new ResizeObserver(redraw);
  watcher.observe(canvas);
  applyColours();

  return {
    show(next, mask) {
      colour = mask;
      build(next);
      labels.show(next.pins);
      [markedPin, pointedPin] = [null, null];
      go(viewOf(home(), middle, radius, aspect()), false);
    },
    mark(pin) {
      if (pin === markedPin) return;
      markedPin = pin;
      labels.mark(pin);
      redraw();
    },
    point(pin) {
      if (pin === pointedPin) return;
      pointedPin = pin;
      labels.point(pin);
      redraw();
    },
    names(on) {
      named = on;
      labels.el.hidden = !on;
      redraw();
    },
    lights(level) {
      let changed = false;
      for (const light of model?.lights ?? []) {
        const now = Math.min(1, Math.max(0, level(light)));
        if (Math.abs(now - light.level) < 0.004) continue;
        light.level = now;
        changed = true;
      }
      if (changed) redraw();
    },
    view: (name) => go(viewOf(name === 'start' ? home() : name, middle, radius, aspect())),
    zoom: (factor) => go(zoomed(glide?.to ?? orbit, factor, radius)),
    themed() {
      const levels = new Map(model?.lights.map((l) => [l.solid, l.level]));
      applyColours();
      if (!item) return;
      build(item);
      for (const light of model?.lights ?? []) light.level = levels.get(light.solid) ?? 0;
      redraw();
    },
    dispose() {
      gone = true;
      clearTimeout(still);
      watcher.disconnect();
      for (const [name, listener, options] of listeners) canvas.removeEventListener(name, listener as EventListener, options);
      model?.dispose();
      look?.dispose();
      backdrop?.dispose();
      tag.material.map?.dispose();
      for (const thing of [tag.material, pointed.geometry, pointed.material, marked.geometry, marked.material, floor.geometry, floor.material, sun.shadow]) thing.dispose();
      mirrored?.dispose();
      renderer.dispose();
    },
  };
}
