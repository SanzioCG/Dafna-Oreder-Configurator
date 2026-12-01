import { defaultParams, generate } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL,
  PRODUCTS,
  isBazis,
  kindOf,
  modelName,
  modelsOf,
  templateFor,
} from './models';
import { isCustomerBlocking } from './useConfigurator';

describe("ADR-025 M-2: what the site sells - the collections' models per product", () => {
  it('Shkaf 4, Tumba 2, Stol 3 models, all MODEST; no parametric product on the start screen', () => {
    expect(PRODUCTS.map((p) => modelsOf(p).map((m) => m.templateId))).toEqual([
      ['modest-wardrobe', 'modest-office', 'modest-office-open', 'modest-combined'],
      ['modest-pedestal-3', 'modest-pedestal-2'],
      ['modest-desk', 'modest-workdesk-1', 'modest-workdesk-2'],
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
    const r = generate(t, { ...defaultParams(t), size });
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
});
