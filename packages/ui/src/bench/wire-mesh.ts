// A jumper wire as a 3D thing: a sleeve that goes up out of one place, over in an arc, and down into the other,
// with a bare metal end where it goes into a hole.
import { CatmullRomCurve3, CylinderGeometry, Mesh, MeshStandardMaterial, TubeGeometry, Vector3, type Material } from 'three';
import { WIRE_METAL } from './look.ts';

/** Half the thickness of the sleeve: a jumper wire is about 1.4 mm with its insulation. */
const THICK = 0.7;
/** How far a wire stands up before it bends. */
const RISE = 3.4;
/** The sleeve ends this far above a hole; the bare end goes on down into it. */
const BARE = 1.6;
const END_LONG = 4.2;

export interface WireEndAt {
  readonly at: Vector3;
  /** In a hole of a breadboard, and not on a pin of a part. */
  readonly inHole: boolean;
}

export interface WireLook {
  /** `lift`: extra height, so that wires that cross are not in one another. */
  make(a: WireEndAt, b: WireEndAt, sleeve: Material, lift: number): Mesh<TubeGeometry>;
  dispose(): void;
}

/** `fine`: more faces, for a computer with a graphics card. */
export function wireLook(fine: boolean): WireLook {
  const metal = new MeshStandardMaterial({ color: WIRE_METAL, metalness: fine ? 1 : 0.3, roughness: 0.35 });
  const end = new CylinderGeometry(0.3, 0.3, END_LONG, fine ? 12 : 8);
  return {
    make(a, b, sleeve, lift) {
      const [from, to] = [a, b].map((e) => e.at.clone().setY(e.at.y + (e.inHole ? BARE : 0))) as [Vector3, Vector3];
      const long = Math.hypot(from.x - to.x, from.z - to.z);
      // A longer wire arcs higher, as a real one does.
      const top = Math.max(from.y, to.y) + RISE + long * 0.07 + lift;
      const along = (t: number, y: number): Vector3 => new Vector3(from.x + (to.x - from.x) * t, y, from.z + (to.z - from.z) * t);
      const up = (p: Vector3, y: number): Vector3 => new Vector3(p.x, p.y + y, p.z);
      // Straight up out of each end, then one even arc: points that are evenly spaced give a curve without kinks.
      const path = new CatmullRomCurve3(
        [from, up(from, RISE * 0.5), along(0.06, from.y + RISE + (top - from.y - RISE) * 0.45), along(0.28, top - 0.6), along(0.5, top), along(0.72, top - 0.6), along(0.94, to.y + RISE + (top - to.y - RISE) * 0.45), up(to, RISE * 0.5), to],
        false,
        'centripetal',
      );
      const steps = Math.round(Math.min(fine ? 160 : 72, Math.max(fine ? 56 : 32, long * 1.5 + 40)));
      const mesh = new Mesh(new TubeGeometry(path, steps, THICK, fine ? 14 : 8), sleeve);
      mesh.castShadow = true;
      for (const e of [a, b]) {
        if (!e.inHole) continue;
        const bare = new Mesh(end, metal);
        bare.position.set(e.at.x, e.at.y + BARE - END_LONG / 2 + 0.2, e.at.z);
        mesh.add(bare);
      }
      return mesh;
    },
    dispose() {
      metal.dispose();
      end.dispose();
    },
  };
}
