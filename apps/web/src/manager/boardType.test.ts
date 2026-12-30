import { priceListDemo } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { boardType, notBoard } from './boardType';
import { quickDraft } from './ErpCatalogSection';
import { applyErpPrices, type ErpPrice } from './erpApply';

describe("films are not boards (user 2026-12-23: frent plyonkalari qo'shilmasin)", () => {
  it.each([
    // names as eman.uz has them
    ['ЛДСП Ультрадекор 4,575 Дуб Табачный 16мм', '', 'ldsp'],
    ['ЛДСП Ультрадекор 4,575 Белый фасадный SM (гладкий)', '', 'ldsp'],
    ['ЛМДФ Ультрадекор 5,796 Морское дерево Винтаж 16мм', '', 'mdf'],
    ['ЛХДФ 3мм 2800*2070 Белый Апельсин 5,796кв Premium', '', 'hdf'],
    ['Пленка ПВХ Дуб Бранко мат', '', null],
    ['Плёнка Frente Дуб табачный', 'МДФ', null],
    ['Фасад Френте', '', null],
    ['Кромка 19/2 ПВХ Дуб Табачный', 'ЛДСП', null],
    ['КЕДР Столешница 38мм Полнотелый Дуб Крафт табачный', '', null],
    // named by the decor alone: the 1C folder decides
    ['Дуб табачный', 'Плёнка ПВХ для МДФ', null],
    ['Дуб табачный 5,796', 'ЛДСП / Ультрадекор', 'ldsp'],
    ['ЛДСП Дуб табачный', 'ЛДСП и кромка', 'ldsp'],
    ['Дуб табачный', '', null],
  ])('%s (%s): %s', (name, kind, type) => {
    expect(boardType(name, kind)).toBe(type);
  });

  it('"1C katalogi" does not take a film as a board', () => {
    const row = { key: 'k', article: 'K004', unit: 'м', price: 1, currency: 'сум', stock: 1 };
    const take = (name: string) => quickDraft({ ...row, name }, 'material', priceListDemo);
    expect(notBoard('Пленка ПВХ Дуб Табачный')).toBe(true);
    expect(take('Пленка ПВХ Дуб Табачный')).toBeNull();
    expect(take('ЛДСП Дуб Табачный 16мм')?.type).toBe('material');
  });

  it("a board linked to a film keeps its price; an added hinge's price is per piece", () => {
    const list = {
      ...priceListDemo,
      boardSheets: { x_m1: { price: 329_400, lengthMm: 2500, widthMm: 1830 } },
      erpCodes: { x_m1: 'K004 PW', x_h1: 'H-1' },
    };
    const p = (name: string, price: number): ErpPrice => ({
      name,
      unit: 'шт',
      price,
      currency: 'сум',
      stock: 1,
    });
    const r = applyErpPrices(list, {
      'K004 PW': p('Пленка ПВХ Дуб Табачный', 300_000),
      'H-1': p('Петля', 12_000),
    });
    expect(r.ambiguous).toEqual(['x_m1']);
    expect(r.list.boardSheets).toEqual(list.boardSheets);
    expect(r.list.hardware.x_h1).toBe(12_000);
  });

  it("a board's first price per pack waits for the manager (ADR-045 update 4)", () => {
    const list = { ...priceListDemo, boardSheets: {}, erpCodes: { x_m1: 'A1' } };
    const p = { name: 'ЛДСП Дуб 4,575', price: 9_000_000, currency: 'сум', stock: 1 };
    const pack = applyErpPrices(list, { A1: { ...p, unit: 'упак' } });
    expect(pack.list.boardSheets).toEqual({});
    expect(pack.held).toMatchObject([{ id: 'x_m1', from: 0, to: 9_000_000 }]);
    expect(applyErpPrices(list, { A1: { ...p, unit: 'лист' } }).updated).toEqual(['x_m1']);
  });
});
