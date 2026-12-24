import { describe, expect, it } from 'vitest';
import { ROW_GAP_M, compareRow } from './compareRow';

describe('compareRow (ADR-046)', () => {
  const low = { widthMm: 800, heightMm: 1200, depthMm: 400 };
  const tall = { widthMm: 500, heightMm: 1830, depthMm: 600 };

  it('stands the products next to each other at true size, without touching', () => {
    const { x, box } = compareRow([low, tall, low]);
    expect(x[1]! - 0.25 - (x[0]! + 0.4)).toBeCloseTo(ROW_GAP_M);
    expect(x[2]! - 0.4 - (x[1]! + 0.25)).toBeCloseTo(ROW_GAP_M);
    expect(box.min[0]).toBeCloseTo(x[0]! - 0.4);
    expect(box.max[0]).toBeCloseTo(x[2]! + 0.4);
    expect(box.min[0]).toBeCloseTo(-box.max[0]);
  });

  it('the box holds the tallest and the deepest product', () => {
    const { box } = compareRow([low, tall]);
    expect(box.max[1]).toBeCloseTo(1.83);
    expect(box.min[2]).toBeCloseTo(-0.6);
  });

  it('one product stands in the middle', () => {
    expect(compareRow([low]).x[0]).toBeCloseTo(0);
  });
});
