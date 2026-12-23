import {
  defaultParams,
  generate,
  wardrobeTemplate as T,
  type Panel,
  type Params,
} from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { DOOR_OPEN_DEG, DOOR_OPEN_SHARED_DEG, gapShade, openAngles } from './doorSwing';

const angles = (over: Params) => [
  ...openAngles(generate(T, { ...defaultParams(T), ...over }).panels).values(),
];

describe('door swing angles', () => {
  it('default 1360 (2 doubles): the two leaves on the middle partition open to 85°', () => {
    expect(angles({})).toEqual([
      DOOR_OPEN_DEG,
      DOOR_OPEN_SHARED_DEG,
      DOOR_OPEN_SHARED_DEG,
      DOOR_OPEN_DEG,
    ]);
  });

  it('3 singles L,L,R: no partition is shared, all open to 100°', () => {
    expect(
      angles({
        width: 1400, // D-22: single leaves <= 500 mm
        sections: 3,
        doorSection1: 'single_left',
        doorSection2: 'single_left',
        doorSection3: 'single_right',
      }),
    ).toEqual([100, 100, 100]);
  });

  it('single right + single left share partition 1: both 85°', () => {
    expect(
      angles({
        width: 1000, // D-22: single leaves <= 500 mm
        sections: 2,
        doorSection1: 'single_right',
        doorSection2: 'single_left',
      }),
    ).toEqual([85, 85]);
  });
});

/** ADR-043 update 3: the white back panel no longer shows through the gap above an inset door */
describe('the shade behind a closed inset leaf', () => {
  const box = (id: string, role: string, min: number[], max: number[]) =>
    ({
      id,
      role,
      lengthMm: max[0]! - min[0]!,
      thicknessMm: max[1]! - min[1]!,
      widthMm: max[2]! - min[2]!,
      position: [0, 1, 2].map((k) => (min[k]! + max[k]!) / 2),
      rotation: [0, 0, 0],
    }) as unknown as Panel;
  const door = box('door-1', 'door', [19, 19, 384], [481, 1781, 400]);
  const top = box('top', 'top', [0, 1784, 0], [500, 1800, 400]);
  const bottom = box('bottom', 'bottom', [0, 0, 0], [500, 16, 400]);
  const left = box('left', 'side', [0, 16, 0], [16, 1784, 400]);
  const right = box('right', 'side', [484, 16, 0], [500, 1784, 400]);

  it('inset: just past the 3 mm gap on all four sides, into the boards', () => {
    expect(gapShade(door, [door, top, bottom, left, right])).toEqual({
      left: 4,
      right: 4,
      top: 4,
      bottom: 4,
    });
  });

  it('nothing towards a side without a board (an open niche, another leaf)', () => {
    const low = box('shelf', 'shelf', [16, 900, 0], [484, 916, 382]);
    expect(gapShade(door, [door, low, top])).toEqual({ left: 0, right: 0, top: 4, bottom: 0 });
  });

  it('an overlay leaf (in front of the boards) gets none', () => {
    const over = box('door-1', 'door', [0, 0, 402], [500, 1800, 418]);
    expect(gapShade(over, [over, top, bottom, left, right])).toBeNull();
    const wardrobe = generate(T, defaultParams(T)).panels;
    for (const d of wardrobe.filter((p) => p.role === 'door')) {
      const g = gapShade(d, wardrobe);
      // the shade never reaches past the cabinet
      if (g) for (const v of Object.values(g)) expect(v).toBeLessThanOrEqual(7);
    }
  });
});
