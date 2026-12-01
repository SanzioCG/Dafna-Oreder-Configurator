import { FAMILY_MODELS, currentTemplate, type Template } from '@dafna/engine';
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

/** every collection's models of a product, collection after collection */
export const modelsOf = (product: ProductId): Template[] =>
  FAMILY_MODELS.filter((m) => m.productType === product);

/** "Garderob MODEST" (a collection model) or "Shkaf" (a parametric product) */
export function modelName(t: Template, lang: Lang): string {
  return t.bazis
    ? (t.bazis.names[lang] ?? t.bazis.names.uz ?? t.templateId)
    : translate(lang, `product.${t.templateId}`);
}
