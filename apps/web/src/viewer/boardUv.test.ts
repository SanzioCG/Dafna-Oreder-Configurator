import { describe, expect, it } from 'vitest';
import {
  BAND_JOINT_MM,
  JOINT_GROUP,
  MIN_BAND_FACE_MM,
  bandFace,
  bandedBoardGeometry,
  boardGeometry,
  boardSeed,
} from './boardUv';

const tex = { widthMm: 500, heightMm: 1000 };

/** u, v span of one BoxGeometry face (4 vertices) */
function span(uv: ArrayLike<number>, face: number) {
  const us = [0, 1, 2, 3].map((k) => uv[(face * 4 + k) * 2]!);
  const vs = [0, 1, 2, 3].map((k) => uv[(face * 4 + k) * 2 + 1]!);
  return [Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs)];
}

/** ADR-040: decor photos at true size on every face of a board */
describe('ADR-040 board UVs', () => {
  it('grain along the length: the photo height runs along it, 1:1 scale', () => {
    const g = boardGeometry(2000, 16, 600, 'length', tex, 'side-left');
    const uv = g.getAttribute('uv').array;
    // +Y face (the big face): u along the width (600 / 500), v along the length (2000 / 1000)
    const [u, v] = span(uv, 2);
    expect(u).toBeCloseTo(600 / 500, 5);
    expect(v).toBeCloseTo(2000 / 1000, 5);
    // +Z long edge (length x thickness): v along the length, u = thickness 16 / 500
    const [eu, ev] = span(uv, 4);
    expect(ev).toBeCloseTo(2, 5);
    expect(eu).toBeCloseTo(16 / 500, 5);
    // +X end edge (width x thickness, across the grain): v along the thickness
    const [xu, xv] = span(uv, 0);
    expect(xu).toBeCloseTo(600 / 500, 5);
    expect(xv).toBeCloseTo(16 / 1000, 5);
  });

  it('a door stored as 491 x 1742 (length = its width) shows its grain up its height', () => {
    const uv = boardGeometry(491, 16, 1742, 'length', tex, 'door-1', 'door').getAttribute(
      'uv',
    ).array;
    const [u, v] = span(uv, 2);
    expect(u).toBeCloseTo(491 / 500, 5);
    expect(v).toBeCloseTo(1742 / 1000, 5);
  });

  it('a shelf narrower than deep keeps its grain along the length (left to right)', () => {
    const uv = boardGeometry(252, 16, 377, 'length', tex, 'shelf-6', 'shelf').getAttribute(
      'uv',
    ).array;
    const [u, v] = span(uv, 2);
    expect(u).toBeCloseTo(377 / 500, 5);
    expect(v).toBeCloseTo(252 / 1000, 5);
  });

  it('grain along the width turns the photo', () => {
    const uv = boardGeometry(2000, 16, 600, 'width', tex, 'shelf').getAttribute('uv').array;
    const [u, v] = span(uv, 2);
    expect(u).toBeCloseTo(2000 / 500, 5);
    expect(v).toBeCloseTo(600 / 1000, 5);
  });

  it('each board starts the photo at its own place, the same one every time', () => {
    expect(boardSeed('door-1')).toEqual(boardSeed('door-1'));
    expect(boardSeed('door-1')).not.toEqual(boardSeed('door-2'));
    const [a, b] = boardSeed('x');
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThan(1);
  });
});

/** ADR-043 update: the band on every collection's boards, drawn like the TINARIO top */
describe('ADR-043 banded boards', () => {
  const T = 16;
  const g = bandedBoardGeometry(2000, T, 600, 'length', tex, 'side-left', 'side', { front: 1 });
  const R = 1;
  const FACE = bandFace(1, T);
  const pos = g.getAttribute('position').array;
  const nrm = g.getAttribute('normal').array;
  const uv = g.getAttribute('uv').array;
  const idx = g.getIndex()!.array;
  /** the vertices of one material group */
  const verts = (group: number) => {
    const grp = g.groups.find((x) => x.materialIndex === group)!;
    return [...new Set(idx.slice(grp.start, grp.start + grp.count))];
  };
  const range = (vs: number[], axis: number, arr: ArrayLike<number>, n: number) => {
    const xs = vs.map((v) => arr[v * n + axis]!);
    return Math.max(...xs) - Math.min(...xs);
  };

  it('a thin band still reads: at least 2 mm of it on the face', () => {
    expect(bandFace(0.4, 16)).toBe(MIN_BAND_FACE_MM);
    expect(bandFace(3, 16)).toBe(3);
    expect(bandFace(2, 3)).toBe(1);
  });

  it('the banded edge has its grain along the edge, round its rounding', () => {
    const front = verts(4);
    // v along the 2000 mm edge (/ 1000)
    expect(range(front, 1, uv, 2)).toBeCloseTo(2, 5);
    // it shows on the faces as wide as the band is drawn
    const up = front.filter((v) => nrm[v * 3 + 1]! > 0.999);
    expect(300 - Math.min(...up.map((v) => pos[v * 3 + 2]!))).toBeCloseTo(FACE, 3);
  });

  it('a joint on both faces beside the band only; the board keeps its size', () => {
    const joint = verts(JOINT_GROUP);
    expect(joint.length).toBe(8);
    for (const v of joint) {
      expect(pos[v * 3 + 2]!).toBeLessThanOrEqual(300 - FACE + 1e-3);
      expect(pos[v * 3 + 2]!).toBeGreaterThanOrEqual(300 - FACE - BAND_JOINT_MM - 1e-3);
    }
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    for (const [k, half] of [1000, 8, 300].entries()) {
      expect(max.getComponent(k)).toBeCloseTo(half, 3);
      expect(min.getComponent(k)).toBeCloseTo(-half, 3);
    }
  });

  it('every triangle faces outwards, the surface is closed (every edge shared)', () => {
    const all = bandedBoardGeometry(500, T, 300, 'length', tex, 'door', 'door', {
      front: 1,
      back: 1,
      left: 1,
      right: 1,
    });
    for (const geo of [g, all]) {
      const p = geo.getAttribute('position').array;
      const nn = geo.getAttribute('normal').array;
      const ix = geo.getIndex()!.array;
      let volume = 0;
      for (let t = 0; t < ix.length; t += 3) {
        const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => p[ix[t + k]! * 3 + c]!));
        const e1 = [0, 1, 2].map((c) => v[1]![c]! - v[0]![c]!);
        const e2 = [0, 1, 2].map((c) => v[2]![c]! - v[0]![c]!);
        const cr = [
          e1[1]! * e2[2]! - e1[2]! * e2[1]!,
          e1[2]! * e2[0]! - e1[0]! * e2[2]!,
          e1[0]! * e2[1]! - e1[1]! * e2[0]!,
        ];
        const dot = cr.reduce((a, x, c) => a + x * nn[ix[t]! * 3 + c]!, 0);
        expect(dot).toBeGreaterThan(0);
        // signed volume: a gap or a doubled face would miss the box's volume
        volume += v[0]!.reduce((a, x, c) => a + x * cr[c]!, 0) / 6;
      }
      const [L, W] = geo === g ? [2000, 600] : [500, 300];
      const roundedOff = (1 - Math.PI / 4) * R * R * 2;
      const edgeLength = geo === g ? L! : 2 * (L! + W!);
      expect(volume).toBeGreaterThan(L! * W! * T - roundedOff * edgeLength * 1.3);
      expect(volume).toBeLessThan(L! * W! * T);
    }
    expect(nrm.length).toBe(pos.length);
  });
});
