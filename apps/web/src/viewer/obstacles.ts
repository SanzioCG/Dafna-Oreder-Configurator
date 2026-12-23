import type { Panel } from '@dafna/engine';
import type { V3 } from './dimensions';
import { openAngles } from './doorSwing';
import { DRAWER_SHOW_PULL, panelBox } from './mechanisms';

/**
 * What sticks out of the product's box in 3D, as polygons in product mm, so that the dimension
 * lines keep clear of it too (ADR-044): the open leaves, and the drawers pulled out on
 * "Mexanizmlar".
 */
export function openParts(
  panels: Panel[],
  open: { doors: boolean; drawers: boolean },
  depthMm: number,
): V3[][] {
  const out: V3[][] = [];
  if (open.doors) {
    const angles = openAngles(panels);
    for (const p of panels) {
      if (p.role !== 'door') continue;
      const b = panelBox(p);
      const right = p.hingeSide === 'right';
      const a = ((angles.get(p.id) ?? 100) * Math.PI) / 180;
      const width = b.max[0] - b.min[0];
      const x0 = right ? b.max[0] : b.min[0];
      const x1 = x0 + (right ? -1 : 1) * width * Math.cos(a);
      const z0 = b.max[2];
      const z1 = z0 + width * Math.sin(a);
      out.push([
        [x0, b.min[1], z0],
        [x0, b.max[1], z0],
        [x1, b.max[1], z1],
        [x1, b.min[1], z1],
      ]);
    }
  }
  if (open.drawers)
    for (const p of panels) {
      if (p.role !== 'drawer_front') continue;
      const { min, max } = panelBox(p);
      const z1 = max[2] + DRAWER_SHOW_PULL * depthMm;
      for (const y of [min[1], max[1]])
        out.push([
          [min[0], y, max[2]],
          [max[0], y, max[2]],
          [max[0], y, z1],
          [min[0], y, z1],
        ]);
    }
  return out;
}
