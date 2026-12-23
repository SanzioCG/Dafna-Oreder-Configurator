import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { grainAcross, type GrainDirection, type PanelRole } from '@dafna/engine';

/**
 * ADR-040: decor photos at true size on every face of a board, edges included.
 *
 * A board is a box in the engine's local frame: length X, thickness Y, width Z (mm). Each face
 * gets UVs in millimetres divided by the real area the photo shows (tex.widthMm × tex.heightMm),
 * so one photo pixel is the same size on a door, a shelf and a 16 mm edge (1:1 scale). The
 * photo's vertical axis follows the grain, by the shop's rule (ADR-041, `grainAcross`): along the
 * board's length, but up a door's height (a door leaf's length is its width).
 * Every board starts the photo at its own place (offset from its id), so two neighbouring boards
 * never show the same knots side by side.
 */
export interface TextureSize {
  widthMm: number;
  heightMm: number;
}

/** BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z; four vertices each. */
const FACE_NORMAL_AXIS = [0, 0, 1, 1, 2, 2] as const;

/** deterministic 0..1 pair from a board id (FNV-1a) */
export function boardSeed(id: string): [number, number] {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return [(h & 0xffff) / 0x10000, (h >>> 16) / 0x10000];
}

/**
 * UVs (u, v per vertex, BoxGeometry vertex order) for a board of the given size.
 * `positions` are the BoxGeometry positions in mm (centred on the board).
 */
export function boardUvs(
  positions: ArrayLike<number>,
  grain: GrainDirection,
  tex: TextureSize,
  seed: [number, number] = [0, 0],
): Float32Array {
  const count = positions.length / 3;
  const grainAxis = grain === 'width' ? 2 : 0;
  const uv = new Float32Array(count * 2);
  const offU = seed[0] * tex.widthMm;
  const offV = seed[1] * tex.heightMm;
  for (let i = 0; i < count; i++) {
    const normal = FACE_NORMAL_AXIS[Math.min(5, Math.floor(i / 4))]!;
    const inPlane = [0, 1, 2].filter((a) => a !== normal);
    let vAxis: number;
    let uAxis: number;
    if (inPlane.includes(grainAxis)) {
      vAxis = grainAxis;
      uAxis = inPlane.find((a) => a !== grainAxis)!;
    } else {
      // end face (across the grain): the photo runs along the thickness
      vAxis = 1;
      uAxis = inPlane.find((a) => a !== 1)!;
    }
    uv[i * 2] = (positions[i * 3 + uAxis]! + offU) / tex.widthMm;
    uv[i * 2 + 1] = (positions[i * 3 + vAxis]! + offV) / tex.heightMm;
  }
  return uv;
}

/** a board's box with true-size UVs */
export function boardGeometry(
  lengthMm: number,
  thicknessMm: number,
  widthMm: number,
  grain: GrainDirection,
  tex: TextureSize,
  id = '',
  role: PanelRole = 'shelf',
): BoxGeometry {
  const g = new BoxGeometry(lengthMm, thicknessMm, widthMm);
  const across = grainAcross({ grainDirection: grain, role }) ? 'width' : 'length';
  const uv = boardUvs(g.getAttribute('position').array, across, tex, boardSeed(id));
  g.getAttribute('uv').array.set(uv);
  g.getAttribute('uv').needsUpdate = true;
  return g;
}

/** the board's long and end edges, in its local frame (engine `PanelEdges`) */
export type BoardSide = 'right' | 'left' | 'front' | 'back';
/** the glue line between a band and the face, mm, as on the TINARIO top (ADR-042) */
export const BAND_JOINT_MM = 0.5;
/** material groups of a banded board: BoxGeometry's six faces, then the joint lines */
export const JOINT_GROUP = 6;

/**
 * ADR-043 update (founder 2026-12-23: the band on every collection's models, not only the desk):
 * a board with banded edges, drawn like the TINARIO top. Each banded edge is its own strip of
 * the decor with the grain running along the edge (a PVC band is cut along its roll), and both
 * faces get a thin dark joint where the band meets the board. Unbanded edges stay the raw
 * board (grain as `boardUvs`). Groups 0-5 are BoxGeometry's faces, group 6 the joints.
 */
