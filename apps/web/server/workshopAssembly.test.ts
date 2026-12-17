// @vitest-environment node
import { FAMILY_MODELS, defaultParams, generate, hardwareV1 } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { assemblyParts, hardwareLabel } from './assemblyPdf';
import {
  buildWorkshopAssemblyPdf,
  drawingRows,
  edgeCode,
  workshopAssemblyInput,
} from './workshopAssemblyPdf';
import type { LeadRecord } from './types';

const model = (id: string) => FAMILY_MODELS.find((m) => m.templateId === id)!;

const build = (id: string, quantity = 1) => {
  const template = model(id);
  const params = defaultParams(template);
  const result = generate(template, params);
  return { template, params, result, quantity };
};

describe("ADR-035: the masters' drawing", () => {
  it('builds for every collection model, one or several pieces', async () => {
    for (const m of FAMILY_MODELS) {
      for (const quantity of [1, 3]) {
        const pdf = await buildWorkshopAssemblyPdf({
          id: 'DFN-261215-AB12',
          ...build(m.templateId, quantity),
        });
        expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
      }
    }
  }, 60_000);

  it('every board of the product is on the parts table exactly once', () => {
    for (const m of FAMILY_MODELS) {
      const { result } = build(m.templateId);
      const ids = assemblyParts(result).flatMap((p) => p.panelIds);
      const boards = result.panels.filter((p) => p.role !== 'frame').map((p) => p.id);
      expect([...ids].sort()).toEqual([...boards].sort());
    }
  });

  it('the panel specification: positions 1..n, every board once, counts and banding', () => {
    for (const m of FAMILY_MODELS) {
      const { result } = build(m.templateId);
      const rows = drawingRows(result);
      expect(rows.map((r) => r.position)).toEqual(rows.map((_, i) => i + 1));
      const boards = result.panels.filter((p) => p.role !== 'frame');
      expect(rows.flatMap((r) => r.panelIds).sort()).toEqual(boards.map((p) => p.id).sort());
      for (const r of rows) expect(r.material).not.toBe('');
    }
    const wardrobe = build('modest-wardrobe').result;
    const side = wardrobe.panels.find((p) => p.role === 'side')!;
    // a MODEST side: its two long edges banded
    expect(edgeCode(side)).toBe('L1L1');
    const back = wardrobe.panels.find((p) => p.role === 'back')!;
    expect(edgeCode(back)).toBe('');
  });

  it('the fasteners of the Bazis file have names (the card counts them)', () => {
    for (const m of FAMILY_MODELS)
      for (const h of build(m.templateId).result.hardware ?? []) {
        expect(hardwareV1.items.some((i) => i.id === h.ref)).toBe(true);
        expect(hardwareLabel(h.ref, 'uz')).not.toBe(h.ref);
      }
  });

  it('is built from a stored application (its count, note and change)', () => {
    const template = model('modest-wardrobe');
    const lead = {
      id: 'DFN-261215-AB12',
      templateId: 'modest-wardrobe',
      paramsJson: JSON.stringify(defaultParams(template)),
      quantity: 2,
      managerNote: 'Dastak chapda',
      edited: '2026-12-15 10:00:00 · Malika',
    } as LeadRecord;
    const input = workshopAssemblyInput(lead)!;
    expect(input.quantity).toBe(2);
    expect(input.managerNote).toBe('Dastak chapda');
    expect(input.edited).toContain('Malika');
    expect(workshopAssemblyInput({ ...lead, paramsJson: '{' })).toBeNull();
  });
});
