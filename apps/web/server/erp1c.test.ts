import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ERP_URL,
  ROOT_FOLDER,
  defaultGroup,
  erpFromEnv,
  erpKindCounts,
  erpMatch,
  erpPrices,
  handleErp,
  isService,
  resetKindTree,
  type ErpConfig,
} from './erp1c';
import { RateLimiter } from './rateLimit';
import { headerAuth, usersAuth } from './testAuth';

/** D-30: Dafna's 1C (OData, read-only) for the manager page, with a fake 1C */
const KEY = '115514ae-80f4-4095-9117-42bae0a43d76';
const UZS = '9d722115-8095-11ea-a9af-505dac4282cc';

function fake1C(fail = false) {
  const urls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = decodeURIComponent(String(input));
    urls.push(url);
    expect((init?.headers as Record<string, string>)['X-API-TOKEN']).toBe('t0ken');
    if (fail) return new Response('{"detail":"internal 192.168.1.1"}', { status: 500 });
    const value = url.includes('Catalog_Номенклатура')
      ? [
          {
            Ref_Key: KEY,
            Description: 'Петля Master 18ММ',
            Артикул: '10100432Y',
            ЕдиницаИзмерения: { Description: 'шт' },
          },
          { Ref_Key: 'x', Description: 'Папка', Артикул: '', IsFolder: true },
        ]
      : url.includes('ЦеныНоменклатуры')
        ? [{ Номенклатура_Key: KEY, Цена: 11598.9, Валюта_Key: UZS }]
        : url.includes('СвободныеОстатки')
          ? [
              { Номенклатура_Key: KEY, ВНаличииBalance: 9000 },
              { Номенклатура_Key: KEY, ВНаличииBalance: 461 },
            ]
          : url.includes('Catalog_Валюты')
            ? [{ Ref_Key: UZS, Description: 'UZS' }]
            : [];
    return new Response(JSON.stringify({ value }), { status: 200 });
  }) as typeof fetch;
  return { urls, fetchImpl };
}

const cfg = (f: typeof fetch): ErpConfig => ({
  url: DEFAULT_ERP_URL,
  token: 't0ken',
  priceType: '1b9d6aa5-fe2c-11ea-a9b9-505dac4282cc',
  fetchImpl: f,
});
const req = (body: unknown, pin = '1234') =>
  new Request('http://localhost/api/erp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-staff': pin },
    body: JSON.stringify(body),
  });
const deps = (erp: ErpConfig | null) => ({
  erp,
  auth: headerAuth('1234'),
  limiter: new RateLimiter(100, 60_000),
});

