// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fadeOut } from './pictureFile';

describe('the shadow of a picture without a background', () => {
  it('ends in nothing; the furniture and the dark of the shadow stay', () => {
    const alphas = [0, 10, 24, 30, 48, 72, 120, 255];
    const data = new Uint8ClampedArray(alphas.flatMap((a) => [90, 80, 70, a]));
    fadeOut(data);
    const after = alphas.map((_, i) => data[i * 4 + 3]!);
    expect(after.slice(0, 3)).toEqual([0, 0, 0]);
    expect(after[3]).toBeLessThan(5);
    expect(after.slice(5)).toEqual([72, 120, 255]);
    expect([...after].sort((a, b) => a - b)).toEqual(after);
    expect([...data.slice(0, 3)]).toEqual([90, 80, 70]);
  });
});
