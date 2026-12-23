import {
  FAMILY_MODELS,
  allMaterials,
  collectionDecors,
  currentTemplate,
  defaultParams,
  type Params,
  type Template,
} from '@dafna/engine';
import { translate, type Lang } from '../i18n/translate';

/**
 * ADR-025 M-2: what the site sells — the models of Dafna's collections (families read from its
 * Bazis files), grouped under three products. A product's screen lists every collection's models
 * of that product (founder 2026-12-01: collections, not types; no "Noldan boshlash").
 */
export type ProductId = 'wardrobe' | 'pedestal' | 'desk';
export const PRODUCTS: ProductId[] = ['wardrobe', 'pedestal', 'desk'];

/** the model the configurator holds before the customer picks one (the 3D behind the start) */
export const DEFAULT_MODEL = 'modest-wardrobe';

export const isBazis = (t: Template) => t.bazis !== undefined;

/** the product a template belongs to: wardrobe / pedestal / desk */
export const kindOf = (t: Template): ProductId => t.productType as ProductId;

/** a product id's current template (a collection model, or an archived parametric product) */
export function templateFor(id: string): Template {
  return currentTemplate(id) ?? currentTemplate(DEFAULT_MODEL)!;
}

/**
 * ADR-042 (founder 2026-12-23: "only the 16 mm one for now"): built but not offered yet. Their
 * templates stay registered; taking an id out of this list puts the desk on the site.
 */
const NOT_OFFERED: ReadonlySet<string> = new Set(['tinario-desk-2', 'tinario-desk-3']);

/** every collection's models of a product, collection after collection */
export const modelsOf = (product: ProductId): Template[] =>
  FAMILY_MODELS.filter((m) => m.productType === product && !NOT_OFFERED.has(m.templateId));

/**
 * the values a collection model offers for one parameter (numbers), [] when it has none: an
 * integer's customer values (founder 2026-12-01: the range is the construction's, the list what
 * is sold), an enum's options
 */
export function optionsOf(t: Template, key: string): number[] {
  const def = t.parameters.find((p) => p.key === key);
  return (def?.customerValues ?? def?.options ?? []).map(Number).sort((a, b) => a - b);
}

/**
 * What a model opens with: its defaults, a size the manager took off the list ("Kolleksiyalar")
 * moved to the nearest one on sale
 */
export function startParams(t: Template): Params {
  const out = defaultParams(t);
  // ADR-045: the model's own decor may be off the collection's list: the first one on sale
  const decors = collectionDecors(t, allMaterials);
  if (decors.length > 0 && !decors.includes(String(out.decor))) out.decor = decors[0]!;
  for (const def of t.parameters) {
    const v = Number(out[def.key]);
    if (def.type !== 'int' || !def.customerValues?.length || def.customerValues.includes(v))
      continue;
    out[def.key] = def.customerValues.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  }
  return out;
}

/**
 * Founder 2026-12-01: a collection model's widths / depths / heights (its size options), and how
 * many size combinations it has
 */
export function sizeOptions(t: Template): { width: number[]; depth: number[]; height: number[] } {
  return {
    width: optionsOf(t, 'width'),
    depth: optionsOf(t, 'depth'),
    height: optionsOf(t, 'height'),
  };
}
export function sizeCount(t: Template): number {
  const s = sizeOptions(t);
  // ADR-042: a desk on a lifting frame has no height to choose
  return s.width.length * s.depth.length * Math.max(1, s.height.length);
}

/** "Garderob MODEST" (a collection model) or "Shkaf" (a parametric product) */
export function modelName(t: Template, lang: Lang): string {
  return t.bazis
    ? (t.bazis.names[lang] ?? t.bazis.names.uz ?? t.templateId)
    : translate(lang, `product.${t.templateId}`);
}