describe('D-30 /api/erp (1C for the manager page)', () => {
  it('the token comes from the environment only; no token -> erp_not_configured', async () => {
    expect(erpFromEnv({})).toBeNull();
    expect(erpFromEnv({ EMAN_1C_TOKEN: ' abc ' })?.token).toBe('abc');
    const r = await handleErp(req({ action: 'search', q: 'master' }), deps(null));
    expect(r.status).toBe(503);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe('erp_not_configured');
  });

  it('a signed-in staff member is required (D-38)', async () => {
    const { fetchImpl, urls } = fake1C();
    const r = await handleErp(req({ action: 'search', q: 'master' }, '9999'), deps(cfg(fetchImpl)));
    expect(r.status).toBe(401);
    expect(urls).toEqual([]);
  });

  it('D-54: not for an operator (1C is read by the office)', async () => {
    const { fetchImpl, urls } = fake1C();
    const r = await handleErp(req({ action: 'search', q: 'master' }, 'op'), {
      ...deps(cfg(fetchImpl)),
      auth: usersAuth({ op: { login: 'aziz', name: 'Aziz', role: 'operator' } }),
    });
    expect(r.status).toBe(403);
    expect(urls).toEqual([]);
  });

  it('search: by name words or the exact article, folders and deleted items left out', async () => {
    const { fetchImpl, urls } = fake1C();
    const r = await handleErp(req({ action: 'search', q: 'MASTER 18MM' }), deps(cfg(fetchImpl)));
    const body = (await r.json()) as { items: unknown[] };
    expect(body.items).toEqual([
      { key: KEY, name: 'Петля Master 18ММ', article: '10100432Y', unit: 'шт' },
    ]);
    // founder 2026-12-25: not the first letter, its digits only (erpText.ts)
    expect(urls[0]).toContain(
      "(substringof('ASTER', Description) or substringof('aster', Description)) and substringof('18', Description)",
    );
    // quotes are doubled inside the OData literal
    await handleErp(req({ action: 'search', q: "O'zbek" }), deps(cfg(fetchImpl)));
    expect(urls[1]).toContain("substringof('''zbek', Description)");
  });

  it('ADR-031 update: an assistant gets the 1C price too', async () => {
    const { fetchImpl } = fake1C();
    const r = await handleErp(req({ action: 'prices', articles: ['10100432Y'] }, 'as'), {
      ...deps(cfg(fetchImpl)),
      auth: usersAuth({ as: { login: 'nodira', name: 'Nodira', role: 'assistant' } }),
    });
    expect(await r.json()).toEqual({
      prices: {
        '10100432Y': {
          name: 'Петля Master 18ММ',
          unit: 'шт',
          price: 11598.9,
          currency: 'UZS',
          stock: 9461,
        },
      },
    });
  });

  it('prices: price, currency name and stock summed over the warehouses', async () => {
    const { fetchImpl } = fake1C();
    const r = await handleErp(
      req({ action: 'prices', articles: ['10100432Y'] }),
      deps(cfg(fetchImpl)),
    );
    expect(await r.json()).toEqual({
      prices: {
        '10100432Y': {
          name: 'Петля Master 18ММ',
          unit: 'шт',
          price: 11598.9,
          currency: 'UZS',
          stock: 9461,
        },
      },
    });
  });

  it("a 1C error is reported as erp_unavailable, never with 1C's own text", async () => {
    const { fetchImpl } = fake1C(true);
    const r = await handleErp(req({ action: 'search', q: 'master' }), deps(cfg(fetchImpl)));
    expect(r.status).toBe(502);
    const text = await r.text();
    expect(text).toContain('erp_unavailable');
    expect(text).not.toContain('192.168');
  });
});

describe('D-31 1C catalogue browse and links on save', () => {
  it('kinds: groups first, names sorted, service kinds (_ / !) left out', async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          value: [
            { Ref_Key: KEY, Description: 'Кромка', IsFolder: true },
            { Ref_Key: UZS, Description: 'ЛДСП', IsFolder: true },
            { Ref_Key: 'a', Description: '!Деловые отходы', IsFolder: false },
            { Ref_Key: 'b', Description: 'Блоки', IsFolder: false },
          ],
        }),
      )) as typeof fetch;
    const r = await handleErp(req({ action: 'kinds' }), deps(cfg(fetchImpl)));
    const body = (await r.json()) as { kinds: { name: string; folder: boolean }[] };
    expect(body.kinds.map((k) => k.name)).toEqual(['Кромка', 'ЛДСП', 'Блоки']);
    // D-32: the top kinds carry their default group (the Materials tab filters on it)
    expect((body.kinds as { group?: string }[]).map((k) => k.group)).toEqual([
      'material',
      'material',
      'other',
    ]);
  });

  it('items of a kind: the count is asked apart ($expand and $inlinecount do not mix in 1C)', async () => {
    const { fetchImpl, urls } = fake1C();
    const r = await handleErp(req({ action: 'items', kind: KEY, skip: 50 }), deps(cfg(fetchImpl)));
    const body = (await r.json()) as { items: { article: string; price: number }[] };
    expect(body.items[0]).toMatchObject({ article: '10100432Y', price: 11598.9, stock: 9461 });
    const page = urls.find((u) => u.includes('$skip=50'))!;
    expect(page).toContain('$expand');
    expect(page).not.toContain('$inlinecount');
  });
});

