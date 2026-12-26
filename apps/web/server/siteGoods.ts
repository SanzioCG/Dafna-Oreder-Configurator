import { MAX_GOODS_PRICE, type SiteGoods } from '../src/b2b/request';

/**
 * ADR-048: the goods Dafna sells on dafna.uz (chairs, sofas, …), for the B2B staff to put in a
 * request. Read from the shop's public category pages: each carries its products as JSON
 * (`__NEXT_DATA__`). Only what the shop shows everyone is kept; the rest of that JSON is dropped.
 */
export const SITE = 'https://dafna.uz';
/** the shop's top sections; together they hold nearly all of its products */
const SECTIONS = ['office', 'home', 'horeca', 'aiko-tovar', 'special', 'house', 'nowystyl', 'new'];
const PAGE = 200;
const AT_ONCE = 5;
/** fewer than this is a changed or broken shop page, not a small shop */
const FEWEST = 100;

interface Page {
  goods: SiteGoods[];
  pages: number;
}

const text = (x: unknown) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');

function toGoods(raw: unknown): SiteGoods | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const price = Math.round(Number(r.price));
  const url = text(r.url);
  const image = text(r.image);
  const nameRu = text(r.name_ru);
  const name = text(r.name_uz) || nameRu;
  if (!name || !/^[\w.-]+$/.test(url) || !(price > 0 && price <= MAX_GOODS_PRICE)) return null;
  return {
    article: text(r.article).slice(0, 40),
    name: name.slice(0, 200),
    nameRu: nameRu.slice(0, 200),
    price,
    url,
    image: /^[\w.-]+$/.test(image) ? image : '',
  };
}

/** the products of a category page; null = the page is there but the shop did not fill it */
export function parseCategory(html: string): Page | null {
  const data = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!data) return null;
  const props = (
    JSON.parse(data) as {
      props?: {
        pageProps?: { initialProducts?: unknown; initialPaginationData?: { pageCount?: unknown } };
      };
    }
  ).props?.pageProps;
  if (!Array.isArray(props?.initialProducts) || !props.initialPaginationData) return null;
  return {
    goods: props.initialProducts.map(toGoods).filter((g) => g !== null),
    pages: Math.min(20, Number(props.initialPaginationData.pageCount) || 1),
  };
}

async function readPage(section: string, page: number, fetchImpl: typeof fetch): Promise<Page> {
  let why = '';
  // the shop now and then answers a page without its products
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchImpl(
        `${SITE}/uz/catalog/${section}?pageSize=${PAGE}${page > 1 ? `&page=${page}` : ''}`,
        { headers: { accept: 'text/html' }, signal: AbortSignal.timeout(15_000) },
      );
      // a section the shop has removed: the others still count
      if (res.status === 404) return { goods: [], pages: 1 };
      const found = res.ok ? parseCategory(await res.text()) : null;
      if (found) return found;
      why = `status ${res.status}`;
    } catch (e) {
      why = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`site_goods ${section} ${page}: ${why}`);
}

async function inTurn<T, R>(xs: T[], run: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await run(xs[i]!);
      }
    }),
  );
  return out;
}

/** every product of the shop once; throws rather than answer with a part of them */
export async function readSiteGoods(fetchImpl: typeof fetch = fetch): Promise<SiteGoods[]> {
  const first = await inTurn(SECTIONS, (s) => readPage(s, 1, fetchImpl));
  const rest = SECTIONS.flatMap((s, i) =>
    Array.from({ length: first[i]!.pages - 1 }, (_, k) => [s, k + 2] as const),
  );
  const more = await inTurn(rest, ([s, page]) => readPage(s, page, fetchImpl));
  const all = new Map<string, SiteGoods>();
  for (const { goods } of [...first, ...more]) for (const g of goods) all.set(g.url, g);
  if (all.size < FEWEST) throw new Error(`site_goods: only ${all.size} products`);
  return [...all.values()];
}

const KEEP_MS = 30 * 60_000;

/** the shop's goods, read at most every half an hour and once for those who ask together */
export function siteGoodsSource(
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): () => Promise<SiteGoods[]> {
  let kept: { at: number; goods: SiteGoods[] } | null = null;
  let running: Promise<SiteGoods[]> | null = null;
  return async () => {
    if (kept && now() - kept.at < KEEP_MS) return kept.goods;
    running ??= readSiteGoods(fetchImpl)
      .then((goods) => {
        kept = { at: now(), goods };
        return goods;
      })
      .finally(() => {
        running = null;
      });
    return running;
  };
}
