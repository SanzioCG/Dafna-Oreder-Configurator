import {
  EMPTY_EXTENSION,
  allMaterials,
  applyCatalogExtension,
  boardThickness,
  currentTemplate,
  defaultParams,
  generate,
  getMaterial,
  isOffList,
  priceListDemo,
  type CatalogExtension,
  type PriceList,
} from '@dafna/engine';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { b2bBoards } from '../b2b/boards';
import { addedFittings } from '../viewer/mechanisms';
import { ErpContext, type ErpApi, type ErpItemRow, type SearchScope } from './erp';
import { unitFits } from './erpApply';
import { HardwareSection } from './HardwareSection';
import { MaterialsSection } from './MaterialsSection';
import type { CatalogDraft } from './model';
import { offList } from './outside';
import { boardPlaces } from './sameBoard';
import { ServicesSection } from './ServicesSection';
import { draftOf } from './sharedEdit';

afterEach(() => {
  cleanup();
  applyCatalogExtension(EMPTY_EXTENSION);
});

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const row = (x: Partial<ErpItemRow>): ErpItemRow => ({
  key: 'k1',
  name: 'ЛДСП Ультрадекор 4,575 Дуб белый 16мм',
  article: 'K001 PW',
  unit: 'шт',
  price: 329_400,
  currency: 'UZS',
  stock: 12,
  ...x,
});

/** a 1C that answers `found`, and remembers where it was asked to look */
function fake1C(found: (scope?: SearchScope) => ErpItemRow[]) {
  const asked: (SearchScope | undefined)[] = [];
  const rows = new Map<string, ErpItemRow>();
  const api: ErpApi = {
    search: () => ok([]),
    find: (_q, scope) => {
      asked.push(scope);
      const f = found(scope);
      f.forEach((r) => rows.set(r.key, r));
      return ok(f);
    },
    match: () => ok({}),
    prices: (refs) =>
      ok(
        Object.fromEntries(
          refs.flatMap((ref) => {
            const r = [...rows.values()].find((x) => ref === x.article || ref.includes(x.key));
            return r ? [[ref, { ...r, stock: r.stock ?? null }]] : [];
          }),
        ),
      ),
    pictures: () => ok({}),
    copyPicture: () => ok(''),
    kinds: () => ok([]),
    counts: () => ok({}),
    items: () => ok({ items: [], total: 0 }),
  };
  return { api, asked };
}

type Page = typeof MaterialsSection | typeof HardwareSection | typeof ServicesSection;
function open(
  Section: Page,
  api: ErpApi | null,
  start: { list?: PriceList; draft?: CatalogDraft } = {},
) {
  const now = {
    list: start.list ?? priceListDemo,
    draft: start.draft ?? draftOf(EMPTY_EXTENSION),
  };
  const Any = Section as typeof MaterialsSection;
  function Host() {
    const [list, edit] = useState(now.list);
    const [draft, setDraft] = useState(now.draft);
    now.list = list;
    now.draft = draft;
    return (
      <ErpContext.Provider value={api}>
        <Any
          list={list}
          edit={edit}
          draft={draft}
          setDraft={setDraft}
          uploadTexture={() => Promise.resolve({ ok: false, code: 'x' })}
        />
      </ErpContext.Provider>
    );
  }
  render(<Host />);
  return now;
}
const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