describe('D-32 materials / hardware groups of the 1C kinds', () => {
  it('default group by the top kind name', () => {
    expect(['ЛДСП', 'ЛМДФ', 'Кромка', 'Столешницы Slim Line'].map(defaultGroup)).toEqual([
      'material',
      'material',
      'material',
      'material',
    ]);
    expect(['INFINITY', 'Yechim', 'NUOMI', 'Опора'].map(defaultGroup)).toEqual([
      'hardware',
      'hardware',
      'hardware',
      'hardware',
    ]);
    expect(['Клей', 'Светильники', 'Услуги'].map(defaultGroup)).toEqual([
      'other',
      'other',
      'other',
    ]);
  });

  it('a search within hardware (hinges only) keeps those items; the manager can regroup a kind', async () => {
    resetKindTree();
    const LDSP = '11111111-1111-1111-1111-111111111111';
    const YECHIM = '22222222-2222-2222-2222-222222222222';
    const SAMET = '33333333-3333-3333-3333-333333333333';
    const PETLI = '44444444-4444-4444-4444-444444444444';
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      const value = url.includes('Catalog_ВидыНоменклатуры')
        ? [
            { Ref_Key: LDSP, Description: 'ЛДСП', Parent_Key: ROOT_FOLDER },
            { Ref_Key: YECHIM, Description: 'Yechim', Parent_Key: ROOT_FOLDER },
            { Ref_Key: SAMET, Description: 'Samet', Parent_Key: YECHIM },
            { Ref_Key: PETLI, Description: 'Петли', Parent_Key: SAMET },
          ]
        : [
            {
              Ref_Key: 'a',
              Description: 'ЛДСП Master белый',
              Артикул: 'L1',
              ВидНоменклатуры_Key: LDSP,
            },
            {
              Ref_Key: 'b',
              Description: 'Петля Master 18ММ',
              Артикул: 'H1',
              ВидНоменклатуры_Key: PETLI,
            },
            {
              Ref_Key: 'c',
              Description: 'Master подъёмник',
              Артикул: 'X1',
              ВидНоменклатуры_Key: SAMET,
            },
          ];
      return new Response(JSON.stringify({ value }));
    }) as typeof fetch;
    const search = async (body: Record<string, unknown>) =>
      (
        (await (
          await handleErp(req({ action: 'search', q: 'Master', ...body }), deps(cfg(fetchImpl)))
        ).json()) as { items: { article: string; kind?: string }[] }
      ).items;
    expect((await search({ group: 'hardware' })).map((i) => i.article)).toEqual(['H1', 'X1']);
    expect((await search({ group: 'hardware', sub: 'hinge' })).map((i) => i.article)).toEqual([
      'H1',
    ]);
    expect((await search({ group: 'material' })).map((i) => i.article)).toEqual(['L1']);
    expect((await search({ group: 'hardware', sub: 'hinge' }))[0]!.kind).toBe(
      'Yechim › Samet › Петли',
    );
    // the manager moved Yechim to "other": no hardware left
    expect(await search({ group: 'hardware', groups: { [YECHIM]: 'other' } })).toEqual([]);
    // no group: the plain search
    expect((await search({})).map((i) => i.article)).toEqual(['L1', 'H1', 'X1']);
  });

  it('D-50: items per kind, the sub-kinds counted in their folders; read once, then cached', async () => {
    resetKindTree();
    const TOP = '55555555-5555-5555-5555-555555555555';
    const EGGER = '66666666-6666-6666-6666-666666666666';
    const KRONO = '77777777-7777-7777-7777-777777777777';
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      urls.push(url);
      const value = url.includes('Catalog_ВидыНоменклатуры')
        ? [
            { Ref_Key: TOP, Description: 'ЛДСП', Parent_Key: ROOT_FOLDER },
            { Ref_Key: EGGER, Description: 'Эггер 16 мм', Parent_Key: TOP },
            { Ref_Key: KRONO, Description: 'Кроноспан', Parent_Key: TOP },
          ]
        : [
            { ВидНоменклатуры_Key: EGGER },
            { ВидНоменклатуры_Key: EGGER },
            { ВидНоменклатуры_Key: KRONO },
            { ВидНоменклатуры_Key: TOP },
            { ВидНоменклатуры_Key: ROOT_FOLDER },
          ];
      return new Response(JSON.stringify({ value }));
    }) as typeof fetch;
    const c = cfg(fetchImpl);
    expect(await erpKindCounts(c, 1000)).toEqual({ [TOP]: 4, [EGGER]: 2, [KRONO]: 1 });
    // only the kind of each item is read (no names, no prices), folders and deleted left out
    const items = urls.find((u) => u.includes('Catalog_Номенклатура'))!;
    expect(items).toContain('$select=ВидНоменклатуры_Key');
    expect(items).toContain('IsFolder eq false and DeletionMark eq false');
    const n = urls.length;
    await erpKindCounts(c, 2000);
    expect(urls.length).toBe(n);
    // through the API, for signed-in staff
    const r = await handleErp(req({ action: 'counts' }), deps(c));
    expect(((await r.json()) as { counts: Record<string, number> }).counts[TOP]).toBe(4);
  });
});

