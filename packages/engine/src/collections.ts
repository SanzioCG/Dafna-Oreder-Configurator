import type { BazisHardware, Template } from './types.js';

/**
 * Founder 2026-12-01: a collection's own assortment, chosen on the manager page ("Kolleksiyalar")
 * and kept in the catalog extension (extension.ts applies it): the decors it is offered in, the
 * sizes / counts each model is sold in (within its template's min..max) and the hardware it uses
 * instead of the drawn one. Assortment only, like the decor photos: it may change at any time;
 * the construction stays the template's.
 */
export interface CollectionSettings {
  /** the decors offered (board ids, built-in or added), in order; none = the models' own list */
  decors?: string[];
  /** model id -> size / count parameter -> the values sold */
  sizes?: Record<string, Record<string, number[]>>;
  /** a drawn hardware item -> the item the collection uses instead (same kind: canReplace) */
  hardware?: Record<string, string>;
  /**
   * ADR-058 update 4: the added fittings attached to the collection, in order, used or not; the
   * ones `hardware` names are attached all the same
   */
  fittings?: string[];
}

/** every added fitting of a collection: the attached ones and the ones in use */
export const attachedFittings = (c: CollectionSettings | undefined): string[] => [
  ...new Set([
    ...(c?.fittings ?? []),
    ...Object.values(c?.hardware ?? {}).filter((id) => /^(x_|new:|erp:)/.test(id)),
  ]),
];

/** what canReplace() needs to know of a hardware item */
export interface ReplaceItem {
  id: string;
  kind: string;
  use?: string;
}

/**
 * ADR-058: may a collection use another item instead of this drawn one? A hinge, slide, handle,
 * foot, castor, clothes rail, hanger or desk frame; not a push latch: its model is drawn without handles.
 */
export const isReplaceable = (i: ReplaceItem): boolean =>
  ['hinge', 'slide', 'handle', 'foot', 'castor', 'rail', 'hanger', 'lift_frame'].includes(i.kind) &&
  !i.id.startsWith('push_');

/**
 * Only by one of the same kind. A handle, foot or frame only by one the staff added: the built-in
 * ones are each drawn for their own models (a 20 mm foot, a 5 mm glide).
 */
export const canReplace = (from: ReplaceItem, to: ReplaceItem): boolean =>
  isReplaceable(from) &&
  from.kind === to.kind &&
  to.use !== 'production' &&
  (from.id === to.id || from.kind === 'hinge' || from.kind === 'slide' || to.id.startsWith('x_'));

/**
 * Every hardware item a collection model can have: what its drawings list, and what a wardrobe's
 * fills put in their place (a longer pull-out hanger in a deeper one, or a rail).
 */
export function modelHardwareRefs(template: Template): string[] {
  if (!template.bazis) return [];
  const fill = template.bazis.param?.interior;
  return [
    ...new Set([
      ...template.bazis.sizes.flatMap((s) => s.hardware.map((h) => h.ref)),
      ...(fill ? [...fill.pullOuts.map((h) => h.ref), fill.rail.ref, fill.rail.holder] : []),
    ]),
  ];
}

/** the most values one size / count list holds (the server refuses a longer one) */
export const MAX_SIZE_VALUES = 12;

let current: Readonly<Record<string, CollectionSettings>> = {};

/** extension.ts sets it on every applyCatalogExtension() */
export function setCollections(c: Record<string, CollectionSettings> | undefined): void {
  current = c ?? {};
}

/** the manager's settings of a template's collection (none for a parametric product) */
export function collectionOf(template: Template): CollectionSettings | undefined {
  return template.bazis ? current[template.bazis.family] : undefined;
}

/**
 * A collection model's hardware with the collection's replacements (the bill of materials, the
 * price and the "Mexanizmlar" step use it); counts stay the model's.
 */
export function collectionHardware(template: Template, hardware: BazisHardware[]): BazisHardware[] {
  const map = collectionOf(template)?.hardware;
  if (!map) return hardware;
  return hardware.map((h) => ({ ...h, ref: map[h.ref] ?? h.ref }));
}
