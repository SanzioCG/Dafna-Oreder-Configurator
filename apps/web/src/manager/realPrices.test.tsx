import {
  computeBom,
  defaultParams,
  generate,
  priceListDemo,
  type Params,
  type PriceList,
} from '@dafna/engine';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ErpContext, type ErpApi, type ErpItem, type ErpPrice } from './erp';
import { applyErpPrices, linkErp, takePicked } from './erpApply';
import { MoneyContext } from './money';
import { HardwareSection } from './HardwareSection';
import { MaterialsSection } from './MaterialsSection';
import { b2bBoards } from '../b2b/boards';
import { offeredModels } from './sameBoard';
import { linkFound, pricedParts, sourceOfPart, wantOf } from './realPrices';

afterEach(cleanup);
const list = (more: Partial<PriceList> = {}): PriceList => ({
  ...priceListDemo,
  demo: false,
  services: [
    { id: 's_labor', name: 'Ish haqi', basis: 'm2', products: [], price: 35_000 },
    { id: 's_edge', name: 'Kromkalash', basis: 'edge_m', products: [], price: 0 },
  ],
  ...more,
});
const price = (more: Partial<ErpPrice> = {}): ErpPrice => ({
  name: 'x',
  unit: 'шт',
  price: 20_000,
  currency: 'UZS',
  stock: 1,
  ...more,
});
const BOARD = 'ЛДСП Ультрадекор 4,575 Кашемир 16мм';

