// Draws a small picture of a part in 3D, for the sheet of all models and for the picture files that the app ships
// (make-pictures.mjs). Not in the desktop app: there a picture is a file, and nothing is drawn for it.
import type { PartDef } from '@anu/contract';
import { Box3, CanvasTexture, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from 'three';
import { partModel, type PartModel, type PartState } from '../src/models/index.ts';
import { mirroring, mirrors } from '../src/models/kit.ts';

/** The size of a picture file, in dots. A list shows it smaller, so it is sharp on a fine screen too. */
export const PICTURE = { wide: 240, high: 180 } as const;

export interface PictureAsk {
  readonly wide: number;
  readonly high: number;
  /** How many dots are drawn for each one asked for. Without it: 2. */
  readonly sharp?: number;
  /** What the part is doing in the picture. Without it: nothing. */
  readonly state?: PartState;
}

/** Everybody sees a part from the same side: from the front, a little from the left and from above. */
const EYE = new Vector3(-0.42, 0.62, 1).normalize();
const ANGLE = 24;

interface Stage {
  readonly renderer: WebGLRenderer;
  /** The picture's dots are put here to be made into a file. It is never on the graphics card. */
  readonly pen: CanvasRenderingContext2D;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly shadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  dispose(): void;
}

interface Job {
  readonly def: PartDef;
  readonly ask: PictureAsk;
}

let stage: Stage | null = null;
/** No 3D on this computer: asked once, then never again. */
let blind = false;

function makeStage(): Stage | null {
  try {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!pen) return null;
    // Asked for here and not left to Three.js, which writes an error into the console where there is no 3D.
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true });
    if (!context) return null;
    const renderer = new WebGLRenderer({ canvas, context });
    renderer.setClearColor(0x000000, 0);
    // Keeps bright metal and white plastic from burning out, and leaves the colours as they are.
    renderer.toneMapping = NeutralToneMapping;
    const scene = new Scene();
    // Three lights, as for a photograph: the main one from the upper left, a soft one from the right, one from behind for the edges.
    const key = new DirectionalLight(0xffffff, 2.3);
    key.position.set(-3, 6, 4);
    const fill = new DirectionalLight(0xdfe8ff, 0.8);
    fill.position.set(5, 2, 3);
    const rim = new DirectionalLight(0xffffff, 1.3);
    rim.position.set(1, 4, -6);
    scene.add(key, fill, rim, new HemisphereLight(0xffffff, 0x8a8f99, 1.1));

    // The soft shadow under the part is a painted blot. It is black and nearly clear, so it shows as a soft grey on a
    // light tile and as nothing on a dark one, and it is gone well before its rim.
    const blot = document.createElement('canvas');
    blot.width = blot.height = 64;
    const ctx = blot.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, 'rgba(0,0,0,0.26)');
    fade.addColorStop(0.45, 'rgba(0,0,0,0.12)');
    fade.addColorStop(0.75, 'rgba(0,0,0,0.02)');
    fade.addColorStop(0.9, 'rgba(0,0,0,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 64);
    const picture = new CanvasTexture(blot);
    const shadow = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: picture, transparent: true, depthWrite: false }));
    scene.add(shadow);
    return {
      renderer,
      pen,
      scene,
      camera: new PerspectiveCamera(ANGLE, 1, 1, 2000),
      shadow,
      dispose() {
        picture.dispose();
        shadow.geometry.dispose();
        shadow.material.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      },
    };
  } catch {
    return null;
  }
}

const box = new Box3();
const middle = new Vector3();
const size = new Vector3();
const corner = new Vector3();

const later = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * The dots of what was just drawn, bottom row first. They are copied into a buffer on the graphics card and fetched
 * when the card says they are there. Asking for them at once (readPixels into memory, toDataURL, drawImage) makes the
 * whole window wait for the card, which is long on a slow computer.
 */
async function readBack(gl: WebGL2RenderingContext): Promise<Uint8Array> {
  const dots = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, dots.byteLength, gl.STREAM_READ);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const there = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  try {
    if (!there) throw new Error('no 3D');
    for (let state = gl.clientWaitSync(there, 0, 0); state === gl.TIMEOUT_EXPIRED; state = gl.clientWaitSync(there, 0, 0)) await later(4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, dots);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  } finally {
    gl.deleteSync(there);
    gl.deleteBuffer(buffer);
  }
  return dots;
}

