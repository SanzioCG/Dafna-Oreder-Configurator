import { priceListDemo, type PriceList } from '@dafna/engine';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { misfit } from './BoardFromErp';
import { CollectionsSection } from './CollectionsSection';
import { ErpContext, type ErpApi, type ErpItem } from './erp';
import { MaterialsSection, erpQueries } from './MaterialsSection';
import type { CatalogDraft } from './model';

afterEach(cleanup);

const item = (key: string, name: string): ErpItem => ({
  key,
  name,
  article: '5981 BS',
  unit: 'шт',
});
const LDSP = item(
  '115514ae-80f4-4095-9117-42bae0a43d76',
  'ЛДСП Ультрадекор 4,575 Железный камень 16мм',
);
const LMDF = item(
  '225514ae-80f4-4095-9117-42bae0a43d76',
  'ЛМДФ Ультрадекор 5,175 Железный камень 16мм',
);

const KASHEMIR = item(
  '335514ae-80f4-4095-9117-42bae0a43d76',
  'ЛДСП Ультрадекор 4,575 Кашемир 16мм',
);

const api = (picture: string | null) =>
  ({
    search: async () => ({ ok: true, value: [LMDF, LDSP, KASHEMIR] }),
    prices: async (refs: string[]) => ({
      ok: true,
      value: Object.fromEntries(
        refs.map((r) => [
          r,
          {
            name: '',
            unit: 'шт',
            price: r !== LMDF.key ? 329400 : 530700,
            currency: 'UZS',
            stock: 1,
          },
        ]),
      ),
    }),
    pictures: async () => ({ ok: true, value: { '5981 BS': picture } }),
    copyPicture: async () => ({ ok: true, value: 'https://x.example/k.jpg' }),
  }) as unknown as ErpApi;

let draft: CatalogDraft;
let list: PriceList;
function Page({ erp }: { erp: ErpApi }) {
  const [d, setD] = useState<CatalogDraft>({ materials: [], hardware: [], textures: {} });
  draft = d;
  const [l, setL] = useState<PriceList>({ ...priceListDemo, demo: false });
  list = l;
  return (
    <ErpContext.Provider value={erp}>
      <CollectionsSection list={l} edit={setL} draft={d} setDraft={setD} />
    </ErpContext.Provider>
  );
}

async function openPicker(erp: ErpApi, pick: string) {
  render(<Page erp={erp} />);
  fireEvent.click(screen.getByTestId('mgr-folder-MODEST'));
  fireEvent.click(screen.getByTestId('mgr-folder-MODEST-decors'));
  fireEvent.click(screen.getByTestId('mgr-col-erp'));
  fireEvent.change(screen.getByTestId('erp-q'), { target: { value: 'Кашемир' } });
  fireEvent.click(screen.getByRole('button', { name: 'Qidirish' }));
  fireEvent.click(await screen.findByText(pick));
}
const addButton = () => screen.getByTestId('mgr-board-add') as HTMLButtonElement;

