import { applyCatalogExtension, type CatalogExtension } from '@dafna/engine';
import { useEffect, useState } from 'react';
import { setGoodsPrices, type GoodsPrices } from './goods';

/**
 * D-20: materials and hardware the manager added (GET /api/catalog, no prices) become options of
 * the kiosk at start and stay fresh. Until they arrive (or if the server is unreachable) the built-in catalog
 * is offered. Tests run without it.
 */
export const CATALOG_URL = '/api/catalog';

export async function loadCatalog(
  fetchImpl: typeof fetch = fetch,
): Promise<(CatalogExtension & { goodsPrices?: GoodsPrices }) | null> {
  try {
    const res = await fetchImpl(CATALOG_URL, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const ext = (await res.json()) as Partial<CatalogExtension & { goodsPrices: GoodsPrices }>;
    if (!Array.isArray(ext.materials) || !Array.isArray(ext.hardware)) return null;
    // D-21: decor photos come with it
    const textures = ext.textures && typeof ext.textures === 'object' ? ext.textures : {};
    // founder 2026-12-01: and each collection's decors, hardware and sizes ("Kolleksiyalar")
    const collections =
      ext.collections && typeof ext.collections === 'object' ? ext.collections : {};
    return {
      materials: ext.materials,
      hardware: ext.hardware,
      textures,
      collections,
      // ADR-058: the finished goods and what the customer pays for each
      ...(Array.isArray(ext.goods) ? { goods: ext.goods, goodsPrices: ext.goodsPrices ?? {} } : {}),
      // founder 2026-12-30: what was taken off the lists, and the photos of the built-in fittings
      ...(Array.isArray(ext.offList) ? { offList: ext.offList } : {}),
      ...(ext.hardwarePhotos && typeof ext.hardwarePhotos === 'object'
        ? { hardwarePhotos: ext.hardwarePhotos }
        : {}),
    };
  } catch {
    return null;
  }
}

/** what is applied now and when the server was last asked (one page = one catalogue) */
let applied = '';
let askedAt = 0;
export const CATALOG_FRESH_MS = 5 * 60_000;

/** Asks for the catalogue and applies it if it changed; false = nothing new (or `stop` said no). */
export async function refreshCatalog(
  fetchImpl: typeof fetch = fetch,
  stop: () => boolean = () => false,
): Promise<boolean> {
  askedAt = Date.now();
  const ext = await loadCatalog(fetchImpl);
  if (!ext || stop()) return false;
  const key = JSON.stringify(ext);
  if (key === applied) return false;
  applied = key;
  setGoodsPrices(ext.goodsPrices);
  applyCatalogExtension(ext);
  return true;
}

/** Loads the extension when the page opens; re-renders when it is applied. */
export function useCatalogExtension(): void {
  const [, setRev] = useState(0);
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    let alive = true;
    void refreshCatalog(fetch, () => !alive).then((changed) => {
      if (changed) setRev((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, []);
}

/**
 * While `idle` (the start screen: nobody is choosing anything) the catalogue is asked for again
 * every five minutes: a shop kiosk stays open for days and must show what the office saved. A
 * configuration in progress is never changed.
 */
export function useCatalogRefresh(idle: boolean): void {
  const [, setRev] = useState(0);
  useEffect(() => {
    if (!idle || import.meta.env.MODE === 'test') return;
    let alive = true;
    const due = () => {
      if (Date.now() - askedAt < CATALOG_FRESH_MS) return;
      void refreshCatalog(fetch, () => !alive).then((changed) => {
        if (changed) setRev((n) => n + 1);
      });
    };
    // askedAt 0: the page's first load is just starting (above)
    if (askedAt > 0) due();
    const timer = window.setInterval(due, 30_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [idle]);
}
