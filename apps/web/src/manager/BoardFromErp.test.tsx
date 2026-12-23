import { priceListDemo, type PriceList } from '@dafna/engine';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { misfit } from './BoardFromErp';
import { CollectionsSection } from './CollectionsSection';
import { ErpContext, type ErpApi, type ErpItem } from './erp';
import { erpQueries } from './MaterialsSection';
import type { CatalogDraft } from './model';

afterEach(cleanup);

const item = (key: string, name: string): ErpItem => ({
  key,
  name,
  article: '5981 BS',
  unit: 'шт',
});
const LDSP = item('115514ae-80f4-4095-9117-42bae0a43d76', 'ЛДСП Ультрадекор 4,575 Кашемир 16мм');
const LMDF = item('225514ae-80f4-4095-9117-42bae0a43d76', 'ЛМДФ Ультрадекор 5,175 Кашемир 16мм');

const api = (picture: string | null) =>
  ({
    search: async () => ({ ok: true, value: [LMDF, LDSP] }),
    prices: async (refs: string[]) => ({
      ok: true,
      value: Object.fromEntries(
        refs.map((r) => [
          r,
          {
            name: '',
            unit: 'шт',
            price: r === LDSP.key ? 329400 : 530700,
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
function Page({ erp }: { erp: ErpApi }) {
  const [d, setD] = useState<CatalogDraft>({ materials: [], hardware: [], textures: {} });
  draft = d;
  const list: PriceList = { ...priceListDemo, demo: false };
  return (
    <ErpContext.Provider value={erp}>
      <CollectionsSection list={list} draft={d} setDraft={setD} />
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
      name: 'Ультрадекор Кашемир 16мм',
      erpKey: LDSP.key,
      erpPrice: 329400,
      erpSheet: { lengthMm: 2500, widthMm: 1830 },
      erpPicture: 'https://x.example/k.jpg',
    });
    expect(draft.collections!.MODEST!.decors).toContain(`erp:${LDSP.key}`);
    fireEvent.click(screen.getByRole('button', { name: /Ультрадекор Кашемир 16мм: olib/ }));
    expect(draft.materials).toHaveLength(0);
    expect(draft.collections!.MODEST!.decors).not.toContain(`erp:${LDSP.key}`);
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
  });
});
