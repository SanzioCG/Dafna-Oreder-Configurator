import type { LiftShow } from './liftMotion';
import {
  brandItem,
  collectionHardware,
  extensionHardware,
  hardwarePhoto,
  hardwareV1,
  type FittingKind,
  type GenerateResult,
  type HardwareCatalog,
  type Panel,
  type Template,
} from '@dafna/engine';
import { Euler, Vector3 } from 'three';

/**
 * D-10: the "Mexanizmlar" step shows the chosen mechanisms in 3D: doors open with their cup
 * hinges highlighted, drawers pulled out with their slides highlighted; "Ko'rish" plays how
 * the door / drawer closes (standard vs soft close). Pure helpers (tested without WebGL).
 */

export type MechanismKind = 'hinge' | 'slide';

export interface MechanismDemo {
  kind: MechanismKind;
  brand: string;
  /** bumps on every "Ko'rish" (replays the same brand) */
  seq: number;
}

export interface MechanismView {
  /** the hardware step: open, pull out, highlight */
  show: boolean;
  hingeBrand: string;
  slideBrand: string;
  demo: MechanismDemo | null;
  /** ADR-025: a collection model's hinges per door leaf from its Bazis file (else the rule) */
  hingesPerDoor?: number | null;
  /** ADR-042: the electric desk going up and down in the presentation */
  liftShow?: LiftShow | null;
}

/** ADR-025: one mechanism of a collection model, as its Bazis file has it */
export interface ModelMechanism {
  kind: MechanismKind;
  /** the hardware catalogue item ("hinge_samet_master_18") */
  ref: string;
  /** hinges in pieces, slides in pairs (as the bill of materials counts them) */
  qty: number;
  /** "Samet Master 18 mm", "Camet SO Class" (brand names are never translated) */
  name: string;
  softClose: boolean;
  /** the brand key the 3D view and the closing demo use ("samet", "samet_ball") */
  brand: string;
}

/**
 * Founder 2026-12-01: a collection model's "Mexanizmlar" shows its own hinges and slides (Samet,
 * from the Bazis file; nothing to choose). The brand key is the catalogue's for that item, else
 * the key of the same brand with the same closing (Samet Master 18 mm closes as Master 0 mm).
 */
export function modelMechanisms(
  result: GenerateResult,
  template?: Template,
  hw: HardwareCatalog = hardwareV1,
): ModelMechanism[] {
  const out: ModelMechanism[] = [];
  // founder 2026-12-01: with the collection's replacements (the manager page's choice)
  const own = result.hardware ?? [];
  for (const { ref, qty } of template ? collectionHardware(template, own) : own) {
    const item = hw.items.find((i) => i.id === ref);
    const kind = item?.kind;
    if (!item || (kind !== 'hinge' && kind !== 'slide') || qty <= 0) continue;
    const keys = Object.entries(hw.brands[kind] ?? {});
    const same = (id: string) => {
      const other = hw.items.find((i) => i.id === id);
      return other?.brand === item.brand && other.softClose === item.softClose;
    };
    const brand =
      keys.find(([, id]) => id === ref)?.[0] ?? keys.find(([, id]) => same(id))?.[0] ?? 'strax';
    const name = item.brand && item.model ? `${item.brand} ${item.model}` : item.nameKey;
    out.push({ kind, ref, qty, name, softClose: item.softClose === true, brand });
  }
  return out;
}

/**
 * Founder 2026-12-05 (Figma B4): the clothes' hanger of a collection model, shown on "Mexanizmlar"
 * and in the review - a pull-out hanger (40 / 45 / 50 cm deep: 350 / 400 / 450 mm) or a rail
 * across the compartment on two holders (55 / 60 cm). The customer pays for it, so they see it.
 */
export interface ModelHanger {
  kind: 'pullout' | 'rail';
  /** the hardware catalogue item ("hanger_pullout_400", "rail_oval_25") */
  ref: string;
  /** ADR-058: the one the staff added for the collection: its name, photo and text */
  added?: { name: string; info?: string; photoUrl?: string };
  /** its photo from the manager page, the drawn one's too */
  photoUrl?: string;
  /** pull-out hangers / rails (one per hanging compartment) */
  count: number;
  /** a pull-out hanger's length; a rail's (each, side to side) */
  lengthMm: number;
}