describe('ADR-045 (user 2026-12-23): a board from 1C straight into a collection', () => {
  it('the exact item: its own name, price and sheet; it joins the collection, and leaves with it', async () => {
    await openPicker(api('https://eman.example/k.jpg'), LDSP.name);
    await waitFor(() => expect(addButton().disabled).toBe(false));
    expect(screen.getByTestId('mgr-board-facts').textContent).toContain('2500 × 1830 mm · 329 400');
    fireEvent.click(addButton());
    await waitFor(() => expect(draft.materials).toHaveLength(1));
    expect(draft.materials[0]).toMatchObject({
      name: 'Ультрадекор Железный камень 16мм',
      erpKey: LDSP.key,
      erpPrice: 329400,
      erpSheet: { lengthMm: 2500, widthMm: 1830 },
      erpPicture: 'https://x.example/k.jpg',
    });
    expect(draft.collections!.MODEST!.decors).toContain(`erp:${LDSP.key}`);
    fireEvent.click(screen.getByRole('button', { name: /Ультрадекор Железный камень 16мм: olib/ }));
    expect(draft.materials).toHaveLength(0);
    expect(draft.collections!.MODEST!.decors).not.toContain(`erp:${LDSP.key}`);
  });

  it('a decor of the same name stays one: it takes the 1C item (user 2026-12-23)', async () => {
    await openPicker(api('https://eman.example/k.jpg'), KASHEMIR.name);
    await waitFor(() => expect(addButton().disabled).toBe(false));
    fireEvent.click(addButton());
    await waitFor(() => expect(list.erpKeys).toEqual({ ldsp_kashemir_5981_16: KASHEMIR.key }));
    expect(list.boardSheets!.ldsp_kashemir_5981_16).toEqual({
      price: 329400,
      lengthMm: 2500,
      widthMm: 1830,
    });
    expect(draft.materials).toHaveLength(0);
    expect(draft.collections).toBeUndefined();
    expect(screen.getAllByText('Кашемир')).toHaveLength(1);
    expect(screen.getByTestId('mgr-col-note').textContent).toContain('bitta');
    // and the list to choose from does not offer another Kashemir (UFA #01901)
    const pick = screen.getByTestId('mgr-col-decor-pick');
    expect([...pick.querySelectorAll('option')].map((o) => o.textContent)).not.toContainEqual(
      expect.stringMatching(/^Кашемир( \(|$)/),
    );
  });

  it('no photo: the manager sets the colour first', async () => {
    await openPicker(api(null), LDSP.name);
    fireEvent.change(await screen.findByTestId('mgr-board-color'), {
      target: { value: '#cbc4ba' },
    });
    fireEvent.click(addButton());
    await waitFor(() => expect(draft.materials[0]?.colorHex).toBe('#cbc4ba'));
  });

  it('an ЛМДФ or a board of another thickness is refused', async () => {
    await openPicker(api('https://eman.example/k.jpg'), LMDF.name);
    expect((await screen.findByRole('alert')).textContent).toContain('ЛДСП emas');
    expect(addButton().disabled).toBe(true);
    expect(misfit('ЛДСП Эггер 5,796 Орех Карини натуральный 18мм ST12', [16])).toContain('18 mm');
    expect(misfit('ЛДСП Белый Гладкий 5,0325', [16])).toBeNull();
  });
});

describe('ADR-045: what a board is looked for in 1C with', () => {
  it("its article, then its original name; never a translation, never the maker's word", () => {
    const q = (name: string, code: string | undefined, kind: 'ldsp' | 'hdf' = 'ldsp') =>
      erpQueries({ name, code, kind });
    expect(q('Кашемир', 'Кроношпан 4,57 Кашемир 16мм #5981 BS')).toEqual(['5981 BS', 'Кашемир']);
    expect(q('Дуб белый', 'KRONOSPAN K001 PW')).toEqual(['K001 PW', 'Дуб белый']);
    expect(q('Белый', undefined, 'hdf')).toEqual(['ХДФ Белый']);
    // founder 2026-12-25: the 1C item he named comes first
    expect(erpQueries({ id: 'ldsp_oak_sonoma_16', name: 'Дуб Сонома', kind: 'ldsp' })).toEqual([
      '4,575 Дуб Сонома',
      'Дуб Сонома',
    ]);
  });
});

describe('founder 2026-12-25 ("razmerlari o\'zgarmayapti"): the picked item gives price and sheet at once', () => {
  const OAK = 'ldsp_oak_sonoma_16';
  function Materials({ erp, start }: { erp: ErpApi; start?: Partial<PriceList> }) {
    const [d, setD] = useState<CatalogDraft>({ materials: [], hardware: [], textures: {} });
    const [l, setL] = useState<PriceList>({ ...priceListDemo, demo: false, ...start });
    list = l;
    return (
      <ErpContext.Provider value={erp}>
        <MaterialsSection
          list={l}
          edit={setL}
          draft={d}
          setDraft={setD}
          uploadTexture={async () => ({ ok: false, code: 'network' })}
        />
      </ErpContext.Provider>
    );
  }
  const SONOMA = item(
    '445514ae-80f4-4095-9117-42bae0a43d76',
    'ЛДСП Ультрадекор 4,575 Дуб Cонома 16мм',
  );
  const erp = (price: number | null) =>
    ({
      ...api(null),
      search: async () => ({ ok: true, value: [SONOMA] }),
      prices: async () => ({
        ok: true,
        value: {
          [SONOMA.key]: { name: SONOMA.name, unit: 'шт', price, currency: 'UZS', stock: 1 },
        },
      }),
    }) as unknown as ErpApi;
  const pick = async () => {
    fireEvent.click(screen.getByTestId(`mgr-material-row-${OAK}`));
    fireEvent.click(screen.getByTestId(`mgr-erp-${OAK}-find`));
    fireEvent.click(await screen.findByText(SONOMA.name));
  };
  const note = () => screen.getByTestId('mgr-erp-picked').textContent!;

  it('no "1C narxlarini olish" needed; an old price of another item does not hold it back', async () => {
    render(
      <Materials
        erp={erp(329400)}
        start={{ boardSheets: { [OAK]: { price: 900000, lengthMm: 2800, widthMm: 2070 } } }}
      />,
    );
    await pick();
    await waitFor(() =>
      expect(list.boardSheets![OAK]).toEqual({ price: 329400, lengthMm: 2500, widthMm: 1830 }),
    );
    expect(list.erpKeys).toEqual({ [OAK]: SONOMA.key });
    expect(list.hardware).toEqual(priceListDemo.hardware);
    expect(note()).toContain('2500 × 1830 mm · 329 400');
  });

  it('1C has no price: the link stays, the price does not change, the card says why', async () => {
    render(<Materials erp={erp(null)} />);
    await pick();
    await waitFor(() => expect(note()).toContain("narxi yo'q"));
    expect(list.erpKeys).toEqual({ [OAK]: SONOMA.key });
    expect(list.boardSheets?.[OAK]).toBeUndefined();
  });
});
