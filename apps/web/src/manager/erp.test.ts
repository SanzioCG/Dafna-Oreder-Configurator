import { priceListDemo } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { applyErpPrices, type ErpPrice } from './erp';
import { EDGE_BAND_KEY, sheetFromName } from './model';

const p = (price: number | null, currency: string | null, unit = 'шт'): ErpPrice => ({
  name: 'x',
  unit,
  price,
  currency,
  stock: 1,
});

/** D-30: the 1C prices of the linked items into the price list */
describe('D-30 applyErpPrices', () => {
  it('hardware per unit, the edge band per metre, boards per sheet (per m² -> the sheet)', () => {
    const list = {
      ...priceListDemo,
      usdRate: 12900,
      boardSheets: { egger_w980_st2_16: { price: 0, lengthMm: 2800, widthMm: 2070 } },
      erpCodes: {
        hinge_samet_master_18: 'H18',
        [EDGE_BAND_KEY]: 'EB',
        egger_w980_st2_16: 'B1',
        ldsp_white_16: 'B2',
        slide_samet_smart: 'S1',
        plate_samet_5: 'P5',
        rail_holder: 'NOPE',
        castor_standard: 'C0',
      },
    };
    const r = applyErpPrices(list, {
      H18: p(11598.9, 'UZS'),
      EB: p(2500, 'сум', 'м'),
      B1: p(500000, 'UZS'),
      B2: p(70000, 'UZS', 'м2'),
      S1: p(10, 'USD'),
      P5: p(1, 'EUR'),
      C0: p(null, 'UZS'),
    });
    expect(r.list.hardware.hinge_samet_master_18).toBe(11599);
    expect(r.list.edgePerM).toBe(2500);
    expect(r.list.boardSheets?.egger_w980_st2_16).toEqual({
      price: 500000,
      lengthMm: 2800,
      widthMm: 2070,
    });
    // per m² on a 2750 × 1830 chipboard sheet
    expect(r.list.boardSheets?.ldsp_white_16?.price).toBe(Math.round((70000 * 2750 * 1830) / 1e6));
    expect(r.list.hardware.slide_samet_smart).toBe(129000); // USD x usdRate
    expect(r.notFound).toEqual(['rail_holder']);
    expect(r.noPrice).toEqual(['castor_standard']);
    expect(r.currency).toEqual(['plate_samet_5']);
    expect(r.updated).toHaveLength(5);
    // the input list is not changed
    expect(list.hardware.hinge_samet_master_18).toBe(priceListDemo.hardware.hinge_samet_master_18);
  });

  it("founder 2026-12-01: a board's sheet size comes from its 1C name too", () => {
    const named = (name: string, price: number, unit = 'лист'): ErpPrice => ({
      name,
      unit,
      price,
      currency: 'UZS',
      stock: 1,
    });
    const list = {
      ...priceListDemo,
      // a size typed by hand before: 1C's name wins
      boardSheets: { ldsp_kashemir_01901_16: { price: 600_000, lengthMm: 2800, widthMm: 2070 } },
      erpCodes: {
        ldsp_kashemir_5981_16: 'K1',
        ldsp_kashemir_01901_16: 'K2',
        hdf_white_3: 'H1',
        ldsp_white_16: 'W1',
      },
    };
    const r = applyErpPrices(list, {
      K1: named('ЛДСП Кроношпан 4,57 Кашемир 16мм', 400000),
      K2: named('ЛДСП Кашемир 4.57 кв. УФА', 111250, 'кв.м'),
      H1: named('ХДФ Белый Апельсин(лист)5,796', 150000),
      // no size in the name: the board keeps its sheet (here the default)
      W1: named('ЛДСП Белый 16мм', 300000),
    });
    expect(r.list.boardSheets?.ldsp_kashemir_5981_16).toEqual({
      price: 400000,
      lengthMm: 2500,
      widthMm: 1830,
    });
    // per m² on the 4.57 sheet from the name: 111 250 x 2.5 x 1.83
    expect(r.list.boardSheets?.ldsp_kashemir_01901_16).toEqual({
      price: Math.round((111250 * 2500 * 1830) / 1e6),
      lengthMm: 2500,
      widthMm: 1830,
    });
    expect(r.list.boardSheets?.hdf_white_3).toMatchObject({ lengthMm: 2800, widthMm: 2070 });
    expect(r.list.boardSheets?.ldsp_white_16).toMatchObject({ lengthMm: 2750, widthMm: 1830 });
  });
});

describe('sheetFromName', () => {
  it('the size or the sheet area as Dafna writes it in 1C; null when the name states none', () => {
    expect(sheetFromName('ЛДСП Кашемир 4.57 кв. УФА')).toEqual({ lengthMm: 2500, widthMm: 1830 });
    expect(sheetFromName('ЛДСП Кроношпан 4,57 Кашемир 16мм')).toEqual({
      lengthMm: 2500,
      widthMm: 1830,
    });
    expect(sheetFromName('ЛДСП Эггер 5,796 Дуб Барония 16мм')).toEqual({
      lengthMm: 2800,
      widthMm: 2070,
    });
    expect(sheetFromName('ЛДСП антрацит 5.8 кв. PE')).toEqual({ lengthMm: 2800, widthMm: 2070 });
    expect(sheetFromName('ЛДСП Кроностар 5,0325 Белый 16мм')).toEqual({
      lengthMm: 2750,
      widthMm: 1830,
    });
    expect(sheetFromName('ХДФ Белый Апельсин(лист)5,175')).toEqual({
      lengthMm: 2500,
      widthMm: 2070,
    });
    expect(sheetFromName('ЛХДФ Белый 2800х2070')).toEqual({ lengthMm: 2800, widthMm: 2070 });
    expect(sheetFromName('МДФ 2,8×1,22 18мм')).toEqual({ lengthMm: 2800, widthMm: 1220 });
    expect(sheetFromName('ЛДСП Белый 16мм')).toBeNull();
    expect(sheetFromName('Кромка ПВХ 19/1')).toBeNull();
  });
});
