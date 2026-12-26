// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { finds } from '../src/b2b/find';
import { parseCategory, readSiteGoods, siteGoodsSource } from './siteGoods';

const product = (n: number, more: object = {}) => ({
  article: String(n).padStart(5, '0'),
  name_uz: `Kreslo ${n}`,
  name_ru: `Кресло ${n}`,
  price: '1040000.00',
  url: `kreslo-${n}`,
  image: `${n}.webp`,
  dealer_price: '75.00',
  ...more,
});
const page = (products: object[], pageCount = 1) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { initialProducts: products, initialPaginationData: { pageCount } } },
  })}</script></html>`;
const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => product(from + i));

/** office has two pages, the same goods stand in "new", the other sections are empty */
const shop = (asked: string[] = []) =>
  (async (url: string) => {
    asked.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith('/nowystyl')) return new Response('', { status: 404 });
    if (u.pathname.endsWith('/office'))
      return new Response(
        u.searchParams.get('page') === '2' ? page(many(200, 50), 2) : page(many(0, 200), 2),
      );
    return new Response(page(u.pathname.endsWith('/new') ? many(0, 20) : []));
  }) as typeof fetch;

describe('ADR-048 the goods of dafna.uz', () => {
  it('a product keeps only what the list shows, never the dealer price', () => {
    const { goods } = parseCategory(
      page([product(1), product(2, { price: '0.00' }), product(3, { url: 'a/b' }), null as never]),
    )!;
    expect(goods).toEqual([
      {
        article: '00001',
        name: 'Kreslo 1',
        nameRu: 'Кресло 1',
        price: 1_040_000,
        url: 'kreslo-1',
        image: '1.webp',
      },
    ]);
  });

  it('every section and page once, a product once; kept for half an hour', async () => {
    const asked: string[] = [];
    let at = 0;
    const source = siteGoodsSource(shop(asked), () => at);
    const [a, b] = await Promise.all([source(), source()]);
    expect(a).toHaveLength(250);
    expect(b).toBe(a);
    const once = asked.length;
    await source();
    expect(asked).toHaveLength(once);
    at = 31 * 60_000;
    await source();
    expect(asked).toHaveLength(once * 2);
  });

  it('a page without its products is asked again, then nothing is answered at all', async () => {
    let bad = 1;
    const flaky = (async (url: string) =>
      url.includes('/home') && bad-- > 0
        ? new Response('<html></html>')
        : shop()(url)) as typeof fetch;
    expect(await readSiteGoods(flaky)).toHaveLength(250);
    bad = 100;
    await expect(readSiteGoods(flaky)).rejects.toThrow('home');
  });

  it('names are found in both alphabets', () => {
    expect(finds('dub sonoma', 'Дуб Сонома 16 mm')).toBe(true);
    expect(finds('ДУБ', 'Дуб Cонома')).toBe(true);
    expect(finds('сонома', 'Дуб Cонома')).toBe(true); // a Latin C
    expect(finds('kashemir', 'Кашемир серый')).toBe(true);
    expect(finds('орех', 'Дуб Сонома')).toBe(false);
  });
});
