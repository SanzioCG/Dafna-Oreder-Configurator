import {
  FAMILY_MODELS,
  attachedFittings,
  hardwareV1,
  isReplaceable,
  modelHardwareRefs,
  type FittingKind,
  type PriceList,
  type Template,
} from '@dafna/engine';
import { translate } from '../i18n/I18n';
import { HW_KIND, type CatalogDraft } from './model';
import { offeredModels } from './sameBoard';

/** ADR-058 "Tashqi tovarlar": how a thing bought outside 1C gets into the collections' lists. */

/**
 * ADR-058 update 5 (founder 2027-01-01: "an outside good is what 1C does not have, it can be
 * anything"): an added board or fitting without a 1C item. Linked to one later, it stops being it.
 */
export const isOutside = (x: { id?: string; erpArticle?: string }, list: PriceList): boolean =>
  x.id === undefined ? !x.erpArticle : x.id.startsWith('x_') && !list.erpCodes?.[x.id];

/** the thickness of a board added here: the collections' decors are drawn in it */
export const OUTSIDE_BOARD_MM = 16;

export const goodsFamilies = (): string[] => [
  ...new Set(FAMILY_MODELS.map((m) => m.bazis!.family)),
];

const modelsOfFamily = (family: string) =>
  offeredModels().filter((m) => m.bazis!.family === family);

/** a place a fitting can take: one drawn item of one collection */
export interface Slot {
  /** "MODEST:foot_bingo_20" */
  key: string;
  family: string;
  ref: string;
  /** the drawn item, as the drawing office names it */
  drawn: string;
  /** the models it is on */
  models: string[];
}

/** a hardware item's name in the office's lists */
export const itemName = (id: string): string => {
  const i = hardwareV1.items.find((x) => x.id === id);
  if (!i) return id;
  if (i.model) return `${i.brand} ${i.model}`.trim();
  const named = translate('uz', i.nameKey);
  // the first catalogue's items have no name of their own: what they are, then
  return named === i.nameKey && HW_KIND[i.kind] ? `${HW_KIND[i.kind]} (hozirgisi)` : named;
};

export function slotsOf(kind: FittingKind): Slot[] {
  const uses = (m: Template, ref: string) => modelHardwareRefs(m).includes(ref);
  return goodsFamilies().flatMap((family) => {
    const models = modelsOfFamily(family);
    const refs = new Set(models.flatMap(modelHardwareRefs));
    return [...refs]
      .filter((ref) => {
        const i = hardwareV1.items.find((x) => x.id === ref);
        return i !== undefined && i.kind === kind && isReplaceable(i);
      })
      .map((ref) => ({
        key: `${family}:${ref}`,
        family,
        ref,
        drawn: itemName(ref),
        models: models.filter((m) => uses(m, ref)).map((m) => m.bazis!.names.uz ?? m.templateId),
      }));
  });
}

type Collections = NonNullable<CatalogDraft['collections']>;

/** the slots (of these) where the fitting `ref` stands now */
export const slotsWith = (collections: Collections | undefined, slots: Slot[], ref: string) =>
  slots.filter((s) => collections?.[s.family]?.hardware?.[s.ref] === ref).map((s) => s.key);

/** the collections the fitting is attached to, in use there or not */
export const attachedTo = (collections: Collections | undefined, ref: string): string[] =>
  Object.entries(collections ?? {})
    .filter(([, c]) => attachedFittings(c).includes(ref))
    .map(([family]) => family);

/** an entry not saved yet leaves the collections with it */
export function forget(collections: Collections | undefined, ref: string): Collections {
  return Object.fromEntries(
    Object.entries(collections ?? {}).map(([f, c]) => {
      const next = { ...c };
      if (c.decors) next.decors = c.decors.filter((d) => d !== ref);
      if (c.fittings) {
        next.fittings = c.fittings.filter((h) => h !== ref);
        if (next.fittings.length === 0) delete next.fittings;
      }
      if (c.hardware) {
        next.hardware = Object.fromEntries(
          Object.entries(c.hardware).filter(([, to]) => to !== ref),
        );
        if (Object.keys(next.hardware).length === 0) delete next.hardware;
      }
      return [f, next];
    }),
  );
}

/** founder 2026-12-30 ("ro'yxatdan chiqarish"): off the lists; the entry stays for old orders */
export function offList(draft: CatalogDraft, id: string, off: boolean): CatalogDraft {
  const shows = <T extends { id?: string; visible: boolean }>(x: T) =>
    x.id === id ? { ...x, visible: !off } : x;
  const rest = (draft.offList ?? []).filter((x) => x !== id);
  return {
    ...draft,
    materials: draft.materials.map(shows),
    hardware: draft.hardware.map(shows),
    offList: off ? [...rest, id] : rest,
  };
}

/** the site's price of a finished good, as the server counts it (engine goodsPrice) */
export const sitePrice = (cost: number, pct: number, list: PriceList) =>
  Math.round((cost * (1 + pct / 100)) / list.roundTo) * list.roundTo;
/** B2B's: whole thousands, up (server/b2bCost.ts) */
export const b2bPrice = (cost: number, pct: number) =>
  Math.ceil((cost * (1 + pct / 100)) / 1000) * 1000;
