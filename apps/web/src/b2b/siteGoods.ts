import { useEffect, useState } from 'react';
import { B2B_URL } from './b2bApi';
import type { B2bLine, SiteGoods } from './request';

/** ADR-048: the goods of dafna.uz on the page. */
export interface SiteGoodsState {
  /** null = not read yet */
  goods: SiteGoods[] | null;
  failed: boolean;
  retry: () => void;
}

/** a picture of the shop, made small by the shop itself */
export const sitePicture = (image: string, width: 256 | 828) =>
  `https://dafna.uz/_next/image?url=${encodeURIComponent(`https://cdn.dafna.uz/products/${image}`)}&w=${width}&q=75`;
export const siteUrl = (url: string) => `https://dafna.uz/uz/product/${url}`;

/** read as the page opens: the first reading of the day may take the shop 15 seconds */
export function useSiteGoods(fetchImpl: typeof fetch = fetch): SiteGoodsState {
  const [goods, setGoods] = useState<SiteGoods[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    void (async () => {
      try {
        const res = await fetchImpl(`${B2B_URL}?list=site`, { signal: ctrl.signal });
        const data = (await res.json()) as { goods?: SiteGoods[] };
        if (!res.ok || !Array.isArray(data.goods)) throw new Error('site goods');
        if (!ctrl.signal.aborted) setGoods(data.goods);
      } catch {
        if (!ctrl.signal.aborted) setFailed(true);
      }
    })();
    return () => ctrl.abort();
  }, [attempt, fetchImpl]);
  return {
    goods,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}

/** the line at the shop's price of today; the same line when nothing changed */
export function atSitePrice(l: B2bLine, goods: SiteGoods[]): B2bLine {
  if (l.kind !== 'goods' || !l.site) return l;
  const { site } = l;
  const now = goods.find((g) => g.url === site.url);
  if (!now || now.price === site.price) return l;
  // a price the staff typed over the shop's stays
  const price = l.price === site.price ? now.price : l.price;
  return { ...l, price, site: { ...site, price: now.price } };
}