describe('founder 2026-12-30: 1C is searched on the page itself', () => {
  it('Materiallar: a board is added with its price and sheet; films are never asked for', async () => {
    const { api, asked } = fake1C(() => [row({ name: 'ЛДСП Ультрадекор 4,575 Дуб Аризона 16мм' })]);
    const now = open(MaterialsSection, api);
    type('mgr-material-search', 'аризона');
    fireEvent.click(await screen.findByTestId('erp-add-K001 PW', undefined, { timeout: 3000 }));
    fireEvent.click(await screen.findByTestId('erp-add-confirm'));
    await waitFor(() => expect(now.draft.materials).toHaveLength(1));
    expect(now.draft.materials[0]).toMatchObject({
      erpArticle: 'K001 PW',
      erpKey: 'k1',
      erpPrice: 329_400,
      erpSheet: { lengthMm: 2500, widthMm: 1830 },
    });
    expect(asked).toEqual([{ group: 'material', sub: 'board' }]);
  });

  it('nothing among the boards: the edge bands are looked in, never the whole of 1C', async () => {
    const { api, asked } = fake1C(() => []);
    open(MaterialsSection, api);
    type('mgr-material-search', 'yo‘q narsa');
    await screen.findByTestId('erp-none', undefined, { timeout: 3000 });
    expect(asked).toEqual([
      { group: 'material', sub: 'board' },
      { group: 'material', sub: 'edge' },
    ]);
  });

  it('typing asks 1C once, for what is written at the end', async () => {
    vi.useFakeTimers();
    try {
      const { api, asked } = fake1C(() => []);
      open(HardwareSection, api);
      for (const q of ['p', 'pe', 'pet', 'petl', 'petlya']) type('mgr-hw-search', q);
      await act(() => vi.advanceTimersByTimeAsync(2000));
      // among the fittings, then (nothing there) everywhere
      expect(asked).toEqual([{ group: 'hardware' }, undefined]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Furnitura: a found item is linked to one of the list and gives its price', async () => {
    const { api } = fake1C(() => [
      row({ key: 'k2', name: 'Колесо мебельное', article: 'W-1', price: 9_900 }),
    ]);
    const now = open(HardwareSection, api, {
      list: { ...priceListDemo, hardware: { ...priceListDemo.hardware, castor_standard: 9_000 } },
    });
    type('mgr-hw-search', 'колесо');
    const to = await screen.findByTestId('erp-to-W-1', undefined, { timeout: 3000 });
    fireEvent.change(to, { target: { value: 'castor_standard' } });
    await waitFor(() => expect(now.list.hardware.castor_standard).toBe(9_900));
    expect(now.list.erpCodes?.castor_standard).toBe('W-1');
    expect(now.list.erpKeys?.castor_standard).toBe('k2');
  });

  it('Xizmatlar: a 1C service becomes a job counted as 1C counts it; another basis drops the link', async () => {
    const { api, asked } = fake1C(() => [
      row({ key: 'k3', name: 'Услуга кромления', article: '', unit: 'м', price: 2_500 }),
    ]);
    const now = open(ServicesSection, api, { list: { ...priceListDemo, services: [] } });
    type('mgr-service-search', 'кромл');
    fireEvent.click(await screen.findByTestId('erp-add-k3', undefined, { timeout: 3000 }));
    await waitFor(() => expect(now.list.services).toHaveLength(1));
    const s = now.list.services![0]!;
    expect(s).toMatchObject({ name: 'Услуга кромления', basis: 'edge_m', price: 2_500 });
    expect(now.list.erpKeys?.[s.id]).toBe('k3');
    expect(asked).toEqual([{ sub: 'service' }]);
    type('mgr-service-search', '');
    type('mgr-service-basis-0', 'm2');
    expect(now.list.erpCodes?.[s.id]).toBeFalsy();
    expect(now.list.erpKeys?.[s.id]).toBeFalsy();
  });

  it('a 1C price is taken only in the unit the job is counted in', () => {
    expect(unitFits('m2', 'м2')).toBe(true);
    expect(unitFits('m2', 'шт')).toBe(false);
    expect(unitFits('edge_m', 'м')).toBe(true);
    expect(unitFits('product', 'шт')).toBe(true);
    expect(unitFits('product', 'упак')).toBe(false);
    expect(unitFits('pct', 'шт')).toBe(false);
  });

  it('without 1C the pages search their own list only', () => {
    open(MaterialsSection, null);
    type('mgr-material-search', 'сонома');
    expect(screen.queryByTestId('mgr-erp-shelf')).toBeNull();
    expect(screen.queryByTestId('erp-browse')).toBeNull();
  });
});

const board: CatalogExtension['materials'][number] = {
  id: 'x_m1',
  kind: 'ldsp',
  name: 'Дуб Аризона',
  code: '',
  thicknessMm: 16,
  colorHex: '#aa8866',
  group: 'wood',
  usage: ['corpus', 'door'],
  visible: true,
  grain: true,
  moistureResistant: false,
};
const ext = (x: Partial<CatalogExtension>): CatalogExtension => ({
  ...EMPTY_EXTENSION,
  materials: [board],
  ...x,
});

describe('founder 2026-12-30: a material is taken off the list', () => {
  it('out of the list, offered nowhere, still known to old orders; and back again', () => {
    applyCatalogExtension(ext({}));
    expect(b2bBoards().map((m) => m.id)).toContain('x_m1');
    const now = open(MaterialsSection, null, { draft: draftOf(ext({})) });
    fireEvent.click(screen.getByTestId('mgr-material-row-x_m1'));
    fireEvent.click(screen.getByTestId('mgr-material-off'));
    expect(screen.queryByTestId('mgr-material-row-x_m1')).toBeNull();
    expect(now.draft.offList).toEqual(['x_m1']);
    expect(now.draft.materials[0]!.visible).toBe(false);

    applyCatalogExtension(ext({ materials: [{ ...board, visible: false }], offList: ['x_m1'] }));
    expect(isOffList('x_m1')).toBe(true);
    expect(b2bBoards().map((m) => m.id)).not.toContain('x_m1');
    expect(getMaterial(allMaterials, 'x_m1')).toBeTruthy();

    fireEvent.click(within(screen.getByTestId('mgr-off-list')).getByTestId('mgr-back-x_m1'));
    expect(now.draft.offList).toEqual([]);
    expect(screen.getByTestId('mgr-material-row-x_m1')).toBeTruthy();
  });

  it('an added board reaches B2B with its own thickness', () => {
    applyCatalogExtension(ext({ materials: [{ ...board, thicknessMm: 18 }] }));
    expect(boardThickness(allMaterials.materials)('x_m1')).toBe(18);
    expect(b2bBoards().find((m) => m.id === 'x_m1')?.decorName).toBe('Дуб Аризона');
  });

  it('one a collection is sold in stays, and the card says where', () => {
    applyCatalogExtension(ext({}));
    const draft = draftOf(ext({}));
    const decors = [...boardPlaces().keys()].filter((id) => id.startsWith('ldsp_'));
    draft.collections = { MODEST: { decors: [...decors, 'x_m1'] } };
    open(MaterialsSection, null, { draft });
    fireEvent.click(screen.getByTestId('mgr-material-row-x_m1'));
    expect(screen.getByTestId('mgr-material-stays').textContent).toContain('MODEST ranglari');
    expect(screen.queryByTestId('mgr-material-off')).toBeNull();
  });

  it('the back panel is no colour, yet every model has it', () => {
    expect([...(boardPlaces().get('hdf_white_3') ?? [])].join()).toContain('modellari');
  });

  it('founder 2027-01-01: the unused ones at a trial price leave together, the used ones stay', () => {
    const now = open(MaterialsSection, null, {
      // real prices of 1C: one sold, one only B2B's own furniture is offered in
      list: {
        ...priceListDemo,
        demo: false,
        // linked, its price waits for the manager: not for the bin
        erpCodes: { egger_u788_st9_16: 'U788 ST9' },
        boardSheets: {
          ldsp_oak_sonoma_16: { price: 329_400, lengthMm: 2500, widthMm: 1830 },
          egger_u702_st9_16: { price: 500_000, lengthMm: 2800, widthMm: 2070 },
        },
      },
    });
    const offered = b2bBoards().map((m) => m.id);
    fireEvent.click(screen.getByTestId('mgr-trial-boards-open'));
    // used in a collection, or what B2B's own table is made with: no tick for it, it says where
    expect(screen.queryByTestId('mgr-trial-board-kronospan_k001_16')).toBeNull();
    expect(screen.queryByTestId('mgr-trial-board-ldsp_oak_sonoma_light_22')).toBeNull();
    expect(screen.queryByTestId('mgr-trial-board-hdf_white_3')).toBeNull();
    expect(screen.queryByTestId('mgr-trial-board-egger_u702_st9_16')).toBeNull();
    expect(screen.queryByTestId('mgr-trial-board-egger_u788_st9_16')).toBeNull();
    const used = screen.getByTestId('mgr-trial-boards-used').textContent;
    expect(used).toContain('TINARIO ranglari');
    expect(used).toContain('B2B mebeli');
    // one of them is still wanted
    fireEvent.click(screen.getByTestId('mgr-trial-board-egger_u502_st9_16'));
    fireEvent.click(screen.getByTestId('mgr-trial-boards-off'));
    const off = now.draft.offList!;
    expect(off).toContain('egger_u727_st9_16');
    expect(off).not.toContain('egger_u502_st9_16');
    expect(screen.queryByTestId('mgr-material-row-egger_u727_st9_16')).toBeNull();
    expect(screen.getByTestId('mgr-material-row-egger_u702_st9_16')).toBeTruthy();

    applyCatalogExtension({ ...EMPTY_EXTENSION, offList: off });
    expect(b2bBoards().map((m) => m.id)).toEqual(offered.filter((id) => !off.includes(id)));
  });

  it('offList: the entry is kept, only hidden', () => {
    const d = offList(draftOf(ext({})), 'x_m1', true);
    expect(d.materials).toHaveLength(1);
    expect(offList(d, 'x_m1', false).materials[0]!.visible).toBe(true);
  });
});

describe('founder 2026-12-30: a photo for any fitting', () => {
  const url = 'https://blob.example/handle.jpg';
  const template = currentTemplate('modest-pedestal-2')!;
  const shown = () => addedFittings(generate(template, defaultParams(template)), template);
  const handle = () => {
    const g = generate(template, defaultParams(template));
    return g.hardware!.find((h) => h.ref.startsWith('handle_'))!.ref;
  };

  it('a built-in fitting has its photo button on Furnitura', () => {
    open(HardwareSection, null);
    fireEvent.click(screen.getByTestId(`mgr-hw-photo-${handle()}`));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it("the configurator lists the collection's own handle once it has a photo", () => {
    expect(shown()).toEqual([]);
    applyCatalogExtension({ ...EMPTY_EXTENSION, hardwarePhotos: { [handle()]: url } });
    expect(shown()).toMatchObject([{ kind: 'handle', drawn: true, photoUrl: url }]);
  });
});
