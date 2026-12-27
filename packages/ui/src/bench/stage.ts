// The room the bench stands in: the light, the table, the camera that the user turns, and the pointer.
// It knows nothing of circuits. A picture is drawn only when something changed.
import {
  Box3,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
  type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { calmMotion } from '../app/theme.ts';
import { between, eyeOf, FOV, moved, rightOf, sameView, turned, upOf, zoomed, type Orbit, type Vec3 } from '../boards/orbit.ts';
import { soon } from '../core/frame.ts';
import { WheelKind } from '../logic/view.ts';
import { paintRoom, type StageColours } from './look.ts';

export type StageView = 'fit' | 'top' | 'front' | '3d';

export interface StageEvents {
  /** The pointer moves with no button held, or left (null). */
  hover(e: PointerEvent | null): void;
  /** A press began. True: it is on something that takes it, so the camera does not move. */
  grab(e: PointerEvent): boolean;
  /** A taken press moved further than a click does. */
  drag(e: PointerEvent): void;
  /** A taken press ended. `dragged`: it had moved. `cancelled`: the system took the pointer away. */
  drop(e: PointerEvent, dragged: boolean, cancelled: boolean): void;
  /** A click on something that did not take the press, or on nothing. */
  click(e: PointerEvent): void;
  doubleClick(e: MouseEvent): void;
  /** A key that is not for the camera. True: it was used. */
  key(e: KeyboardEvent): boolean;
  /** A picture was drawn. */
  drawn(): void;
}

export interface Stage {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** No graphics card: pictures are expensive. */
  readonly soft: boolean;
  /** The best filtering of printed pictures this computer has. */
  readonly sharp: number;
  /** `more`: another change follows at once (something is moving), so this picture need not be the sharp one. */
  redraw(more?: boolean): void;
  /** Something that throws a shadow moved. */
  shadows(): void;
  /** Everything there is, and the part of it that is in use. Until the user changes the view, the camera shows what is in use. */
  holds(all: Box3, used: Box3): void;
  view(name: StageView): void;
  zoom(factor: number): void;
  /** Looks at one thing from close by. */
  focus(box: Box3): void;
  /** The line of sight under the pointer. */
  ray(e: MouseEvent): Raycaster;
  /** Where on the screen a place in the room is, in dots of the canvas. */
  spot(at: Vector3): readonly [x: number, y: number];
  themed(colours: StageColours): void;
  dispose(): void;
}

const GLIDE = 320;
const TURN = 0.008;
const KEY_TURN = Math.PI / 12;
const CLICK = 4;
/** How the bench is seen at first: a little from the right, and steeply from above the front edge. */
const START = { around: 0.13, tilt: 0.6 } as const;
/** What is looked at fills about four fifths of the picture. */
const AIR = 1.08;
/** A picture that stays is drawn with this many dots for each dot of the screen at least, so its edges are smooth. */
const SHARP = 2;
/** How long nothing must move before the sharp picture is drawn, in milliseconds. */
const REST = 180;
/** Never from below the table. */
const LOWEST = 1.5;

/** Throws when this computer cannot draw 3D. */
export function makeStage(canvas: HTMLCanvasElement, events: StageEvents, soft: boolean, colours: StageColours): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: !soft, powerPreference: 'high-performance' });
  // While something moves every dot costs time, most of all without a graphics card.
  const quick = soft ? 0.5 : Math.min(devicePixelRatio, 2);
  const dots = soft ? SHARP : Math.min(Math.max(SHARP, devicePixelRatio * 1.5), 3);
  let dotsNow = dots;
  renderer.setPixelRatio(dots);
  renderer.shadowMap.enabled = true;
  // Shadows change only when a part moves, so they are not made again for every picture.
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  let mirrored: WebGLRenderTarget | null = null;
  if (!soft) {
    // Metal legs only look like metal when they have a room to mirror. This one is made in code.
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    mirrored = pmrem.fromScene(room, 0.04);
    scene.environment = mirrored.texture;
    scene.environmentIntensity = 0.55;
    room.dispose();
    pmrem.dispose();
  }
  const camera = new PerspectiveCamera(FOV, 1, 1, 4000);
  const sky = new HemisphereLight('#ffffff', '#7a8088', soft ? 1.3 : 0.45);
  const sun = new DirectionalLight('#fff4e6', 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(soft ? 1024 : 2048, soft ? 1024 : 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.08;
  sun.shadow.radius = 4;
  // A weak second light from the front, so the sides that face the viewer are not in the dark.
  const fill = new DirectionalLight('#ffffff', 0.6);
  const floor = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.3 }));
  floor.receiveShadow = true;
  scene.add(sky, sun, sun.target, fill, fill.target, floor);

  let backdrop: Texture | null = null;
  const paint = (now: StageColours): void => {
    backdrop?.dispose();
    backdrop = new CanvasTexture(paintRoom(now));
    backdrop.colorSpace = SRGBColorSpace;
    scene.background = backdrop;
  };
  paint(colours);

  let box = new Box3(new Vector3(-80, -9, -30), new Vector3(80, 10, 30));
  let used = box.clone();
  let radius = 90;
  let orbit: Orbit = { target: [0, 0, 0], distance: 300, ...START };
  let glide: { from: Orbit; to: Orbit; start: number } | null = null;
  /** The user has not chosen a view yet, so the camera follows what there is to see. */
  let follows = true;
  let size: readonly [number, number] = [0, 0];
  let gone = false;
  let draws = 0;
  let moving = false;
  let still: ReturnType<typeof setTimeout> | undefined;

  /** Coarse while things move, sharp again once they rest. */
  const stir = (): void => {
    moving = true;
    clearTimeout(still);
    still = setTimeout(() => {
      moving = false;
      soon(draw);
    }, REST);
  };
  const redraw = (more = false): void => {
    if (more) stir();
    soon(draw);
  };
  const aspect = (): number => (size[1] > 0 ? size[0] / size[1] : 1.5);

  /** The view from these angles that just holds a box. */
  const viewOf = (of: Box3, around: number, tilt: number, air = AIR): Orbit => {
    const middle = of.getCenter(new Vector3());
    const at: Orbit = { target: [middle.x, middle.y, middle.z], distance: 1, around, tilt };
    const [eye, up, right] = [eyeOf({ ...at, target: [0, 0, 0] }), upOf(at), rightOf(at)];
    const tall = Math.tan((FOV * Math.PI) / 360);
    const wide = tall * aspect();
    const dot = (v: Vec3, p: Vector3): number => v[0] * p.x + v[1] * p.y + v[2] * p.z;
    let distance = 1;
    for (const x of [of.min.x, of.max.x])
      for (const y of [of.min.y, of.max.y])
        for (const z of [of.min.z, of.max.z]) {
          const corner = new Vector3(x, y, z).sub(middle);
          distance = Math.max(distance, Math.abs(dot(right, corner)) / wide + dot(eye, corner), Math.abs(dot(up, corner)) / tall + dot(eye, corner));
        }
    return { ...at, distance: distance * air };
  };
  const named = (name: StageView): Orbit =>
    name === 'top' ? viewOf(used, 0, 0.001) : name === 'front' ? viewOf(used, 0, 1.2) : name === '3d' ? viewOf(used, START.around, START.tilt) : viewOf(used, orbit.around, orbit.tilt);

  const draw = (): void => {
    if (gone) return;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    // Hidden: nothing to draw. The size watcher asks again when it comes back.
    if (!w || !h) return;
    const want = moving ? quick : dots;
    if (w !== size[0] || h !== size[1] || want !== dotsNow) {
      dotsNow = want;
      renderer.setPixelRatio(want);
      size = [w, h];
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      if (follows) orbit = named('3d');
    }
    if (glide) {
      const t = Math.min(1, (performance.now() - glide.start) / GLIDE);
      orbit = between(glide.from, glide.to, t);
      if (t < 1) redraw(true);
      else glide = null;
    }
    camera.position.set(...eyeOf(orbit));
    camera.up.set(...upOf(orbit));
    camera.lookAt(...orbit.target);
    camera.near = Math.max(1, orbit.distance - radius * 3);
    camera.far = orbit.distance + radius * 6;
    camera.updateProjectionMatrix();
    const started = performance.now();
    renderer.render(scene, camera);
    // For the tests and for measuring by hand.
    canvas.dataset.eye = `${Math.round((orbit.around * 180) / Math.PI)},${Math.round((orbit.tilt * 180) / Math.PI)},${Math.round(orbit.distance)}`;
    canvas.dataset.drawn = String(++draws);
    canvas.dataset.dots = String(dotsNow);
    canvas.dataset.ms = (performance.now() - started).toFixed(1);
    canvas.dataset.memory = `${renderer.info.memory.geometries},${renderer.info.memory.textures}`;
    events.drawn();
  };

  const go = (to: Orbit, glides = true): void => {
    // Without a graphics card a glide would stutter: there the view jumps.
    if (glides && !soft && !calmMotion.matches && size[0] > 0 && !sameView(orbit, to)) glide = { from: orbit, to, start: performance.now() };
    else [orbit, glide] = [to, null];
    redraw();
  };
  /** The user turns, moves or zooms. */
  const change = (next: Orbit): void => {
    follows = false;
    go({ ...next, tilt: Math.min(LOWEST, next.tilt) }, false);
    stir();
  };
  /** How long one dot of the screen is at the point looked at. */
  const dot = (): number => (2 * orbit.distance * Math.tan((FOV * Math.PI) / 360)) / Math.max(1, size[1]);
  const reach = (): number => radius * 1.5 + box.getCenter(new Vector3()).length();

  const raycaster = new Raycaster();
  const ray = (e: MouseEvent): Raycaster => {
    const r = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    return raycaster;
  };

  const fingers = new Map<number, { x: number; y: number }>();
  let press: { x: number; y: number; far: boolean; pans: boolean; taken: boolean } | null = null;
  let spread = 0;
  const down = (e: PointerEvent): void => {
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({ preventScroll: true });
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size > 1) {
      // A second finger: the two of them move the camera, whatever the first was on.
      if (press?.taken) events.drop(e, false, true);
      if (press) press.taken = false;
      return;
    }
    const pans = e.button !== 0 || e.shiftKey;
    press = { x: e.clientX, y: e.clientY, far: false, pans, taken: !pans && events.grab(e) };
    spread = 0;
  };
  const move = (e: PointerEvent): void => {
    const last = fingers.get(e.pointerId);
    if (!last || !press) return events.hover(e);
    const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK) press.far = true;
    if (!press.far) return;
    if (press.taken) return events.drag(e);
    events.hover(null);
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const now = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread) change(zoomed(moved(orbit, (-dx * dot()) / 2, (dy * dot()) / 2, reach()), now / spread, radius));
      spread = now;
    } else if (press.pans) change(moved(orbit, -dx * dot(), dy * dot(), reach()));
    else change(turned(orbit, -dx * TURN, -dy * TURN));
  };
  const up = (e: PointerEvent): void => {
    const was = press;
    fingers.delete(e.pointerId);
    spread = 0;
    if (fingers.size === 0) press = null;
    if (!was) return;
    if (was.taken) events.drop(e, was.far, e.type !== 'pointerup');
    else if (!was.far && !was.pans && e.type === 'pointerup' && fingers.size === 0) events.click(e);
  };
  const wheels = new WheelKind();
  const wheel = (e: WheelEvent): void => {
    e.preventDefault();
    // Two fingers pinched on a touchpad arrive as a wheel with Ctrl held.
    if (e.ctrlKey) change(zoomed(orbit, Math.exp(-e.deltaY * 0.012), radius));
    else if (wheels.isWheel(e)) change(zoomed(orbit, Math.exp(-(e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY) * 0.0016), radius));
    else if (e.shiftKey) change(moved(orbit, e.deltaX * dot(), -e.deltaY * dot(), reach()));
    else change(turned(orbit, e.deltaX * TURN, e.deltaY * TURN));
  };
  const key = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (way) {
      const [x, y] = way as [number, number];
      if (e.shiftKey) change(moved(orbit, (x * radius) / 8, (-y * radius) / 8, reach()));
      else change(turned(orbit, x * KEY_TURN, y * KEY_TURN));
    } else if (!events.key(e)) return;
    e.preventDefault();
  };
  const leave = (): void => events.hover(null);
  const twice = (e: MouseEvent): void => events.doubleClick(e);
  const quiet = (e: Event): void => e.preventDefault();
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
    ['dblclick', twice],
    ['wheel', wheel, { passive: false }],
    ['keydown', key],
    ['contextmenu', quiet],
    ['webglcontextlost', quiet],
    ['webglcontextrestored', back],
  ];
  for (const [name, listener, options] of listeners) canvas.addEventListener(name, listener as EventListener, options);
  // Fires when the canvas gets its size, changes it, or comes back from being hidden.
  const watcher = new ResizeObserver(() => redraw());
  watcher.observe(canvas);

  return {
    scene,
    camera,
    soft,
    sharp: soft ? 1 : renderer.capabilities.getMaxAnisotropy(),
    redraw,
    shadows() {
      renderer.shadowMap.needsUpdate = true;
      redraw();
    },
    holds(all, inUse) {
      box = all.clone();
      used = inUse.clone();
      const middle = box.getCenter(new Vector3());
      radius = Math.max(40, box.getSize(new Vector3()).length() / 2);
      floor.position.set(middle.x, box.min.y - 0.05, middle.z);
      floor.scale.setScalar(radius * 10);
      // The light comes from the upper left, as from a desk lamp, and its shadow box holds just the bench.
      sun.position.set(middle.x - radius * 0.55, middle.y + radius * 1.5, middle.z + radius * 0.5);
      sun.target.position.copy(middle);
      fill.position.set(middle.x + radius * 0.5, middle.y + radius * 0.45, middle.z + radius * 1.2);
      fill.target.position.copy(middle);
      const cam = sun.shadow.camera;
      [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = [-radius * 1.2, radius * 1.2, radius * 1.2, -radius * 1.2, radius * 0.2, radius * 4];
      cam.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
      if (follows) go(named('3d'), false);
      else redraw();
    },
    view(name) {
      follows = name === '3d' || (name === 'fit' && follows);
      go(named(name));
    },
    zoom: (factor) => change(zoomed(glide?.to ?? orbit, factor, radius)),
    focus(thing) {
      follows = false;
      go(viewOf(thing, orbit.around, orbit.tilt, 2.4));
    },
    ray,
    spot(at) {
      const p = at.clone().project(camera);
      return [Math.round(((p.x + 1) / 2) * size[0]), Math.round(((1 - p.y) / 2) * size[1])];
    },
    themed: (now) => (paint(now), redraw()),
    dispose() {
      gone = true;
      clearTimeout(still);
      watcher.disconnect();
      for (const [name, listener, options] of listeners) canvas.removeEventListener(name, listener as EventListener, options);
      backdrop?.dispose();
      for (const thing of [floor.geometry, floor.material, sun.shadow]) thing.dispose();
      mirrored?.dispose();
      renderer.dispose();
    },
  };
}
