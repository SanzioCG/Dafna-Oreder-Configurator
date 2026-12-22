import { BoxGeometry } from 'three';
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