describe('ADR-045: 1C repeats an article over different boards', () => {
  const A = '115514ae-80f4-4095-9117-42bae0a43d76';
  const B = '225514ae-80f4-4095-9117-42bae0a43d76';
  const rows = [
    { Ref_Key: A, Description: 'ЛМДФ Ультрадекор 5,175 Кашемир 16мм', Артикул: '5981 BS' },
    { Ref_Key: B, Description: 'ЛДСП Ультрадекор 4,575 Кашемир 16мм', Артикул: '5981 BS' },
  ];
  const shop = (async (input: RequestInfo | URL) => {
    const url = decodeURIComponent(String(input));
    const value = url.includes('Catalog_Номенклатура')
      ? rows.filter((r) => url.includes('Артикул eq') || url.includes(r.Ref_Key))
      : url.includes('ЦеныНоменклатуры')
        ? [
            { Номенклатура_Key: A, Цена: 530700, Валюта_Key: UZS },
            { Номенклатура_Key: B, Цена: 329400, Валюта_Key: UZS },
          ]
        : url.includes('Catalog_Валюты')
          ? [{ Ref_Key: UZS, Description: 'UZS' }]
          : [];
    return new Response(JSON.stringify({ value }), { status: 200 });
  }) as typeof fetch;

  it('asked by the item: its own price; asked by the article: no price, never the first found', async () => {
    const r = await erpPrices(cfg(shop), [B, '5981 BS']);
    expect(r[B]).toMatchObject({ name: rows[1]!.Description, price: 329400 });
    expect(r['5981 BS']).toMatchObject({ price: null, ambiguous: true });
  });
});

describe('founder 2026-12-25: a 1C name with a Latin letter, other capitals or ё is found', () => {
  const row = (Description: string, Артикул: string) => ({
    Ref_Key: Description,
    Description,
    Артикул,
  });
  // as on eman.uz: "Cонома" starts with a Latin C, an article "0101 РЕ" is in Cyrillic
  const goods = [
    row('ЛДСП Ультрадекор 4,575 Дуб Cонома 16мм', '3025 PR'),
    row('ЛДСП Ультрадекор 5,796 Дуб Сонома светлый 16мм', '3025 PR'),
    row('ЛДСП Ультрадекор 5,0325 Дуб сонома 16мм', '3660PR'),
    row('ЛДСП Ультрадекор 5,796 Дымчатый Зеленый 16мм', 'C521 SU'),
    row('ЛДСП Ультрадекор 5,0325 Белый шагрень 16мм', '0101 РЕ'),
    row('ЛДСП Ультрадекор 4,575 Белый фасадный PE (матовый) 16мм', '0101 PE'),
    row('ЛДСП Ультрадекор 4,575 Антрацит 16мм', '0164 PE'),
  ];
  /** 1C's own comparison: exact letters, capitals too */
  const holds = (filter: string, r: (typeof goods)[number]): boolean => {
    let f = filter
      .replace(/substringof\('((?:[^']|'')*)', Description\)/g, (_, s: string) =>
        String(r.Description.includes(s.replace(/''/g, "'"))),
      )
      .replace(/Артикул eq '((?:[^']|'')*)'/g, (_, s: string) => String(r.Артикул === s));
    for (let was = ''; was !== f;) {
      was = f;
      f = f
        .replace(/\((true|false)\)/g, '$1')
        .replace(/\b(true|false) and (true|false)\b/, (_, a, b) =>
          String(a === 'true' && b === 'true'),
        )
        .replace(/\((true|false)((?: or (?:true|false))+)\)/g, (all) =>
          String(all.includes('true')),
        );
    }
    return f.includes('true');
  };
  const oneC = (async (input: RequestInfo | URL) => {
    const filter = new URL(String(input)).searchParams.get('$filter')!;
    return new Response(JSON.stringify({ value: goods.filter((r) => holds(filter, r)) }));
  }) as typeof fetch;
  const search = async (q: string) =>
    (
      (await (await handleErp(req({ action: 'search', q }), deps(cfg(oneC)))).json()) as {
        items: { name: string }[];
      }
    ).items.map((i) => goods.findIndex((g) => g.Description === i.name));

  it('by the name, whatever way it was typed', async () => {
    expect(await search('Дуб Сонома')).toEqual([0, 1, 2]);
    expect(await search('дуб сонома')).toEqual([0, 1, 2]);
    expect(await search('4,575 Дуб Сонома')).toEqual([0]);
    expect(await search('Дымчатый зелёный')).toEqual([3]);
    expect(await search('4,575 Белый фасадный PE')).toEqual([5]);
    expect(await search('4,575 Антрацит 16mm')).toEqual([6]);
    // the wider question to 1C brings nothing that was not asked for
    expect(await search('Уб')).toEqual([0, 1, 2]);
    expect(await search('Орех')).toEqual([]);
  });

  it('by the article, in either alphabet', async () => {
    expect(await search('3025 PR')).toEqual([0, 1]);
    expect(await search('0101 PE')).toEqual([4, 5]);
    expect(await search('0101 ре')).toEqual([4, 5]);
  });
});

