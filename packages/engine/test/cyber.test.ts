import { describe, expect, it } from 'vitest';
import {
  BAZIS_ARCHIVE,
  FAMILY_MODELS,
  catalogForTemplate,
  computeBom,
  computePrice,
  defaultParams,
  generate,
  priceListDemo,
  type Panel,
  type Template,
} from '../src/index.js';

/**
 * CYBER (2026-12-21): Dafna's new collection - five cabinets read from its Bazis files
 * (tools/bazis/families/cyber.json), sold as drawn (2.0.0, bazis-param-v5): a white smooth body
 * (UFA #0100), smoky green fronts (Ultradecor #C521) with their own green edge band, no handles
 * (tip-on).
 */
const IDS = [
  'cyber-office',
  'cyber-office-small',
  'cyber-wardrobe',
  'cyber-wardrobe-small',
  'cyber-combined',
];
const BODY = 'ldsp_white_ufa_0100_16';
const GREEN = 'ldsp_smoky_green_c521_16';
const cur = (id: string) => FAMILY_MODELS.find((m) => m.templateId === id)!;
const v1 = (id: string) => BAZIS_ARCHIVE[id]!['1.0.0']!;
const strip = (p: Panel) => JSON.parse(JSON.stringify(p)) as Panel;
const doors = (panels: Panel[]) => panels.filter((p) => p.role === 'door');

/** drawn size, parts, doors per model (from the Bazis files' main blocks) */
const DRAWN: Record<string, [string, number, number]> = {
  'cyber-office': ['800x1830x400', 15, 2],
  'cyber-office-small': ['800x1200x400', 9, 2],
  'cyber-wardrobe': ['800x1830x400', 12, 1],
  'cyber-wardrobe-small': ['800x1200x400', 9, 1],
  'cyber-combined': ['1200x1200x400', 15, 2],
};

describe('CYBER (2026-12-21): five cabinets from Dafna’s Bazis files', () => {
  it('the site shows them after MODEST, each 2.0.0 (bazis-param-v5) over its 1.0.0 import', () => {
    expect(
      FAMILY_MODELS.filter((m) => m.bazis!.family === 'CYBER').map((m) => m.templateId),
    ).toEqual(IDS);
    for (const id of IDS) {
      expect(cur(id).templateVersion).toBe('2.0.0');
      expect(cur(id).generator).toBe('bazis-param-v5');
      expect(v1(id).generator).toBe('bazis-model-v1');
      expect(catalogForTemplate(cur(id)).catalogVersion).toBe('1.4.0');
    }
  });

  it.each(IDS)('%s: the drawn size only, exactly as its file', (id) => {
    const [size, parts, leaves] = DRAWN[id]!;
    const t = cur(id);
    const [w, h, d] = size.split('x').map(Number);
    for (const [key, v] of [
      ['width', w],
      ['height', h],
      ['depth', d],
    ] as const) {
      const p = t.parameters.find((x) => x.key === key)!;
      expect(p.customerValues).toEqual([v]);
      expect([p.min, p.max, p.default, p.unconfirmed]).toEqual([v, v, v, false]);
    }
    const r = generate(t, defaultParams(t));
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.panels).toHaveLength(parts);
    expect(doors(r.panels)).toHaveLength(leaves);
    const drawn = v1(id).bazis!.sizes.find((s) => s.id === size)!;
    expect(r.panels.map(strip)).toEqual(drawn.panels.map(strip));
  });

  it('two colours: a white body, green inset doors banded green; HDF backs on the tall ones', () => {
    for (const id of IDS) {
      const r = generate(cur(id), defaultParams(cur(id)));
      for (const p of r.panels) {
        if (p.role === 'door') {
          expect(p.material, `${id} ${p.id}`).toBe(GREEN);
          expect(p.hingeMount).toBe('inset');
          for (const e of Object.values(p.edges))
            expect(e.bandId).toBe('pvc_smoky_green_c521_1_19');
        } else if (
          p.role === 'back' &&
          id.endsWith('-small') === false &&
          id !== 'cyber-combined'
        ) {
          expect(p.material, `${id} ${p.id}`).toBe('hdf_white_3');
        } else expect(p.material, `${id} ${p.id}`).toBe(BODY);
      }
    }
  });

  it('no handles: one tip-on per door, the file’s hinges, priced with nothing missing', () => {
    for (const id of IDS) {
      const t = cur(id);
      const r = generate(t, defaultParams(t));
      const hw = Object.fromEntries((r.hardware ?? []).map((h) => [h.ref, h.qty]));
      const tipOn = (hw.push_tipon_fz003 ?? 0) + (hw.push_tipon_hettich ?? 0);
      expect(tipOn, id).toBe(doors(r.panels).length);
      expect(hw.handle_rim_160).toBeUndefined();
      expect(hw.hinge_samet_master_18, id).toBeGreaterThanOrEqual(2 * doors(r.panels).length - 1);
      const price = computePrice(
        computeBom(t, defaultParams(t), r),
        catalogForTemplate(t),
        priceListDemo,
        t.productType,
      );
      expect(price.missing, id).toEqual([]);
      expect(price.total).toBeGreaterThan(0);
    }
  });

  it('bazis-param-v5: another decor replaces the body only, the fronts stay green', () => {
    const t = cur('cyber-office');
    const decor = t.parameters.find((p) => p.key === 'decor')!;
    const withOak: Template = {
      ...t,
      parameters: t.parameters.map((p) =>
        p === decor ? { ...p, options: [...p.options!, 'ldsp_oak_sonoma_16'] } : p,
      ),
    };
    const r = generate(withOak, { ...defaultParams(t), decor: 'ldsp_oak_sonoma_16' });
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    for (const p of r.panels)
      expect(p.material, p.id).toBe(
        p.role === 'door' ? GREEN : p.role === 'back' ? 'hdf_white_3' : 'ldsp_oak_sonoma_16',
      );
    const side = r.panels.find((p) => p.id === 'side-left')!;
    expect(side.edges.front.bandId).toBe('pvc_ldsp_oak_sonoma_16_1_19');
  });
});