export function modelHangers(
  result: GenerateResult,
  template?: Template,
  hw: HardwareCatalog = hardwareV1,
): ModelHanger[] {
  const own = result.hardware ?? [];
  // the drawn items: a replacement keeps their length and count
  const items = own;
  const used = template ? collectionHardware(template, own) : own;
  const addedAt = (i: number) => {
    const h = extensionHardware(used[i]!.ref);
    return h && { name: `${h.brand} ${h.model}`, info: h.info, photoUrl: h.photoUrl };
  };
  const more = (i: number) => {
    const added = addedAt(i);
    const photoUrl = hardwarePhoto(used[i]!.ref);
    return { ...(added ? { added } : {}), ...(photoUrl ? { photoUrl } : {}) };
  };
  const kind = (ref: string) => hw.items.find((i) => i.id === ref)?.kind;
  const out: ModelHanger[] = [];
  for (const [i, { ref, qty }] of items.entries()) {
    if (qty <= 0) continue;
    if (kind(ref) === 'hanger') {
      const lengthMm = Number(/_(\d+)$/.exec(ref)?.[1] ?? 0);
      out.push({ kind: 'pullout', ref, count: qty, lengthMm, ...more(i) });
    }
    if (kind(ref) === 'rail') {
      // the rail is counted in metres, its holders in pieces (two per rail)
      const holders = items.find((h) => kind(h.ref) === 'rail_holder')?.qty ?? 2;
      const count = Math.max(1, Math.round(holders / 2));
      out.push({
        kind: 'rail',
        ref,
        count,
        lengthMm: Math.round((qty * 1000) / count),
        ...more(i),
      });
    }
  }
  return out;
}

/**
 * ADR-058: the handles, feet, castors and desk frame the staff added for the collection, shown
 * with their photo. Founder 2026-12-30: a drawn one too, once the staff put a photo to it; one
 * without a photo is not listed, there is nothing to tell apart.
 */
export interface AddedFitting {
  kind: Exclude<FittingKind, MechanismKind | 'rail' | 'hanger'>;
  /** the collection's own, listed for its photo */
  drawn?: true;
  ref: string;
  qty: number;
  /** a drawn one's may be a key of the dictionary */
  name: string;
  info?: string;
  photoUrl?: string;
}

const SHOWN_APART = ['handle', 'foot', 'castor', 'lift_frame'] as const;

export function addedFittings(result: GenerateResult, template: Template): AddedFitting[] {
  const own = collectionHardware(template, result.hardware ?? []);
  return own.flatMap(({ ref, qty }): AddedFitting[] => {
    const h = extensionHardware(ref);
    const photoUrl = h ? undefined : hardwarePhoto(ref);
    if (photoUrl && qty > 0) {
      const item = hardwareV1.items.find((i) => i.id === ref);
      const kind = SHOWN_APART.find((k) => k === item?.kind);
      const name = item?.kind === 'lift_frame' ? 'hw.lift.name' : item?.nameKey;
      return kind && name ? [{ kind, drawn: true, ref, qty, name, photoUrl }] : [];
    }
    if (!h || h.kind === 'hinge' || h.kind === 'slide' || qty <= 0) return [];
    // shown with the drawn hangers (modelHangers)
    if (h.kind === 'rail' || h.kind === 'hanger') return [];
    return [
      { kind: h.kind, ref, qty, name: `${h.brand} ${h.model}`, info: h.info, photoUrl: h.photoUrl },
    ];
  });
}

/** Highlight colour of the mechanism glyphs (the legend dot uses the same). */
export const MECH_COLOR = '#ffad1f';
/** Drawers come out by this share of their box depth on the hardware step. */
export const DRAWER_SHOW_PULL = 0.6;

/** Cup-hinge centres from the bottom of the leaf: 100 mm from each end, the rest evenly. */
export function hingeOffsets(heightMm: number, count: number, endMm = 100): number[] {
  if (count <= 1) return [heightMm / 2];
  const span = heightMm - 2 * endMm;
  return Array.from({ length: count }, (_, i) => endMm + (span * i) / (count - 1));
}

