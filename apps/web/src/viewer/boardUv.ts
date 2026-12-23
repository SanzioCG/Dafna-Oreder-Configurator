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
/** steps of a band's rounded edge (90 degrees) */
const ROUND_STEPS = 4;
/** a band shows on the board's face at least this wide, so 0.4-1 mm bands read on screen (mm) */
export const MIN_BAND_FACE_MM = 2;

/** how wide a band of this thickness is drawn on the face of a board this thick (mm) */
export const bandFace = (bandMm: number, boardMm: number) =>
  Math.min(Math.max(bandMm, MIN_BAND_FACE_MM), boardMm / 3);

/**
 * ADR-043 update (founder 2026-12-23: the band on every collection's models, as on the desk): a
 * board with banded edges, drawn like the TINARIO top. A banded edge is rounded by its band's
 * thickness and shows on both faces as wide as `bandFace`, the decor's grain running along the edge (a PVC band is cut along its roll), and
 * both faces get a thin dark joint where the band meets the board. An unbanded edge stays the
 * raw board, its outline following its banded neighbours' rounding.
 * `bands`: the band thickness per banded side (mm). Groups 0-5 are BoxGeometry's faces
 * (+X, -X, +Y, -Y, +Z, -Z), group 6 the joints.
 */
export function bandedBoardGeometry(
  lengthMm: number,
  thicknessMm: number,
  widthMm: number,
  grain: GrainDirection,
  tex: TextureSize,
  id: string,
  role: PanelRole,
  bands: Partial<Record<BoardSide, number>>,
): BufferGeometry {
  const across = grainAcross({ grainDirection: grain, role }) ? 'width' : 'length';
  const grainAxis = across === 'width' ? 2 : 0;
  const [su, sv] = boardSeed(id);
  const offU = su * tex.widthMm;
  const offV = sv * tex.heightMm;
  const H = [lengthMm / 2, thicknessMm / 2, widthMm / 2] as const;
  const Y = H[1];
  const sized = (size: (bandMm: number) => number) => {
    const of = (side: BoardSide) => {
      const b = bands[side];
      return b === undefined ? 0 : Math.min(size(b), H[0] / 4, H[2] / 4);
    };
    return { right: of('right'), left: of('left'), front: of('front'), back: of('back') };
  };
  /** the band's width on the faces; its rounding is the band's true thickness (as on the top:
      a larger one would widen the gaps between doors and boards) */
  const w = sized((b) => bandFace(b, thicknessMm));
  const r = sized((b) => Math.min(b, bandFace(b, thicknessMm)));
  const J = (side: BoardSide) => (bands[side] === undefined ? 0 : BAND_JOINT_MM);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[][] = [[], [], [], [], [], [], []];

  /** u, v of a point on a face; `along`: the axis a band's grain runs on */
  const uvOf = (p: number[], axis: number, along?: number): [number, number] => {
    const inPlane = [0, 1, 2].filter((a) => a !== axis);
    let vAxis: number;
    if (along !== undefined) vAxis = along;
    else if (inPlane.includes(grainAxis)) vAxis = grainAxis;
    else vAxis = 1;
    const uAxis = inPlane.find((a) => a !== vAxis)!;
    return [(p[uAxis]! + offU) / tex.widthMm, (p[vAxis]! + offV) / tex.heightMm];
  };
  const vertex = (p: number[], n: number[], u: [number, number]) => {
    position.push(...p);
    normal.push(...n);
    uv.push(...u);
    return position.length / 3 - 1;
  };
  /** a triangle, wound to face along its vertices' normals */
  const tri = (group: number, a: number, b: number, c: number) => {
    const P = (i: number) => new Vector3(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]);
    const N = (i: number) => new Vector3(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]);
    const face = new Vector3().subVectors(P(b), P(a)).cross(new Vector3().subVectors(P(c), P(a)));
    if (face.lengthSq() < 1e-12) return;
    const n = N(a).add(N(b)).add(N(c));
    index[group]!.push(...(face.dot(n) >= 0 ? [a, b, c] : [a, c, b]));
  };
  /** a flat rectangle on the plane axis = sign * H, spanning lo..hi on the other two axes */
  const quad = (
    group: number,
    axis: number,
    sign: 1 | -1,
    lo: [number, number],
    hi: [number, number],
    along?: number,
  ) => {
    if (hi[0] - lo[0] <= 1e-6 || hi[1] - lo[1] <= 1e-6) return;
    const [a, b] = [0, 1, 2].filter((k) => k !== axis) as [number, number];
    const n = [0, 0, 0];
    n[axis] = sign;
    const ids = (
      [
        [lo[0], lo[1]],
        [hi[0], lo[1]],
        [hi[0], hi[1]],
        [lo[0], hi[1]],
      ] as const
    ).map(([ca, cb]) => {
      const p = [0, 0, 0];
      p[axis] = sign * H[axis]!;
      p[a] = ca;
      p[b] = cb;
      return vertex(p, n, uvOf(p, axis, along));
    });
    tri(group, ids[0]!, ids[1]!, ids[2]!);
    tri(group, ids[0]!, ids[2]!, ids[3]!);
  };

  // the four edges: the axis they face, their sign, the axis they run along, their end sides
  const edges = [
    { side: 'right', group: 0, axis: 0, sign: 1, run: 2, ends: ['back', 'front'] },
    { side: 'left', group: 1, axis: 0, sign: -1, run: 2, ends: ['back', 'front'] },
    { side: 'front', group: 4, axis: 2, sign: 1, run: 0, ends: ['left', 'right'] },
    { side: 'back', group: 5, axis: 2, sign: -1, run: 0, ends: ['left', 'right'] },
  ] as const;

  for (const e of edges) {
    const R = r[e.side];
    const [endLo, endHi] = [r[e.ends[0]], r[e.ends[1]]];
    const A = H[e.axis]!;
    const B = H[e.run]!;
    if (R > 0) {
      // the flat band between the roundings, then the rounding up to each face
      const lo: [number, number] = e.axis === 0 ? [-Y + R, -B] : [-B, -Y + R];
      const hi: [number, number] = e.axis === 0 ? [Y - R, B] : [B, Y - R];
      quad(e.group, e.axis, e.sign, lo, hi, e.run);
      for (const up of [1, -1] as const) {
        let prev: [number, number] | null = null;
        for (let k = 0; k <= ROUND_STEPS; k++) {
          const t = ((k / ROUND_STEPS) * Math.PI) / 2;
          const inset = 1 - Math.cos(t);
          const row = [-B + endLo * inset, B - endHi * inset].map((along) => {
            const p = [0, 0, 0];
            p[e.axis] = e.sign * (A - R + R * Math.cos(t));
            p[1] = up * (Y - R + R * Math.sin(t));
            p[e.run] = along;
            const n = [0, 0, 0];
            n[e.axis] = e.sign * Math.cos(t);
            n[1] = up * Math.sin(t);
            // the band's grain along the edge; across it, the way round its profile
            const u = up * (Y - R + R * t);
            return vertex(p, n, [(u + offU) / tex.widthMm, (along + offV) / tex.heightMm]);
          }) as [number, number];
          if (prev) {
            tri(e.group, prev[0], prev[1], row[1]);
            tri(e.group, prev[0], row[1], row[0]);
          }
          prev = row;
        }
      }
      continue;
    }
    // a raw edge: its outline, rounded where its neighbours' bands are (a fan from its middle)
    const outline: [number, number][] = [];
    const corner = (bEnd: number, rr: number, yUp: 1 | -1, from: number, to: number) => {
      const steps = rr > 0 ? ROUND_STEPS : 0;
      for (let k = 0; k <= steps; k++) {
        const t = steps === 0 ? 0 : ((from + (to - from) * (k / steps)) * Math.PI) / 2;
        if (rr === 0) {
          outline.push([bEnd, yUp * Y]);
          return;
        }
        outline.push([
          Math.sign(bEnd) * (B - rr + rr * Math.cos(t)),
          yUp * (Y - rr + rr * Math.sin(t)),
        ]);
      }
    };
    corner(B, endHi, -1, 1, 0);
    corner(B, endHi, 1, 0, 1);
    corner(-B, endLo, 1, 1, 0);
    corner(-B, endLo, -1, 0, 1);
    const n = [0, 0, 0];
    n[e.axis] = e.sign;
    const at = (bv: number, yv: number) => {
      const p = [0, 0, 0];
      p[e.axis] = e.sign * A;
      p[1] = yv;
      p[e.run] = bv;
      return vertex(p, n, uvOf(p, e.axis));
    };
    const centre = at(0, 0);
    const ring = outline.map(([bv, yv]) => at(bv, yv));
    ring.forEach((v, k) => tri(e.group, centre, v, ring[(k + 1) % ring.length]!));
  }

  // the faces (+Y, -Y): the decor inside the bands and joints, the joints round it
  /** the face's rectangle drawn in from each side by `by` */
  const inner = (by: (side: BoardSide) => number) => ({
    x0: -H[0] + by('left'),
    x1: H[0] - by('right'),
    z0: -H[2] + by('back'),
    z1: H[2] - by('front'),
  });
  type Rect = ReturnType<typeof inner>;
  const flat = inner((k) => r[k]);
  const board = inner((k) => w[k]);
  const decor = inner((k) => w[k] + J(k));
  /** the frame between two rectangles, one strip per side */
  const frame = (
    o: Rect,
    i: Rect,
    sign: 1 | -1,
    group: (side: BoardSide) => number,
    edge: boolean,
  ) => {
    // the end strips run the full width, the long ones between them
    quad(group('right'), 1, sign, [i.x1, o.z0], [o.x1, o.z1], edge ? 2 : undefined);
    quad(group('left'), 1, sign, [o.x0, o.z0], [i.x0, o.z1], edge ? 2 : undefined);
    quad(group('front'), 1, sign, [i.x0, i.z1], [i.x1, o.z1], edge ? 0 : undefined);
    quad(group('back'), 1, sign, [i.x0, o.z0], [i.x1, i.z0], edge ? 0 : undefined);
  };
  const groupOf = (side: BoardSide) => edges.find((e) => e.side === side)!.group;
  for (const [group, sign] of [
    [2, 1],
    [3, -1],
  ] as const) {
    quad(group, 1, sign, [decor.x0, decor.z0], [decor.x1, decor.z1]);
    frame(flat, board, sign, groupOf, true);
    frame(board, decor, sign, () => JOINT_GROUP, false);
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
