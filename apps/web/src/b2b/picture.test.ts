import {
  B2B_MODELS,
  allMaterials,
  boardThickness,
  buildB2b,
  newB2bPiece,
  type B2bPiece,
} from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { panelBox } from '../viewer/mechanisms';
import { b2bCatalog, b2bPicture, decorsOf, pieceOfItem, pictureOf } from './picture';

const thickness = boardThickness(allMaterials.materials);
const wide: B2bPiece = {
  ...newB2bPiece('b2b-wardrobe'),
  width: 1800,
  sections: [
    { shelves: 2, drawers: 2, rail: true },
    { shelves: 4, drawers: 0, rail: false },
  ],
};
const pieces: B2bPiece[] = [...B2B_MODELS.map((m) => newB2bPiece(m.id)), wide];

// ADR-047: the picture and the cost show one piece of furniture
describe('the picture of a B2B piece', () => {
  it.each(pieces.map((p) => [`${p.model} ${p.width}`, p] as const))(
    '%s: has every board the cost counts, in its place',
    (_, p) => {
      const boards = buildB2b(p, thickness).panels.filter((x) => x.role !== 'frame');
      const drawn = pictureOf(p).boxes;
      expect(drawn.map(({ id, min, max }) => ({ id, min, max }))).toEqual(
        boards.map((x) => ({ id: x.id, ...panelBox(x) })),
      );
      const board = { body: p.body, front: p.front, top: p.top, hdf: 'hdf_white_3' };
      expect(drawn.map((b) => board[b.part])).toEqual(boards.map((x) => x.material));
    },
  );

  it.each(pieces.map((p) => [`${p.model} ${p.width}`, p] as const))(
    '%s: has every tube, foot, castor and rail',
    (_, p) => {
      const built = buildB2b(p, thickness);
      const frame = built.panels.filter((x) => x.role === 'frame').map((x) => x.id);
      const shown = pictureOf(p);
      const small = frame.filter((id) => /^(foot|castor)-/.test(id));
      expect(shown.metal.map((m) => m.id)).toEqual(frame.filter((id) => !small.includes(id)));
      const wheels = small.filter((id) => id.startsWith('castor-')).length;
      const standing = shown.rounds.filter((r) => r.axis === 'y' && r.at[1] < 60);
      const posts = shown.metal.filter((m) => m.id.startsWith('tube-post-')).length;
      expect(standing).toHaveLength(small.length + posts);
      expect(shown.rounds.filter((r) => r.axis === 'x')).toHaveLength(2 * wheels);
      expect(shown.rails).toHaveLength(built.rails.length);
    },
  );

  it('opens or takes away the doors only', () => {
    const shut = pictureOf(wide).boxes;
    expect(pictureOf(wide, 'open').boxes.filter((b) => b.open)).toHaveLength(4);
    expect(pictureOf(wide, 'hidden').boxes).toEqual(shut.filter((b) => b.role !== 'door'));
  });

  it('offers the models and sizes of the cost calculator', () => {
    expect(b2bCatalog().map((m) => m.id)).toEqual(B2B_MODELS.map((m) => m.id));
    for (const m of b2bCatalog()) {
      const params = Object.fromEntries(m.sizes.map((s) => [s.key, s.default]));
      expect(pieceOfItem({ model: m.id, params })).toEqual(newB2bPiece(m.id));
    }
  });

  it('refuses what the calculator refuses', () => {
    expect(b2bPicture({ model: 'b2b-wardrobe', params: { width: 100 } })).toBeNull();
    expect(b2bPicture({ model: 'b2b-wardrobe', build: { sections: [] } })).toBeNull();
  });

  it('shows one colour until the fronts or the top have their own', () => {
    expect(decorsOf({ model: 'b2b-wardrobe', material: 'Орех Карини' })).toMatchObject({
      body: 'Орех Карини',
      front: 'Орех Карини',
    });
    expect(decorsOf({ model: 'b2b-reze', material: 'Орех Карини' })).toMatchObject({
      top: 'Орех Карини',
      front: 'ldsp_kashemir_5981_16',
    });
  });
});
