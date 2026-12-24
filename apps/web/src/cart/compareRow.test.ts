import { describe, expect, it } from 'vitest';
import { ROW_GAP_M, compareRow, moveItem, placeInRow } from './compareRow';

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

describe('changing places in the row (ADR-046)', () => {
  const wide = { widthMm: 1000, heightMm: 1830, depthMm: 400 };
  const thin = { widthMm: 500, heightMm: 1830, depthMm: 400 };

  it('stays until its side passes the middle of the neighbour', () => {
    const row = [wide, thin, wide];
    const { x } = compareRow(row);
    expect(placeInRow(row, 0, x[0]!)).toBe(0);
    expect(placeInRow(row, 0, x[1]! - 0.5 - 0.01)).toBe(0);
    expect(placeInRow(row, 0, x[1]! - 0.5 + 0.01)).toBe(1);
  });

  it('passes several neighbours in one move, both ways, and stops at the ends', () => {
    const row = [thin, wide, thin, wide];
    expect(placeInRow(row, 0, 99)).toBe(3);
    expect(placeInRow(row, 3, -99)).toBe(0);
  });

  it('does not jump back at the point where it changed places', () => {
    const row = [wide, thin];
    const centre = compareRow(row).x[1]! - 0.5 + 0.01;
    expect(placeInRow(row, 0, centre)).toBe(1);
    expect(placeInRow(moveItem(row, 0, 1), 1, centre)).toBe(1);
  });

  it('moves one item, the others keep their order', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });
});