describe('ADR-054 the 1C item a part surely is', () => {
  const NAME =
    'Петля Master со встроенным доводчиком 0MM 48 мм/MASTER SOFT CLOSE HINGE 0MM 48AX NI';
  const row = (Ref_Key: string, Description: string, Артикул = '', more = {}) => ({
    Ref_Key,
    Description,
    Артикул,
    ...more,
  });
  const match = (rows: object[], wants: Parameters<typeof erpMatch>[1]) => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(decodeURIComponent(url));
      return Response.json({ value: rows });
    }) as unknown as typeof fetch;
    return erpMatch(cfg(fetchImpl), wants).then((found) => ({
      asked,
      found: Object.fromEntries(Object.entries(found).map(([id, i]) => [id, i.key])),
    }));
  };

  it('by article and the words of the name; never a film, never one of several', async () => {
    const wants = [
      { id: 'kashemir', article: '5981 BS', words: ['Ультрадекор', '4,575', 'Кашемир'] },
      { id: 'handle', article: 'FR014' },
      { id: 'foot', article: 'FN004' },
    ];
    const { found, asked } = await match(
      [
        row('a', 'ЛДСП Ультрадекор 4,575 Kашемир 16мм', '5981 BS'),
        row('b', 'ЛДСП Кроностар 5,0325 Кашемир 16мм', '5981 BS'),
        row('c', 'Кромка Ультрадекор 4,575 Кашемир', '5981 BS'),
        row('d', 'Ультрадекор 4,575 Кашемир', '5981 BS', { DeletionMark: true }),
        row('e', 'Ручка рим 160 мм', 'fr014'),
        row('f', 'Бинго 2 см белый', 'FN004'),
        row('g', 'Бинго 2 см чёрный', 'FN004'),
      ],
      wants,
    );
    expect(found).toEqual({ kashemir: 'a', handle: 'e' });
    expect(asked[0]).toContain("Артикул eq '5981 BS'");
  });

  it('by the whole name, also where the stock report cut it short', async () => {
    const want = [{ id: 'hinge', name: NAME.split('/')[0]! }];
    expect((await match([row('a', NAME), row('b', 'Петля Master 0MM')], want)).found).toEqual({
      hinge: 'a',
    });
    expect((await match([row('a', NAME), row('b', `${NAME} `)], want)).found).toEqual({});
  });

  it('a request that is no list of parts is refused', async () => {
    const { fetchImpl, urls } = fake1C();
    for (const wants of [undefined, [{}], [{ id: 'x', words: 'a' }], Array(61).fill({ id: 'x' })])
      expect((await handleErp(req({ action: 'match', wants }), deps(cfg(fetchImpl)))).status).toBe(
        400,
      );
    expect(urls).toEqual([]);
  });
});

describe('founder 2026-12-30: the search of the pages themselves', () => {
  it('prices: true gives the price and the stock in the same answer', async () => {
    const { fetchImpl } = fake1C();
    const r = await handleErp(
      req({ action: 'search', q: 'MASTER', prices: true }),
      deps(cfg(fetchImpl)),
    );
    expect(((await r.json()) as { items: unknown[] }).items).toEqual([
      expect.objectContaining({ key: KEY, price: 11598.9, currency: 'UZS', stock: 9461 }),
    ]);
  });

  it('a service is told by its folder or by how its name begins', () => {
    expect(isService('Распил ЛДСП', '')).toBe(true);
    expect(isService('Кромление 2 мм', '')).toBe(true);
    expect(isService('Любое', 'Услуги производства')).toBe(true);
    expect(isService('Сверло для присадки', 'Инструмент')).toBe(false);
    expect(isService('Кромка ПВХ белая', 'Кромка')).toBe(false);
  });
});
