import {
  FAMILY_MODELS,
  decorThickness,
  hardwareV1,
  isReplaceable,
  ownDecors,
  type FittingKind,
  type PriceList,
  type Template,
} from '@dafna/engine';
import { translate } from '../i18n/I18n';
import { HW_KIND, newRef, type CatalogDraft } from './model';
import { offeredModels } from './sameBoard';

/** ADR-056 "Tashqi tovarlar": how a thing bought outside 1C gets into the collections' lists. */

/** the thickness of a board added here: the collections' decors are drawn in it */
export const OUTSIDE_BOARD_MM = 16;

export const goodsFamilies = (): string[] => [
  ...new Set(FAMILY_MODELS.map((m) => m.bazis!.family)),
];

const modelsOfFamily = (family: string) =>
  offeredModels().filter((m) => m.bazis!.family === family);

/** the collections with a model drawn in this board */
export const boardFamilies = (): string[] =>
  goodsFamilies().filter((f) =>
    modelsOfFamily(f).some((m) => decorThickness(m) === OUTSIDE_BOARD_MM),
  );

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
  const uses = (m: Template, ref: string) =>
    m.bazis!.sizes.some((s) => s.hardware.some((h) => h.ref === ref));
  return goodsFamilies().flatMap((family) => {
    const models = modelsOfFamily(family);
    const refs = new Set(
      models.flatMap((m) => m.bazis!.sizes.flatMap((s) => s.hardware.map((h) => h.ref))),
    );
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

/** puts the fitting into the chosen slots and takes it out of the others it stood in */
export function putInSlots(
  collections: Collections | undefined,
  slots: Slot[],
  chosen: string[],
  ref: string,
): Collections {
  const out: Collections = { ...collections };
  for (const s of slots) {
    const hardware = { ...out[s.family]?.hardware };
    if (chosen.includes(s.key)) hardware[s.ref] = ref;
    else if (hardware[s.ref] === ref) delete hardware[s.ref];
    else continue;
    const next = { ...out[s.family], hardware };
    if (Object.keys(hardware).length === 0) delete (next as { hardware?: unknown }).hardware;
    out[s.family] = next;
  }
  return out;
}

/** adds the board to the collections' colours; one without a list of its own keeps its colours */
export function addDecor(
  collections: Collections | undefined,
  families: string[],
  ref: string,
): Collections {
  const out: Collections = { ...collections };
  for (const f of families) {
    const now = out[f]?.decors ?? [...new Set(modelsOfFamily(f).flatMap(ownDecors))];
    out[f] = { ...out[f], decors: [...new Set([...now, ref])] };
  }
  return out;
}

/** an entry not saved yet leaves the collections with it */
export function forget(collections: Collections | undefined, key: string): Collections {
  const ref = newRef(key);
  return Object.fromEntries(
    Object.entries(collections ?? {}).map(([f, c]) => {
      const next = { ...c };
      if (c.decors) next.decors = c.decors.filter((d) => d !== ref);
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

/** the customer's price of a finished good, as the server counts it (engine goodsPrice) */
export const customerPrice = (cost: number, list: PriceList) =>
  Math.round((cost * (1 + list.markupPct / 100)) / list.roundTo) * list.roundTo;
