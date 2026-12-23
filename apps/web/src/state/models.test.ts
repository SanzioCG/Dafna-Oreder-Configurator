import { defaultParams, generate } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL,
  PRODUCTS,
  isBazis,
  kindOf,
  modelName,
  modelsOf,
  optionsOf,
  sizeCount,
  sizeOptions,
  templateFor,
} from './models';
import { isCustomerBlocking } from './useConfigurator';

describe("ADR-025 M-2: what the site sells - the collections' models per product", () => {
  it('Shkaf 4 + 5 (CYBER), Tumba 2, Stol 3 models; no parametric product on the start screen', () => {
    expect(PRODUCTS.map((p) => modelsOf(p).map((m) => m.templateId))).toEqual([
      [
        'modest-wardrobe',
        'modest-office',
        'modest-office-open',
        'modest-combined',
        // CYBER (2026-12-21)
        'cyber-office',
        'cyber-office-small',
        'cyber-wardrobe',
        'cyber-wardrobe-small',
        'cyber-combined',
      ],
      ['modest-pedestal-3', 'modest-pedestal-2'],
      [
        'modest-desk',
        'modest-workdesk-1',
        'modest-workdesk-2',
        'tinario-desk-1',
        'tinario-desk-2',
        'tinario-desk-3',
      ],
    ]);
    for (const p of PRODUCTS)
      for (const m of modelsOf(p)) {
        expect(isBazis(m)).toBe(true);
        expect(kindOf(m)).toBe(p);
      }
  });

  it.each(
    PRODUCTS.flatMap((p) => modelsOf(p)).flatMap((m) =>
      m.bazis!.sizes.map((s) => [m.templateId, s.id]),
    ),
  )('%s %s: generates with no issue at all', (id, size) => {
    const t = templateFor(id);
    const [width, height, depth] = size.split('x').map(Number);
    const r = generate(t, { ...defaultParams(t), width, height, depth });
    expect(r.issues.filter(isCustomerBlocking)).toEqual([]);
    expect(r.issues).toEqual([]);
    expect(r.panels.length).toBeGreaterThan(0);
  });

  it('names in both languages; an unknown id falls back to the default model', () => {
    const t = templateFor('modest-pedestal-3');
    expect(modelName(t, 'uz')).toBe('Tumba MODEST 3');
    expect(modelName(t, 'ru')).toBe('Тумба MODEST 3');
    expect(templateFor('sofa').templateId).toBe(DEFAULT_MODEL);
    // stored applications of the parametric products still find their template
    expect(templateFor('wardrobe').templateId).toBe('wardrobe');
    expect(modelName(templateFor('desk'), 'uz')).toBe('Stol');
  });

  it('founder 2026-12-01: the size options and how many combinations a model has', () => {
    const office = templateFor('modest-office');
    // founder 2026-12-04
    expect(sizeOptions(office)).toEqual({
      width: [500, 600, 700, 800, 900, 1000],
      depth: [400, 450, 500, 550, 600],
      height: [1500, 1600, 1700, 1830, 1900, 2000, 2100, 2200],
    });
    expect(sizeCount(office)).toBe(240);
    expect(optionsOf(office, 'shelves')).toEqual([3, 4, 5]);
    expect(optionsOf(templateFor('modest-pedestal-3'), 'drawers')).toEqual([2, 3, 4]);
    expect(sizeCount(templateFor('modest-desk'))).toBe(80);
  });
});
