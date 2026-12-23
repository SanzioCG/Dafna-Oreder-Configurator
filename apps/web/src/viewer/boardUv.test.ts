import { describe, expect, it } from 'vitest';
import {
  BAND_JOINT_MM,
  JOINT_GROUP,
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
  const g = bandedBoardGeometry(2000, 16, 600, 'length', tex, 'side-left', 'side', {
    front: true,
  });
  const pos = g.getAttribute('position').array;
  const uv = g.getAttribute('uv').array;
  /** the vertices of one material group */
  const verts = (group: number) => {
    const grp = g.groups.find((x) => x.materialIndex === group)!;
    const idx = g.getIndex()!.array.slice(grp.start, grp.start + grp.count);
    return [...new Set(idx)];
  };
  const range = (vs: number[], axis: number, arr: ArrayLike<number>, n: number) => {
    const xs = vs.map((v) => arr[v * n + axis]!);
    return Math.max(...xs) - Math.min(...xs);
  };

  it('the banded edge has its grain along the edge', () => {
    const front = verts(4);
    // u along the thickness (16 / 500), v along the 2000 mm edge (/ 1000)
    expect(range(front, 0, uv, 2)).toBeCloseTo(16 / 500, 5);
    expect(range(front, 1, uv, 2)).toBeCloseTo(2, 5);
  });

  it('a thin joint on both faces along the banded edge only', () => {
    const joint = verts(JOINT_GROUP);
    expect(joint.length).toBe(8);
    for (const v of joint) expect(pos[v * 3 + 2]!).toBeGreaterThanOrEqual(300 - BAND_JOINT_MM);
    // the face stops at the joint; the board stays its full size
    expect(Math.max(...verts(2).map((v) => pos[v * 3 + 2]!))).toBeCloseTo(300 - BAND_JOINT_MM, 5);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.z).toBeCloseTo(300, 5);
  });

  it('every face looks outwards', () => {
    const idx = g.getIndex()!.array;
    const nrm = g.getAttribute('normal').array;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
      const e1 = [0, 1, 2].map((k) => pos[b * 3 + k]! - pos[a * 3 + k]!);
      const e2 = [0, 1, 2].map((k) => pos[c * 3 + k]! - pos[a * 3 + k]!);
      const cross = [
        e1[1]! * e2[2]! - e1[2]! * e2[1]!,
        e1[2]! * e2[0]! - e1[0]! * e2[2]!,
        e1[0]! * e2[1]! - e1[1]! * e2[0]!,
      ];
      const dot = cross.reduce((s, x, k) => s + x * nrm[a * 3 + k]!, 0);
      expect(dot).toBeGreaterThan(0);
    }
  });
});
