import { currentTemplate, defaultParams, newB2bPiece } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { pieceOfItem } from './picture';
import type { OwnLine, SiteLine } from './request';
import { studioItem, studioLink } from './studioLink';

const line = { id: 'x', quantity: 3, swap: {}, counts: {}, added: [] };
const own = (model: string, more = {}): OwnLine => ({
  ...line,
  kind: 'own',
  piece: { ...newB2bPiece(model), ...more },
});

describe('from the cost calculator to the picture studio', () => {
  it('hands over the same piece: its size, inside and boards', () => {
    const l = own('b2b-wardrobe', {
      width: 1800,
      front: 'egger_h3710_st12_16',
      sections: [
        { shelves: 2, drawers: 2, rail: true },
        { shelves: 4, drawers: 0, rail: false },
      ],
    });
    expect(pieceOfItem(studioItem(l)!)).toEqual(l.piece);
    const sent = decodeURIComponent(studioLink(l)!.split('#mebel=')[1]!);
    expect(JSON.parse(sent)).toEqual(studioItem(l));
  });

  it('a site model goes with its parameters and decor', () => {
    const params = defaultParams(currentTemplate('modest-wardrobe')!);
    const l: SiteLine = {
      ...line,
      kind: 'site',
      templateId: 'modest-wardrobe',
      templateVersion: '1',
      params,
    };
    expect(studioItem(l)).toEqual({ model: 'modest-wardrobe', params, material: params.decor });
  });

  it('a bought-in thing has no picture', () => {
    expect(
      studioLink({ id: 'g', quantity: 1, kind: 'goods', name: 'Stul', price: 1, pick: null }),
    ).toBeNull();
  });
});
