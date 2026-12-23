import type { ErpSync, PriceList } from '@dafna/engine';
import { TabConflict } from './conflict';
import { applyErpPrices, erpRefs } from '../src/manager/erpApply';
import { erpPrices, type ErpConfig, type ErpPrice } from './erp1c';
import { parsePriceList, tashkentMinute, type PriceStore } from './prices';

/**
 * Founder 2026-12-01: Dafna's 1C prices refresh by themselves every day (Vercel Cron, vercel.json;
 * GET /api/erp with the CRON_SECRET bearer). The same as the manager's "1C narxlarini olish" +
 * "Saqlash": every item linked to a 1C article takes its current price (boards also their sheet
 * size from the 1C name), and the list is saved with a report (erpSync) the manager page shows.
 * ADR-045: a price that jumped is not taken: it waits in the report for the manager.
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
  const first = await deps.store.loadVersioned();
  if (!first.value) return { status: 'nothing_to_do', reason: 'no_list' };
  const articles = erpRefs(first.value.list);
  if (articles.length === 0) return { status: 'nothing_to_do', reason: 'nothing_linked' };
  const at = tashkentMinute(deps.now());
  let prices: Record<string, ErpPrice> | null;
  try {
    prices = await (deps.prices ?? erpPrices)(deps.erp, articles);
  } catch {
    // never echo 1C's answer; the list keeps its prices, the report says 1C did not answer
    prices = null;
  }
  // ADR-030: 1C may take seconds; a manager who saved meanwhile is never undone. The prices are
  // applied to the list as it is now and saved against that version; a second save in between
  // gets one more try, then the run gives up (the next day's run catches up).
  let saved = first;
  for (let attempt = 0; ; attempt++) {
    try {
      return await applyAndSave(deps, saved.value!, saved.version, prices, at);
    } catch (e) {
      if (!(e instanceof TabConflict) || attempt >= 1) throw e;
      saved = await deps.store.loadVersioned();
      if (!saved.value) return { status: 'nothing_to_do', reason: 'no_list' };
    }
  }
}

async function applyAndSave(
  deps: ErpRefreshDeps,
  saved: { list: PriceList; updatedAt: string },
  version: string,
  prices: Record<string, ErpPrice> | null,
  at: string,
): Promise<ErpRefreshReport> {
  if (!prices) {
    const sync: ErpSync = {
      at,
      updated: 0,
      notFound: [],
      noPrice: [],
      currency: [],
      failed: true,
    };
    await save(deps, { ...saved.list, erpSync: sync }, saved.updatedAt, version);
    return { status: 'erp_unavailable', sync, changed: false };
  }
  const applied = applyErpPrices(saved.list, prices);
  const sync: ErpSync = {
    at,
    updated: applied.updated.length,
    notFound: applied.notFound,
    noPrice: applied.noPrice,
    currency: applied.currency,
    ...(applied.ambiguous.length > 0 ? { ambiguous: applied.ambiguous } : {}),
    ...(applied.held.length > 0 ? { held: applied.held } : {}),
  };
  // the prices only: the report and the version change on every run
  const pricesOf = (l: typeof saved.list) =>
    JSON.stringify({ ...l, erpSync: undefined, priceListVersion: undefined });
  const changed = pricesOf(applied.list) !== pricesOf(saved.list);
  // a changed price list is a new version (its time); unchanged keeps the manager's time
  await save(deps, { ...applied.list, erpSync: sync }, changed ? at : saved.updatedAt, version);
  return { status: 'refreshed', sync, changed };
}

async function save(deps: ErpRefreshDeps, list: unknown, updatedAt: string, version: string) {
  const parsed = parsePriceList(list, `live-${updatedAt}`);
  // a list the manager page saved always parses; never write anything else
  if (!parsed.ok) throw new Error(`erp_refresh_invalid_${parsed.field}`);
  await deps.store.save(parsed.list, updatedAt, version);
}
