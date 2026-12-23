import {
  currentTemplate,
  generate,
  priceOrder,
  resolveParams,
  type GenerateResult,
  type Params,
  type PriceList,
  type Template,
} from '@dafna/engine';
import { summarizeResult } from '../src/lead/summary';
import { isCustomerBlocking } from '../src/state/blocking';
import type { LeadRecord } from './types';

/**
 * What a new application (POST /api/submit) and an application the office changes on the phone
 * (POST /api/orders, ADR-026 update) share: the engine's check of a configuration, the sheet's
 * summary of it, and the price of the whole order.
 */

/** "Kulrang tosh (EGGER U727 ST9)"; Dafna boards without a supplier code stay as they are */
export const withCode = (name: string, code: string | null) => (code ? `${name} (${code})` : name);

export interface CheckedConfiguration {
  params: Params;
  result: GenerateResult;
  /**
   * empty (and result.dimensions set) = it can be ordered: no customer-blocking issue, standard
   * sizes only
   */
  codes: string[];
}

/**
 * The engine is the authority: never trust the page's own validation. A configuration a customer
 * could not choose is refused for the office too (the sizes the site sells, D-7: the standard
 * ones; the technologist has not confirmed the rest of the ranges). `kept`: an application the
 * office changes keeps a size it was sold in, even one the site no longer sells (founder
 * 2026-12-04: the MODEST sizes changed).
 */
export function checkConfiguration(
  template: Template,
  raw: unknown,
  kept: Record<string, unknown> = {},
): CheckedConfiguration {
  const resolved = resolveParams(template, raw);
  const result = generate(template, raw);
  const blocking = [...resolved.issues, ...result.issues].filter(
    (i) => isCustomerBlocking(i) || i.code === 'UNKNOWN_PARAM',
  );
  const nonStandard = template.parameters.filter((d) => {
    const v = Number(resolved.params[d.key]);
    return d.customerValues && !d.customerValues.includes(v) && Number(kept[d.key]) !== v;
  });
  const codes = [
    ...blocking.map((i) => i.code),
    ...(nonStandard.length > 0 ? ['NON_STANDARD_SIZE'] : []),
  ];
  return { params: resolved.params as Params, result, codes };
}

/** the sheet's readable columns of a configuration (Uzbek, as the office reads them) */
export function summaryColumns(
  template: Template,
  params: Params,
  result: GenerateResult,
): Pick<LeadRecord, 'sizeMm' | 'corpus' | 'door' | 'sections' | 'doors' | 'product'> {
  const summary = summarizeResult(params, result, 'uz', template);
  return {
    sizeMm: summary.sizeMm,
    // manager / production need the supplier code next to the decor name
    corpus: withCode(summary.corpus, summary.corpusCode),
    door: summary.door ? withCode(summary.door, summary.doorCode) : '—',
    sections: summary.sections,
    doors: summary.doors,
    product: summary.productName,
  };
}

export interface PricedItem {
  template: Template;
  params: Params;
  quantity: number;
}

/**
 * founder 2026-12-03: the order's price as the review step shows it (/api/quote of the whole
 * order: every piece nested together): per product, its pieces together. A missing or unreadable
 * price list never stops anything: no price (null).
 */
export async function priceOfOrder(
  items: PricedItem[],
  prices: { get(): Promise<{ list: PriceList }> } | undefined,
  log: (event: string, detail?: Record<string, unknown>) => void,
): Promise<{ lines: (number | null)[]; priceList: string } | null> {
  if (!prices || items.length === 0) return null;
  try {
    const { list } = await prices.get();
    const order = priceOrder(items, list);
    return {
      // ADR-045: a product without a sure price is saved without one, never with a wrong number
      lines: order.items.map((p, i) =>
        p.problems.length > 0 ? null : p.total * items[i]!.quantity,
      ),
      priceList: order.priceListVersion,
    };
  } catch (e) {
    log('price_failed', { message: (e as Error).message });
    return null;
  }
}

/**
 * ADR-026 update: the choices the office may change on a stored application, in the site's order
 * (the collection model's "Joy" rows and "Rang"). Only a collection model (ADR-025) whose
 * template is still current: the parametric Lester models left the site.
 */
export const EDITABLE_PARAMS = [
  'width',
  'depth',
  'height',
  'shelves',
  'drawers',
  'decor',
  'frameColor',
] as const;

/** the choices of one model; ADR-042: a lifting desk's height is no choice of the order */
export const editableParams = (template: Template) =>
  EDITABLE_PARAMS.filter(
    (k) =>
      template.parameters.some((p) => p.key === k) &&
      !(k === 'height' && template.bazis?.param?.lift),
  );

/** the template an application is changed with (null = it cannot be changed here) */
export function editableTemplate(lead: Pick<LeadRecord, 'templateId'>): Template | null {
  const template = currentTemplate(lead.templateId || 'wardrobe');
  return template?.bazis ? template : null;
}

/** the stored params of an application (null = unreadable) */
export function storedParams(lead: Pick<LeadRecord, 'paramsJson'>): Record<string, unknown> | null {
  try {
    const v = JSON.parse(lead.paramsJson) as unknown;
    return v !== null && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
