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
  /** a drawn hardware item -> the item the collection uses instead (same kind: hinge / slide) */
  hardware?: Record<string, string>;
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
