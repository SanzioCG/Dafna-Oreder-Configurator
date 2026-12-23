import { describe, expect, it } from 'vitest';
import { LIFT_MS } from '../presentation/reveal';
import { SHOW_SPEED_MM_S, liftStep, showStops } from './liftMotion';

describe('ADR-042: the desk drives to its height', () => {
  const run = (from: number, to: number) => {
    const path = [from];
    while (path.at(-1) !== to && path.length < 1000) path.push(liftStep(path.at(-1)!, to, 1 / 60));
    return path;
  };

  it('up and down, never past the height, in a few seconds, with a soft stop', () => {
    for (const [from, to] of [
      [720, 1200],
      [1200, 720],
    ] as const) {
      const path = run(from, to);
      expect(path.at(-1)).toBe(to);
      expect(path.length / 60).toBeLessThan(4);
      const steps = path.slice(1).map((y, i) => (y - path[i]!) * Math.sign(to - from));
      expect(Math.min(...steps)).toBeGreaterThan(0);
      expect(steps.at(-2)!).toBeLessThan(steps[0]!);
    }
  });

  it('stands still at its height; a long pause between frames does not jump', () => {
    expect(liftStep(750, 750, 1)).toBe(750);
    expect(liftStep(720, 1200, 30)).toBeLessThan(760);
  });

  it('the presentation: up, down, back to its own height, inside its part of the reveal', () => {
    const range = { minMm: 700, maxMm: 1200 };
    for (const rest of [700, 750, 950, 1200]) {
      const stops = showStops(range, rest);
      expect(stops).toEqual([1200, 700, rest]);
      let y = rest;
      let frames = 0;
      for (const to of stops)
        while (y !== to) {
          y = liftStep(y, to, 1 / 60, SHOW_SPEED_MM_S);
          frames += 1;
        }
      expect((frames / 60) * 1000).toBeLessThan(LIFT_MS);
    }
  });
});
