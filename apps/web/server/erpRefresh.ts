import type { ErpSync } from '@dafna/engine';
import { applyErpPrices } from '../src/manager/erpApply';
import { erpPrices, type ErpConfig, type ErpPrice } from './erp1c';
import { parsePriceList, tashkentMinute, type PriceStore } from './prices';

/**
 * Founder 2026-12-01: Dafna's 1C prices refresh by themselves every day (Vercel Cron, vercel.json;
 * GET /api/erp with the CRON_SECRET bearer). The same as the manager's "1C narxlarini olish" +
 * "Saqlash": every item linked to a 1C article takes its current price (boards also their sheet
 * size from the 1C name), and the list is saved with a report (erpSync) the manager page shows.
 * 1C is only read. Nothing linked or no list saved yet: nothing to do. 1C not answering: the
 * prices stay, the report says so.
 */
export interface ErpRefreshDeps {
  erp: ErpConfig;
  store: PriceStore;
  now: () => Date;
  /** 1C prices of the given articles (tests replace it) */
  prices?: (cfg: ErpConfig, articles: string[]) => Promise<Record<string, ErpPrice>>;
}

export type ErpRefreshReport =
  | { status: 'nothing_to_do'; reason: 'no_list' | 'nothing_linked' }
  | { status: 'refreshed' | 'erp_unavailable'; sync: ErpSync; changed: boolean };

export async function refreshErpPrices(deps: ErpRefreshDeps): Promise<ErpRefreshReport> {
  const saved = await deps.store.load();
  if (!saved) return { status: 'nothing_to_do', reason: 'no_list' };
  const articles = [...new Set(Object.values(saved.list.erpCodes ?? {}).filter(Boolean))];
  if (articles.length === 0) return { status: 'nothing_to_do', reason: 'nothing_linked' };
  const at = tashkentMinute(deps.now());
  let prices: Record<string, ErpPrice>;
  try {
    prices = await (deps.prices ?? erpPrices)(deps.erp, articles);
  } catch {
    // never echo 1C's answer; the list keeps its prices, the report says 1C did not answer
    const sync: ErpSync = {
      at,
      updated: 0,
      notFound: [],
      noPrice: [],
      currency: [],
      failed: true,
    };
    await save(deps, { ...saved.list, erpSync: sync }, saved.updatedAt);
    return { status: 'erp_unavailable', sync, changed: false };
  }
  const applied = applyErpPrices(saved.list, prices);
  const sync: ErpSync = {
    at,
    updated: applied.updated.length,
    notFound: applied.notFound,
    noPrice: applied.noPrice,
    currency: applied.currency,
  };
  // the prices only: the report and the version change on every run
  const pricesOf = (l: typeof saved.list) =>
    JSON.stringify({ ...l, erpSync: undefined, priceListVersion: undefined });
  const changed = pricesOf(applied.list) !== pricesOf(saved.list);
  // a changed price list is a new version (its time); unchanged keeps the manager's time
  await save(deps, { ...applied.list, erpSync: sync }, changed ? at : saved.updatedAt);
  return { status: 'refreshed', sync, changed };
}

async function save(deps: ErpRefreshDeps, list: unknown, updatedAt: string) {
  const parsed = parsePriceList(list, `live-${updatedAt}`);
  // a list the manager page saved always parses; never write anything else
  if (!parsed.ok) throw new Error(`erp_refresh_invalid_${parsed.field}`);
  await deps.store.save(parsed.list, updatedAt);
}
