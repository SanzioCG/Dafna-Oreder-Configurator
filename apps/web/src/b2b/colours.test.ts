import { allMaterials, getMaterial } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { usedBoards } from '../manager/sameBoard';
import { coloursFor, painted, preferBoards } from './colours';
import { newGoods, newOwn, newSite } from './requestState';

const mm = (id: string) => getMaterial(allMaterials, id)!.thicknessMm;

describe('one colour for several lines (ADR-048)', () => {
  it('a board is replaced only by one as thick: the construction stays', () => {
    for (const model of ['b2b-wardrobe', 'b2b-reze', 'b2b-loft-desk', 'b2b-pedestal']) {
      const line = newOwn(model);
      for (const o of coloursFor([line])) {
        const next = o.lines[0]!.line;
        if (line.kind !== 'own' || next.kind !== 'own') throw new Error('own');
        for (const part of ['body', 'front', 'top'] as const)
          expect(mm(next.piece[part])).toBe(mm(line.piece[part]));
      }
    }
  });

  it('a work top not made in the colour keeps its own, and that is told', () => {
    const p = painted(newOwn('b2b-reze'), 'decor.kashemir')!;
    expect(p.topKept).toBe(true);
    const wardrobe = painted(newOwn('b2b-wardrobe'), 'decor.kashemir')!;
    expect(wardrobe.topKept).toBe(false);
  });

  it('of two boards of one name the one on sale is taken', () => {
    preferBoards(usedBoards());
    const { line } = painted(newOwn('b2b-wardrobe'), 'decor.kashemir')!;
    expect(line.kind === 'own' && usedBoards().has(line.piece.body)).toBe(true);
  });

  it('a collection takes its own decors only, a bought-in thing none', () => {
    expect(painted(newSite('modest-desk'), 'decor.oakHantonDark')).toBeNull();
    expect(painted(newGoods(null), 'decor.kashemir')).toBeNull();
  });
});
