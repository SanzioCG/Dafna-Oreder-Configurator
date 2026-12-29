// @vitest-environment node
import { FAMILY_MODELS, defaultParams, generate, modelFittings, type Fitting } from '@dafna/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildAssemblyPdf } from './assemblyPdf';
import { Sheet, buildOrderPdf } from './orderSheet';
import { drawFitting } from './pdfFittings';
import { Writer, boardBox } from './pdfKit';
import type { LeadRecord } from './types';
import { buildWorkshopAssemblyPdf } from './workshopAssemblyPdf';

vi.mock('./pdfFittings', async (original) => {
  const real = await original<typeof import('./pdfFittings')>();
  return { ...real, drawFitting: vi.fn(real.drawFitting) };
});

/**
 * Founder, 2026-12-29: the feet are part of a cabinet's size. The height the customer picks is from the
 * floor to the top, feet included, and every drawing writes and draws that same height (ADR-049).
 */
const cases = FAMILY_MODELS.filter((m) => !m.templateId.startsWith('tinario')).flatMap((m) => {
  const def = m.parameters.find((p) => p.key === 'height') as unknown as {
    min: number;
    max: number;
    customerValues: number[];
  };
  const heights = [...new Set([def.min, ...def.customerValues, def.max])];
  return heights.map((height) => [m.templateId, height, m] as const);
});

afterEach(() => vi.restoreAllMocks());

describe('the feet are inside the height, in every drawing', () => {
  it.each(cases)(
    '%s %i mm',
    async (_id, height, template) => {
      const params = { ...defaultParams(template), height };
      const result = generate(template, params);
      const boxes = result.panels.map(boardBox);
      const top = Math.max(...boxes.map((b) => b.max[1]));
      const underside = Math.min(...boxes.map((b) => b.min[1]));
      const feet = modelFittings(template, result).filter((f) => f.kind === 'foot');
      const footMm = result.hardware!.some((h) => h.ref === 'foot_bingo_20') ? 20 : 5;
      // the product itself: the boards start on the feet and end at the chosen height
      expect(feet.length).toBeGreaterThanOrEqual(4);
      expect(underside).toBeCloseTo(footMm, 3);
      expect(top).toBeCloseTo(height, 3);

      const dim = vi.spyOn(Writer.prototype, 'dim');
      const text = vi.spyOn(Writer.prototype, 'text');
      const drawn = vi.mocked(drawFitting);
      const feetDrawn = () =>
        drawn.mock.calls.filter((c) => (c[1] as Fitting).kind === 'foot').length;
      /** the overall height and width of the front view: what is written, and the length of the line */
      const checkDims = () => {
        const lines = dim.mock.calls.map(([x1, y1, x2, y2, label]) => ({
          up: x1 === x2,
          length: Math.hypot(x2 - x1, y2 - y1),
          label,
        }));
        const width = lines.find((l) => !l.up && l.label === String(result.dimensions!.widthMm))!;
        const tall = lines.find((l) => l.up && l.label === String(height))!;
        expect(tall, JSON.stringify(lines)).toBeDefined();
        expect(tall.length / width.length).toBeCloseTo(height / result.dimensions!.widthMm, 3);
        // the front and the side view each show every foot
        expect(feetDrawn()).toBeGreaterThanOrEqual(2 * feet.length);
      };

      const lead = {
        id: 'T',
        createdAt: '2026-12-29 12:00:00',
        firstName: '',
        lastName: '',
        phone: '',
        kiosk: '',
        managerNote: '',
        lang: 'uz',
        quantity: 1,
        templateId: template.templateId,
      } as LeadRecord;
      const across = vi.spyOn(Sheet.prototype, 'dimH');
      const up = vi.spyOn(Sheet.prototype, 'dimV');
      drawn.mockClear();
      await buildOrderPdf({ lead, template, params, result });
      const mm = (v: number) => String(v).replace('.', ',');
      const wide = across.mock.calls.find((c) => c[3] === mm(result.dimensions!.widthMm))!;
      const high = up.mock.calls.find((c) => c[3] === mm(height))!;
      expect(high, JSON.stringify(up.mock.calls)).toBeDefined();
      expect((high[2] - high[1]) / (wide[1] - wide[0])).toBeCloseTo(
        height / result.dimensions!.widthMm,
        3,
      );
      expect(feetDrawn()).toBeGreaterThanOrEqual(2 * feet.length);

      dim.mockClear();
      drawn.mockClear();
      await buildWorkshopAssemblyPdf({ id: 'T', template, params, result, quantity: 1 });
      checkDims();

      text.mockClear();
      await buildAssemblyPdf({ id: 'T', lang: 'uz', template, params, result });
      expect(text.mock.calls.some(([t]) => t.includes(` × ${height / 10} sm`))).toBe(true);
    },
    30_000,
  );
});
