import { describe, expect, it } from 'vitest';
import { decorKey, sameBoard, usedBoards } from './sameBoard';

describe("a board's name appears once (user 2026-12-23)", () => {
  it.each([
    ['ЛДСП Ультрадекор 4,575 Кашемир 16мм', 'кашемир'],
    ['Ультрадекор Кашемир 16мм', 'кашемир'],
    ['ЛДСП Ультрадекор 5,0325 Белый шагрень 0110 16мм', 'белый шагрень'],
    ['ЛДСП Ультрадекор 4,575 Дуб Cонома', 'дуб сонома'],
    ['ЛДСП Ультрадекор 5,796 Дымчатый Зеленый 16мм', decorKey('Дымчатый зелёный')],
    ['ЛДСП Эггер 5,796 Диамант серый 16мм ST9', 'диамант серый'],
    ['K004 PW', ''],
  ])('%s -> %s', (name, key) => expect(decorKey(name)).toBe(key));

  it('another decor or another thickness is another board', () => {
    const b = (name: string, thicknessMm = 16) => ({ name, thicknessMm });
    expect(sameBoard(b('Кашемир'), b('ЛДСП Кашемир 16мм'))).toBe(true);
    expect(sameBoard(b('Кашемир'), b('Кашемир серый'))).toBe(false);
    expect(sameBoard(b('Орех Карини'), b('Орех Карини', 19))).toBe(false);
    expect(sameBoard(b('K1'), b('K2'))).toBe(false);
  });

  it('only what the sold models use', () => {
    const used = usedBoards();
    expect(used).toContain('ldsp_kashemir_5981_16');
    expect(used).toContain('hdf_white_3');
    expect(used).toContain('ldsp_smoky_green_c521_16');
    expect(used).not.toContain('ldsp_kashemir_01901_16');
    expect([...used].filter((id) => id.endsWith('_19'))).toEqual([]);
  });
});