export function bandedBoardGeometry(
  lengthMm: number,
  thicknessMm: number,
  widthMm: number,
  grain: GrainDirection,
  tex: TextureSize,
  id: string,
  role: PanelRole,
  banded: Partial<Record<BoardSide, boolean>>,
): BufferGeometry {
  const across = grainAcross({ grainDirection: grain, role }) ? 'width' : 'length';
  const grainAxis = across === 'width' ? 2 : 0;
  const [su, sv] = boardSeed(id);
  const offU = su * tex.widthMm;
  const offV = sv * tex.heightMm;
  const X = lengthMm / 2;
  const Y = thicknessMm / 2;
  const Z = widthMm / 2;
  const J = Math.min(BAND_JOINT_MM, X / 4, Z / 4);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[][] = [[], [], [], [], [], [], []];
  const P = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

  /** u, v of a point on a face whose normal is `axis`; `alongEdge`: a band's grain */
  const uvOf = (p: number[], axis: number, alongEdge: boolean): [number, number] => {
    const inPlane = [0, 1, 2].filter((a) => a !== axis);
    let vAxis: number;
    if (alongEdge) vAxis = inPlane.find((a) => a !== 1)!;
    else if (inPlane.includes(grainAxis)) vAxis = grainAxis;
    else vAxis = 1;
    const uAxis = inPlane.find((a) => a !== vAxis)!;
    return [(p[uAxis]! + offU) / tex.widthMm, (p[vAxis]! + offV) / tex.heightMm];
  };
  /** a rectangle on the plane axis = at (sign = side), spanning a..b on the other two axes */
  const quad = (
    group: number,
    axis: number,
    sign: 1 | -1,
    lo: [number, number],
    hi: [number, number],
    alongEdge = false,
  ) => {
    const [a, b] = [0, 1, 2].filter((k) => k !== axis) as [number, number];
    if (hi[0] - lo[0] <= 1e-6 || hi[1] - lo[1] <= 1e-6) return;
    const corners: [number, number][] = [
      [lo[0], lo[1]],
      [hi[0], lo[1]],
      [hi[0], hi[1]],
      [lo[0], hi[1]],
    ];
    const first = position.length / 3;
    corners.forEach(([ca, cb], k) => {
      const p = [0, 0, 0];
      p[axis] = sign * [X, Y, Z][axis]!;
      p[a] = ca;
      p[b] = cb;
      P[k]!.set(p[0]!, p[1]!, p[2]!);
      position.push(...p);
      const n = [0, 0, 0];
      n[axis] = sign;
      normal.push(...n);
      uv.push(...uvOf(p, axis, alongEdge));
    });
    // wind the two triangles so they face outwards
    const n = new Vector3().subVectors(P[1]!, P[0]!).cross(new Vector3().subVectors(P[2]!, P[0]!));
    const out = n.getComponent(axis) * sign > 0;
    index[group]!.push(
      ...(out
        ? [first, first + 1, first + 2, first, first + 2, first + 3]
        : [first, first + 2, first + 1, first, first + 3, first + 2]),
    );
  };

  const x0 = banded.left ? -X + J : -X;
  const x1 = banded.right ? X - J : X;
  const z0 = banded.back ? -Z + J : -Z;
  const z1 = banded.front ? Z - J : Z;
  // the edges: +X, -X (ends), +Z, -Z (long edges); a banded one has its grain along the edge
  quad(0, 0, 1, [-Y, -Z], [Y, Z], !!banded.right);
  quad(1, 0, -1, [-Y, -Z], [Y, Z], !!banded.left);
  quad(4, 2, 1, [-X, -Y], [X, Y], !!banded.front);
  quad(5, 2, -1, [-X, -Y], [X, Y], !!banded.back);
  // the faces (+Y, -Y): the decor inside the joints, the joints round it
  for (const [group, sign] of [
    [2, 1],
    [3, -1],
  ] as const) {
    quad(group, 1, sign, [x0, z0], [x1, z1]);
    quad(JOINT_GROUP, 1, sign, [x1, -Z], [X, Z]);
    quad(JOINT_GROUP, 1, sign, [-X, -Z], [x0, Z]);
    quad(JOINT_GROUP, 1, sign, [x0, z1], [x1, Z]);
    quad(JOINT_GROUP, 1, sign, [x0, -Z], [x1, z0]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index.flat());
  let start = 0;
  index.forEach((list, group) => {
    g.addGroup(start, list.length, group);
    start += list.length;
  });
  return g;
}
