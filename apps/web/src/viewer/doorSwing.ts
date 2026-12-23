import type { Panel } from '@dafna/engine';
import { panelBox } from './mechanisms';

/** Opening angles of the door animation (duration: DOOR_ANIM_SECONDS in Wardrobe3D). */
export const DOOR_OPEN_DEG = 100;
/** Leaves hinged on the same partition stop here so they never cross each other (D-1c). */
export const DOOR_OPEN_SHARED_DEG = 85;

/**
 * Partition (or outer side) a door leaf hinges on: 0 = left side panel, k = partition between
 * section k and k+1, n = right side panel.
 */
function hingeLine(p: Panel): number {
  const s = p.sectionIndex ?? 0;
  return p.hingeSide === 'right' ? s + 1 : s;
}

/** Open angle per leaf: 85° when another leaf hinges on the same partition, else 100°. */
export function openAngles(panels: Panel[]): Map<string, number> {
  const doors = panels.filter((p) => p.role === 'door');
  const count = new Map<number, number>();
  for (const d of doors) count.set(hingeLine(d), (count.get(hingeLine(d)) ?? 0) + 1);
  return new Map(
    doors.map((d) => [
      d.id,
      (count.get(hingeLine(d)) ?? 0) > 1 ? DOOR_OPEN_SHARED_DEG : DOOR_OPEN_DEG,
    ]),
  );
}

/** a leaf's gap to the board beside it is at most this wide (mm); wider is an open niche */
const GAP_MAX = 6;

/**
 * ADR-043 update 3: how far the shade behind a closed leaf reaches past each of its edges (mm),
 * to darken the gap round an inset door. Only towards a board that stands in front of the leaf's
 * back face right beside it (its thickness hides the shade's edge); 0 elsewhere, so nothing
 * shows round an overlay door. null: no such gap on any side.
 */
export function gapShade(
  door: Panel,
  panels: Panel[],
): { left: number; right: number; top: number; bottom: number } | null {
  const d = panelBox(door);
  const out = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const p of panels) {
    if (p.role === 'door' || p.id === door.id) continue;
    const b = panelBox(p);
    // beside the leaf in depth: from behind it to in front of its back face
    if (b.max[2] <= d.min[2] + 1 || b.min[2] >= d.min[2]) continue;
    const spans = (k: 0 | 1) => b.min[k] <= d.min[k] + GAP_MAX && b.max[k] >= d.max[k] - GAP_MAX;
    const reach = (gap: number) => (gap >= 0 && gap <= GAP_MAX ? gap + 1 : 0);
    if (spans(0)) {
      out.top = Math.max(out.top, reach(b.min[1] - d.max[1]));
      out.bottom = Math.max(out.bottom, reach(d.min[1] - b.max[1]));
    }
    if (spans(1)) {
      out.left = Math.max(out.left, reach(d.min[0] - b.max[0]));
      out.right = Math.max(out.right, reach(b.min[0] - d.max[0]));
    }
  }
  return out.left + out.right + out.top + out.bottom > 0 ? out : null;
}
