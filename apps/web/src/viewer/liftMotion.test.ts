import { describe, expect, it } from 'vitest';
import { SHOW_CYCLE_MS, SHOW_SPEED_MM_S, liftStep, showTarget } from './liftMotion';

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

  it('the presentation: up to the top, down to the bottom, back to its height, again and again', () => {
    const range = { minMm: 700, maxMm: 1200 };
    let y = 750;
    const at: number[] = [];
    const dt = 1 / 60;
    for (let t = 0; t < 2 * SHOW_CYCLE_MS; t += dt * 1000) {
      y = liftStep(y, showTarget(t, range, 750), dt, SHOW_SPEED_MM_S);
      at.push(y);
    }
    expect(Math.max(...at)).toBe(1200);
    expect(Math.min(...at)).toBe(700);
    // it arrives before it turns round, and ends every round at the chosen height
    expect(at.filter((v) => v === 1200).length * dt).toBeGreaterThan(1);
    expect(at[Math.floor(SHOW_CYCLE_MS / 1000 / dt) - 2]).toBe(750);
    expect(at.at(-2)).toBe(750);
  });
});