/** Drawer id ("s1-drawer-2") -> its panels (front, sides, back, bottom). */
export function drawerGroups(panels: Panel[]): Map<string, Panel[]> {
  const groups = new Map<string, Panel[]>();
  for (const p of panels) {
    const m = /^(.+-drawer-\d+)-/.exec(p.id);
    if (!m || !p.role.startsWith('drawer_')) continue;
    const list = groups.get(m[1]!) ?? [];
    list.push(p);
    groups.set(m[1]!, list);
  }
  return groups;
}

export interface Box3mm {
  min: [number, number, number];
  max: [number, number, number];
}

/** Axis-aligned box of a board in product mm (rotations are multiples of 90°). */
export function panelBox(p: Panel): Box3mm {
  const DEG = Math.PI / 180;
  const e = new Euler(p.rotation[0] * DEG, p.rotation[1] * DEG, p.rotation[2] * DEG, 'XYZ');
  const half = [p.lengthMm / 2, p.thicknessMm / 2, p.widthMm / 2];
  const ext = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const v = new Vector3(
      axis === 0 ? half[0] : 0,
      axis === 1 ? half[1] : 0,
      axis === 2 ? half[2] : 0,
    );
    v.applyEuler(e);
    ext[0]! += Math.abs(v.x);
    ext[1]! += Math.abs(v.y);
    ext[2]! += Math.abs(v.z);
  }
  const [x, y, z] = p.position;
  return {
    min: [x - ext[0]!, y - ext[1]!, z - ext[2]!],
    max: [x + ext[0]!, y + ext[1]!, z + ext[2]!],
  };
}

const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

/**
 * Closing demo, progress 1 = open … 0 = closed, at `t` seconds; null = finished.
 * - standard (Strax): speeds up all the way and hits the carcass (a small bounce);
 * - soft close (Hettich): closes fast to ~15 %, then the damper brakes it to a slow stop.
 * Then it stays closed for a moment and opens again.
 */
export function demoProgress(brand: string, t: number): number | null {
  if (t < 0) return 1;
  // D-28: soft close from the hardware catalog (Hettich, Samet Master, Samet soft slides, …)
  const soft = ['hinge', 'slide'].some((k) => brandItem(k, brand)?.softClose === true);
  if (soft) {
    if (t < 0.35) return 1 - 0.85 * (t / 0.35) ** 2;
    if (t < 1.75) return 0.15 * (1 - (1 - (1 - (t - 0.35) / 1.4) ** 3));
    if (t < 2.5) return 0;
    if (t < 3.2) return easeInOut(clamp01((t - 2.5) / 0.7));
    return null;
  }
  if (t < 0.5) return 1 - (t / 0.5) ** 2;
  if (t < 0.7) return 0.04 * Math.sin(Math.PI * ((t - 0.5) / 0.2));
  if (t < 1.5) return 0;
  if (t < 2.2) return easeInOut(clamp01((t - 1.5) / 0.7));
  return null;
}

/**
 * Which drawers sit behind which door: a door covers a drawer when their boxes overlap across
 * the front (X) and in height (Y). Such a drawer may only come out once its doors are open, and
 * those doors may only close once it is back in (no board ever passes through another).
 */
export function doorCoverage(panels: Panel[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const groups = drawerGroups(panels);
  const boxes = [...groups].map(([id, parts]) => {
    const bs = parts.map(panelBox);
    return {
      id,
      min: [0, 1].map((k) => Math.min(...bs.map((b) => b.min[k]!))),
      max: [0, 1].map((k) => Math.max(...bs.map((b) => b.max[k]!))),
    };
  });
  for (const door of panels.filter((p) => p.role === 'door')) {
    const d = panelBox(door);
    const eps = 1;
    out.set(
      door.id,
      boxes
        .filter((b) =>
          [0, 1].every((k) => d.min[k]! < b.max[k]! - eps && b.min[k]! < d.max[k]! - eps),
        )
        .map((b) => b.id),
    );
  }
  return out;
}

/** Shared animation state of one product: door progress (0..1) and drawer offset (mm). */
export interface MotionState {
  door: Map<string, number>;
  drawer: Map<string, number>;
  /** the hinge demo is waiting / playing: drawers behind doors stay in */
  holdDrawers: boolean;
}

/** a door counts as open for a drawer from this progress on */
export const DOOR_CLEAR = 0.98;
/** a drawer counts as in (doors may close) below this offset, mm */
export const DRAWER_IN_MM = 1;