/** The dots as a PNG that an <img> can show. The card gives them bottom row first, with the colours already dimmed by how clear they are. */
function asPicture(pen: CanvasRenderingContext2D, dots: Uint8Array, wide: number, high: number): string {
  [pen.canvas.width, pen.canvas.height] = [wide, high];
  const image = pen.createImageData(wide, high);
  const out = image.data;
  for (let y = 0; y < high; y++) {
    let from = (high - 1 - y) * wide * 4;
    let to = y * wide * 4;
    for (let x = 0; x < wide; x++, from += 4, to += 4) {
      const solid = dots[from + 3] ?? 0;
      const gain = solid ? 255 / solid : 0;
      out[to] = (dots[from] ?? 0) * gain;
      out[to + 1] = (dots[from + 1] ?? 0) * gain;
      out[to + 2] = (dots[from + 2] ?? 0) * gain;
      out[to + 3] = solid;
    }
  }
  pen.putImageData(image, 0, 0);
  return pen.canvas.toDataURL('image/png');
}

async function draw(on: Stage, job: Job): Promise<string | null> {
  const { renderer, scene, camera, shadow, pen } = on;
  const { wide, high } = job.ask;
  const from = performance.now();
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let model: PartModel | null = null;
  let dots: Promise<Uint8Array>;
  try {
    // The picture has lights and no room, so its metal is drawn as shiny paint, whatever the bench has. Building and
    // drawing happen in one go, so the bench never sees the change.
    const room = mirroring();
    mirrors(false);
    try {
      model = partModel(job.def, {});
      if (!model) return null;
      if (job.ask.state) model.live(job.ask.state);
      scene.add(model.object);
      box.setFromObject(model.object);
      box.getCenter(middle);
      box.getSize(size);
      renderer.setPixelRatio(job.ask.sharp ?? 2);
      renderer.setSize(wide, high, false);
      camera.aspect = wide / high;
      // Far enough for every corner of the part to be in the picture, with a little air around it.
      const [up, across] = [Math.tan((ANGLE * Math.PI) / 360), Math.tan((ANGLE * Math.PI) / 360) * camera.aspect];
      camera.position.copy(middle).addScaledVector(EYE, 100);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
      // The soft shadow lies around the part's foot. The picture has to hold all of it, or it ends in a straight edge.
      const [shadeX, shadeZ] = [size.x * 1.2 + 3, size.z * 1.2 + 3];
      let far = 0;
      for (let i = 0; i < 16; i++) {
        if (i < 8) corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
        else corner.set(middle.x + Math.cos((i * Math.PI) / 4) * 0.5 * shadeX, box.min.y, middle.z + Math.sin((i * Math.PI) / 4) * 0.5 * shadeZ);
        corner.applyMatrix4(camera.matrixWorldInverse);
        far = Math.max(far, Math.abs(corner.x) / across + corner.z + 100, Math.abs(corner.y) / up + corner.z + 100);
      }
      camera.position.copy(middle).addScaledVector(EYE, far * 1.04);
      camera.near = Math.max(0.5, far * 0.05);
      camera.far = far * 4 + 100;
      camera.updateProjectionMatrix();
      shadow.position.set(middle.x, box.min.y + 0.02, middle.z);
      shadow.scale.set(shadeX, 1, shadeZ);
      renderer.render(scene, camera);
      // Asked for in the same breath as the drawing: a moment later the browser may have cleared what was drawn.
      dots = readBack(gl);
    } finally {
      mirrors(room);
    }
    return asPicture(pen, await dots, gl.drawingBufferWidth, gl.drawingBufferHeight);
  } catch {
    return null;
  } finally {
    if (model) {
      scene.remove(model.object);
      model.dispose();
    }
    // For whoever wants to know what the pictures cost: `performance.getEntriesByName('anu-picture')`.
    performance.measure('anu-picture', { start: from, end: performance.now() });
  }
}

let line: Promise<unknown> = Promise.resolve();

/** A picture of the part as a PNG with a clear background, or null where there is no 3D. One is drawn at a time. */
export function portrait(def: PartDef, ask: PictureAsk): Promise<string | null> {
  if (!def.body || blind) return Promise.resolve(null);
  const drawn = line.then(async () => {
    stage ??= makeStage();
    blind = !stage;
    // A breath between two pictures, so the page can show those that are done.
    await later(0);
    return stage ? draw(stage, { def, ask }) : null;
  });
  line = drawn.catch(() => null);
  return drawn;
}
