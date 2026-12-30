// @vitest-environment jsdom
import {
  B2B_MODELS,
  allMaterials,
  boardThickness,
  buildB2b,
  generate,
  type B2bPiece,
} from '@dafna/engine';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18n';
import { modelsOf, startParams } from '../state/models';
import { OwnForm } from './OwnForm';
import { INSIDE_KINDS, frontOf, kindOf, ownParts, sectionFor, withSection } from './inside';

afterEach(cleanup);
const thickness = boardThickness(allMaterials.materials);
const cabinets = B2B_MODELS.filter((m) => m.shape === 'cabinet');
const pieceOf = (id: string, patch: Partial<B2bPiece> = {}): B2bPiece => ({
  ...B2B_MODELS.find((m) => m.id === id)!.start,
  model: id,
  ...patch,
});

describe('ADR-059: what is inside, chosen by a drawing', () => {
  it('offers only what the height takes, and it stays what was chosen', () => {
    for (const m of cabinets)
      for (let height = m.height[0]; height <= m.height[1]; height += 50) {
        const p = pieceOf(m.id, { height, doors: 'full' });
        for (const kind of INSIDE_KINDS) {
          const s = sectionFor(p, kind);
          if (!s) continue;
          expect(kindOf(s), `${m.id} ${height} ${kind}`).toBe(kind);
          const { notes } = withSection(p, 0, s) as ReturnType<typeof buildB2b>;
          expect(notes).not.toContain('low_hanging');
          expect(notes).not.toContain('drawers_too_high');
        }
      }
  });

  it('the compartments to click are where the boards divide the cabinet', () => {
    const p = pieceOf('b2b-wardrobe', {
      width: 1700,
      sections: [0, 1, 2].map(() => ({ shelves: 0, drawers: 0, rail: false })),
    });
    const parts = ownParts(p);
    const walls = frontOf(buildB2b(p, thickness))!
      .boards.filter((b) => b.w < 40 && b.h > 1000)
      .map((b) => [b.x, b.x + b.w] as const)
      .sort((a, b) => a[0] - b[0]);
    expect(walls).toHaveLength(4);
    parts.forEach((part, i) => {
      expect(part.x0).toBeCloseTo(walls[i]![1], 5);
      expect(part.x1).toBeCloseTo(walls[i + 1]![0], 5);
    });
  });

  it('draws every option of every model of the site differently', () => {
    let seen = 0;
    for (const t of modelsOf('wardrobe')) {
      const def = t.parameters.find((p) => p.key === 'interior1' && p.customerVisible);
      if (!def) continue;
      const fronts = (def.options ?? []).map((o) =>
        JSON.stringify(frontOf(generate(t, { ...startParams(t), interior1: String(o) }))),
      );
      expect(new Set(fronts).size, t.templateId).toBe(fronts.length);
      seen += fronts.length;
    }
    expect(seen).toBeGreaterThan(8);
  });

  it('a compartment is picked in the drawing and filled by a card; the other one stays', () => {
    const pick = vi.fn();
    let last: B2bPiece | null = null;
    function Desk() {
      const [piece, setPiece] = useState(
        pieceOf('b2b-wardrobe', {
          width: 1200,
          sections: [
            { shelves: 1, drawers: 0, rail: true },
            { shelves: 1, drawers: 0, rail: true },
          ],
        }),
      );
      const [part, setPart] = useState(0);
      last = piece;
      return (
        <OwnForm
          id="a"
          piece={piece}
          others={undefined}
          inside={{
            part,
            pick: (i) => {
              pick(i);
              if (i !== null) setPart(i);
            },
          }}
          onChange={setPiece}
        />
      );
    }
    render(
      <I18nProvider>
        <Desk />
      </I18nProvider>,
    );
    expect(screen.getByTestId('b2b-fill-long_hang').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByTestId('b2b-part-2'));
    fireEvent.click(screen.getByTestId('b2b-fill-drawers_shelves'));
    expect(last!.sections[0]).toEqual({ shelves: 1, drawers: 0, rail: true });
    expect(last!.sections[1]).toMatchObject({ rail: false, drawers: 3 });
    expect(pick).toHaveBeenLastCalledWith(1);
    // its counts by hand; the same card again does not undo them
    fireEvent.click(screen.getByRole('button', { name: 'Tortmalar: kamaytirish' }));
    fireEvent.click(screen.getByTestId('b2b-fill-drawers_shelves'));
    expect(last!.sections[1]!.drawers).toBe(2);
    // the doors close when something else is chosen
    fireEvent.click(screen.getByRole('button', { name: "Yo'q" }));
    expect(pick).toHaveBeenLastCalledWith(null);
  });
});
