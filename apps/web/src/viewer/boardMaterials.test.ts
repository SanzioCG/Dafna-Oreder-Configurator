import { describe, expect, it } from 'vitest';
import { BAND, JOINT, RAW_EDGE, boardMaterials, materialFor } from './materials';

const band = { bandId: 'abs_2', thicknessMm: 2 };
const none = { bandId: null, thicknessMm: null };

/** ADR-043: banded edges are the band (darker, smoother), the others raw chipboard */
describe('ADR-043 board edges', () => {
  it('six faces: right, left, two faces, front, back; then the band joint', () => {
    const list = boardMaterials('ldsp_kashemir_5981_16', {
      front: band,
      back: none,
      left: band,
      right: none,
    });
    expect(list).toHaveLength(7);
    expect(list[6]!.roughness).toBe(JOINT.roughness);
    const face = materialFor('ldsp_kashemir_5981_16');
    expect(list[2]).toBe(face);
    expect(list[3]).toBe(face);
    expect(list[4]!.roughness).toBe(BAND.roughness);
    expect(list[1]!.roughness).toBe(BAND.roughness);
    expect(list[0]!.roughness).toBe(RAW_EDGE.roughness);
    expect(list[5]!.roughness).toBe(RAW_EDGE.roughness);
    // the band is a touch darker than the face
    expect(list[4]!.color.r).toBeCloseTo(face.color.r * BAND.shade, 5);
  });

  it('one band material per decor, shared by every board', () => {
    const a = boardMaterials('ldsp_white_16', { front: band });
    const b = boardMaterials('ldsp_white_16', { front: band });
    expect(a[4]).toBe(b[4]);
  });
});