describe('ADR-054 every price in one place', () => {
  it("lists what the site's models and B2B's furniture are made of", () => {
    const ids = pricedParts().map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of [
      'ldsp_kashemir_5981_16',
      'ldsp_oak_sonoma_light_22',
      'hdf_white_3',
      'edge_band',
      'handle_rim_160',
      'castor_standard',
      'rail_oval_25',
      'b2b_tube_30',
      'b2b_lock',
      'b2b_grommet',
    ])
      expect(ids).toContain(id);
    // in no price: connectors and screws
    expect(ids.filter((id) => /^(screw|conn|dowel)/.test(id))).toEqual([]);
  });

  it('every board B2B offers can be given a real price here; none that cannot be bought', () => {
    const ids = pricedParts().map((p) => p.id);
    for (const m of b2bBoards()) expect(ids).toContain(m.id);
    expect(ids).not.toContain('egger_h3710_st12_16');
    expect(wantOf({ id: 'egger_u702_st9_16', kind: 'board' })?.article).toBe('U702 ST9');
  });

  it('nothing a model takes at another size, depth or fill is left out', () => {
    const listed = new Set(pricedParts().map((p) => p.id));
    const missing = new Set<string>();
    const seen = new Set<string>();
    for (const t of offeredModels()) {
      let all: Params[] = [defaultParams(t)];
      for (const p of t.parameters) {
        if (p.key === 'decor') continue;
        // the depth decides the hanger: every 4 cm of it; the rest at its ends
        const [min, max] = [p.min ?? 0, p.max ?? 0];
        const values =
          p.type !== 'int'
            ? (p.options ?? [])
            : p.key === 'depth'
              ? [0, 1, 2, 3, 4, 5].map((i) => Math.min(max, min + 40 * i)).concat(max)
              : [min, max];
        if (values.length > 0) all = all.flatMap((a) => values.map((v) => ({ ...a, [p.key]: v })));
      }
      for (const params of all)
        for (const l of computeBom(t, params, generate(t, params))) {
          if (l.kind === 'edge') continue;
          seen.add(l.ref);
          if (!listed.has(l.ref)) missing.add(l.ref);
        }
    }
    expect([...missing]).toEqual([]);
    expect(seen).toContain('hanger_pullout_450');
  });

  it('what 1C is asked: the agreed board, the article in the name, the name in the stock report', () => {
    const want = (id: string) => wantOf(pricedParts().find((p) => p.id === id)!);
    expect(want('ldsp_kashemir_5981_16')?.article).toBe('5981 BS');
    expect(want('handle_rim_160')).toEqual({ id: 'handle_rim_160', article: 'FR014' });
    expect(want('hinge_samet_master_0')?.name).toMatch(/^Петля Master .* 48 мм$/);
    // nothing sure is known of these: a person chooses
    for (const id of ['ldsp_oak_sonoma_light_22', 'edge_band', 'b2b_lock', 'hinge_samet_master_8'])
      expect(want(id)).toBeNull();
  });

  it("B2B's own part is hardware, and a bar's price is not a metre's", () => {
    const linked = (id: string) => linkErp(list(), id, 'A1', 'k1');
    expect(takePicked(linked('b2b_lock'), 'b2b_lock', price()).list.hardware.b2b_lock).toBe(20_000);
    const bar = takePicked(linked('b2b_tube_30'), 'b2b_tube_30', price());
    expect([bar.outcome, bar.list.hardware.b2b_tube_30]).toEqual(['unit', undefined]);
    expect(applyErpPrices(linked('b2b_tube_30'), { k1: price() }).noPrice).toEqual(['b2b_tube_30']);
    const metre = takePicked(linked('b2b_tube_30'), 'b2b_tube_30', price({ unit: 'м' }));
    expect(metre.list.hardware.b2b_tube_30).toBe(20_000);
  });

  it('a part 1C gives no price for is not linked', () => {
    const item = { key: 'k1', name: 'Бинго', article: 'FN004', unit: 'шт' };
    const r = linkFound(list(), [['foot_bingo_20', { item, price: price({ price: null }) }]]);
    expect(r.refused).toEqual({ foot_bingo_20: 'noPrice' });
    expect(r.list.erpCodes?.foot_bingo_20).toBeUndefined();
  });

  function Page({
    api,
    start,
    sees = true,
    of = 'materials',
  }: {
    api: ErpApi;
    start: PriceList;
    sees?: boolean;
    of?: 'materials' | 'hardware';
  }) {
    const [l, setL] = useState(start);
    const Section = of === 'materials' ? MaterialsSection : HardwareSection;
    return (
      <ErpContext.Provider value={api}>
        <MoneyContext.Provider value={sees}>
          <Section
            list={l}
            edit={setL}
            draft={{ materials: [], hardware: [] }}
            setDraft={() => {}}
            uploadTexture={async () => ({ ok: false, code: 'network' })}
          />
          <output data-testid="list">{JSON.stringify(l)}</output>
        </MoneyContext.Provider>
      </ErpContext.Provider>
    );
  }
  const now = () => JSON.parse(screen.getByTestId('list').textContent!) as PriceList;
  const trial = () => Number(screen.getByTestId('mgr-trial-count').textContent);
  const item = (key: string, name: string, article: string): ErpItem => ({
    key,
    name,
    article,
    unit: 'шт',
  });
  const api = (asked: string[][] = []) =>
    ({
      match: async (wants) => {
        asked.push(wants.map((w) => w.id));
        const known: Record<string, ErpItem> = {
          ldsp_kashemir_5981_16: item('k1', BOARD, '5981 BS'),
          handle_rim_160: item('k2', 'Ручка рим 160 мм', 'FR014'),
        };
        return {
          ok: true,
          value: Object.fromEntries(
            wants.flatMap((w) => (known[w.id] ? [[w.id, known[w.id]!]] : [])),
          ),
        };
      },
      // one article, two boards: the person tells them apart by name and price
      search: async () => ({
        ok: true,
        value: [item('k1', BOARD, '5981 BS'), item('k3', 'ЛДСП 5,796 Кашемир 16мм', '5981 BS')],
      }),
      prices: async () => ({
        ok: true,
        value: {
          k1: price({ name: BOARD, price: 435_000 }),
          k2: price({ price: 21_500 }),
          k3: price({ price: 610_000 }),
        },
      }),
    }) as Partial<ErpApi> as ErpApi;

  it("every board and fitting of a price stands on its own page, B2B's too", () => {
    const { unmount } = render(<Page api={api()} start={list()} />);
    for (const p of pricedParts().filter((x) => x.kind === 'board'))
      expect(screen.getByTestId(`mgr-source-${p.id}`)).toBeTruthy();
    expect(screen.getByTestId('mgr-source-edge_band')).toBeTruthy();
    unmount();
    render(<Page api={api()} start={list()} of="hardware" />);
    for (const p of pricedParts().filter((x) => x.kind === 'hardware'))
      expect(screen.getByTestId(`mgr-hw-${p.id}`)).toBeTruthy();
  });

  it('finds the sure ones at once; they count as real after one tap', async () => {
    const asked: string[][] = [];
    render(<Page api={api(asked)} start={list()} />);
    const before = trial();
    fireEvent.click(screen.getByTestId('mgr-match-search'));
    fireEvent.click(await screen.findByTestId('mgr-match-all'));
    expect(asked[0]).not.toContain('handle_rim_160');
    expect(trial()).toBe(before - 1);
    const l = now();
    expect(l.boardSheets?.ldsp_kashemir_5981_16).toEqual({
      price: 435_000,
      lengthMm: 2500,
      widthMm: 1830,
    });
    expect(screen.getByTestId('mgr-material-row-ldsp_kashemir_5981_16').textContent).toContain(
      '1C dan olindi',
    );
  });

  it('a fitting is linked on "Furnitura", its row says what was found', async () => {
    render(<Page api={api()} start={list()} of="hardware" />);
    fireEvent.click(screen.getByTestId('mgr-match-search'));
    fireEvent.click(await screen.findByTestId('mgr-match-handle_rim_160'));
    const l = now();
    expect([l.hardware.handle_rim_160, l.erpKeys?.handle_rim_160]).toEqual([21_500, 'k2']);
    expect(sourceOfPart({ id: 'handle_rim_160', kind: 'hardware' }, l)).toBe('erp');
    expect(screen.getByTestId('mgr-source-handle_rim_160').textContent).toBe('1C');
  });

  it('an article typed by hand: Enter shows its items with their prices, the picked one is taken', async () => {
    render(<Page api={api()} start={list()} />);
    fireEvent.click(screen.getByTestId('mgr-material-row-ldsp_kashemir_5981_16'));
    const code = screen.getByTestId('mgr-erp-ldsp_kashemir_5981_16');
    fireEvent.change(code, { target: { value: '5981 BS' } });
    fireEvent.keyDown(code, { key: 'Enter' });
    expect((screen.getByTestId('erp-q') as HTMLInputElement).value).toBe('5981 BS');
    expect((await screen.findByTestId('erp-price-k3')).textContent).toMatch(/610.000 so'm/);
    fireEvent.click(screen.getByText(BOARD));
    await waitFor(() => expect(now().boardSheets?.ldsp_kashemir_5981_16?.price).toBe(435_000));
    expect(now().erpKeys?.ldsp_kashemir_5981_16).toBe('k1');
  });

  it('typed by hand: what 1C does not have', () => {
    const { unmount } = render(<Page api={api()} start={list()} of="hardware" />);
    fireEvent.change(screen.getByTestId('mgr-hw-b2b_tube_30'), { target: { value: '18000' } });
    expect(now().hardware.b2b_tube_30).toBe(18_000);
    unmount();
    // a board: by the sheet, at the size it is cut from
    render(<Page api={api()} start={list()} />);
    const board = { id: 'ldsp_oak_sonoma_light_22', kind: 'board' } as const;
    fireEvent.click(screen.getByTestId(`mgr-material-row-${board.id}`));
    fireEvent.change(screen.getByTestId(`mgr-sheet-${board.id}`), { target: { value: '700000' } });
    expect(now().boardSheets?.[board.id]).toEqual({
      price: 700_000,
      lengthMm: 2750,
      widthMm: 1830,
    });
    expect(sourceOfPart(board, now())).toBe('entered');
  });

  it('only the trial prices: one made real stays in sight until the list is shown again', () => {
    render(<Page api={api()} start={list()} of="hardware" />);
    fireEvent.click(screen.getByTestId('mgr-trial-only'));
    fireEvent.change(screen.getByTestId('mgr-hw-b2b_lock'), { target: { value: '30000' } });
    expect(screen.getByTestId('mgr-source-b2b_lock').textContent).toBe("qo'lda");
    fireEvent.click(screen.getByTestId('mgr-trial-only'));
    fireEvent.click(screen.getByTestId('mgr-trial-only'));
    expect(screen.queryByTestId('mgr-hw-b2b_lock')).toBeNull();
  });

  it('ADR-031: an assistant links, but types no amount', () => {
    render(<Page api={api()} start={list()} sees={false} of="hardware" />);
    expect((screen.getByTestId('mgr-hw-b2b_tube_30') as HTMLInputElement).readOnly).toBe(true);
    expect(screen.getByTestId('mgr-erp-b2b_tube_30')).toBeTruthy();
  });
});
