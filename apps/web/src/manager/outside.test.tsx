import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  EMPTY_EXTENSION,
  applyCatalogExtension,
  priceListDemo,
  type PriceList,
} from '@dafna/engine';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { mergeCatalog } from '../../server/catalog';
import { MoneyContext } from './money';
import type { CatalogDraft } from './model';
import { CollectionsSection } from './CollectionsSection';
import { HardwareSection } from './HardwareSection';
import { MaterialsSection } from './MaterialsSection';
import { OutsideSection } from './OutsideSection';

afterEach(() => {
  cleanup();
  applyCatalogExtension(EMPTY_EXTENSION);
});

let now: CatalogDraft;
let prices: PriceList;
type PageName = 'goods' | 'fittings' | 'boards' | 'collections';
const EMPTY: CatalogDraft = { materials: [], hardware: [], goods: [] };
function Page({
  money = true,
  page = 'goods',
  start = EMPTY,
}: {
  money?: boolean;
  page?: PageName;
  start?: CatalogDraft;
}) {
  const [list, edit] = useState<PriceList>({
    ...priceListDemo,
    markupPct: 25,
    b2bMarkupPct: 30,
    roundTo: 1000,
  });
  const [draft, setDraft] = useState<CatalogDraft>(start);
  now = draft;
  prices = list;
  const props = { list, edit, draft, setDraft };
  return (
    <MoneyContext.Provider value={money}>
      {page === 'goods' && <OutsideSection {...props} />}
      {page === 'fittings' && <HardwareSection {...props} />}
      {page === 'collections' && <CollectionsSection {...props} />}
      {page === 'boards' && (
        <MaterialsSection {...props} uploadTexture={async () => ({ ok: false, code: 'network' })} />
      )}
    </MoneyContext.Provider>
  );
}
const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const saved = () => {
  const r = mergeCatalog(EMPTY_EXTENSION, now);
  if (!r.ok) throw new Error(r.field);
  return r;
};

/** the next page of the panel, with what is not saved yet */
const goTo = (page: PageName) => {
  const start = now;
  cleanup();
  render(<Page page={page} start={start} />);
};
const folder = (part: string) => {
  goTo('collections');
  click('mgr-folder-MODEST');
  click(`mgr-folder-MODEST-${part}`);
};
const addFoot = () => {
  click('mgr-hw-manual');
  type('out-type', 'foot');
  type('out-brand', 'Mahalliy');
  type('out-model', 'Nojka 20 mm');
  type('out-cost', '4000');
  click('out-done');
};

describe('ADR-058: gathered in a list first, put into a collection on "Kolleksiyalar"', () => {
  it('a fitting: its type is asked first; the collection takes it in the same save', () => {
    render(<Page page="fittings" />);
    click('mgr-hw-manual');
    expect(screen.queryByTestId('out-brand')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yopish' }));
    addFoot();
    expect(now.collections).toBeUndefined();
    folder('hardware');
    const pick = screen.getByTestId('mgr-col-hw-pick-foot_bingo_20');
    const mine = [...pick.querySelectorAll('option')].find((o) => o.textContent!.includes('Nojka'));
    fireEvent.change(pick, { target: { value: mine!.value } });
    expect(screen.getByTestId('mgr-col-hw-hint-foot_bingo_20').textContent).toContain('balandligi');
    const r = saved();
    expect(r.links).toEqual([{ id: 'x_h1', kind: 'hardware', price: 4000 }]);
    expect(r.ext.collections!.MODEST!.hardware).toEqual({ foot_bingo_20: 'x_h1' });
    // taking the unsaved one out of the list takes it out of the collection
    goTo('fittings');
    expect(screen.getByTestId('mgr-hw-new-row').textContent).toContain('MODEST');
    fireEvent.click(screen.getByRole('button', { name: 'Mahalliy Nojka 20 mm: olib tashlash' }));
    expect(saved().ext.collections?.MODEST?.hardware).toBeUndefined();
  });

  it('a castor says no collection has a place for it', () => {
    render(<Page page="fittings" />);
    click('mgr-hw-manual');
    type('out-type', 'castor');
    expect(screen.getByTestId('out-no-slot')).toBeTruthy();
  });

  it('a board: its colour is chosen in the collection; taken away, it stays in the list', () => {
    render(<Page page="boards" />);
    click('mgr-material-manual');
    type('out-name', 'Xitoy yong‘oq');
    type('out-cost', '300000');
    click('out-done');
    expect(now.collections).toBeUndefined();
    folder('decors');
    const key = `new:${now.materials[0]!.newKey}`;
    type('mgr-col-decor-pick', key);
    click('mgr-col-decor-add');
    const decors = saved().ext.collections!.MODEST!.decors!;
    expect(decors.length).toBeGreaterThan(2);
    expect(decors.at(-1)).toBe('x_m1');
    fireEvent.click(screen.getByRole('button', { name: 'Xitoy yong‘oq: olib tashlash' }));
    expect(now.collections!.MODEST!.decors).not.toContain(key);
    expect(now.materials).toHaveLength(1);
    // dropped from the list, it leaves the colours too
    type('mgr-col-decor-pick', key);
    click('mgr-col-decor-add');
    goTo('boards');
    click('mgr-material-row-new-0');
    click('mgr-material-drop');
    expect(now.materials).toEqual([]);
    expect(saved().ext.collections!.MODEST!.decors).not.toContain('x_m1');
  });

  it('a board that is not 16 mm LDSP is no collection colour, and is saved all the same', () => {
    render(<Page page="boards" />);
    click('mgr-material-manual');
    type('out-name', 'Qalin plita');
    type('out-board-mm', '22');
    expect(screen.getByTestId('out-board-place').textContent).toContain('faqat 16 mm');
    click('out-done');
    expect(saved().ext.materials[0]).toMatchObject({ name: 'Qalin plita', thicknessMm: 22 });
  });

  it('a finished good needs no collection; it is added to one from the list', () => {
    render(<Page />);
    click('out-add');
    type('out-name', 'Ofis stuli');
    type('out-cost', '600000');
    click('out-done');
    expect(screen.getByTestId('out-row-new').textContent).toContain('Hech bir kolleksiyada emas');
    expect(saved().ext.goods![0]!.collections).toEqual([]);
    folder('goods');
    click('mgr-col-goods-add-new');
    expect(saved().ext.goods![0]!.collections).toEqual(['MODEST']);
    expect(screen.getByTestId('mgr-col-goods-none')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ofis stuli: MODESTdan olib tashlash' }));
    expect(now.goods).toHaveLength(1);
    expect(now.goods![0]!.collections).toEqual([]);
  });

  it("a good's own %: the general ones while it is empty, else it replaces both", () => {
    render(<Page />);
    click('out-add');
    type('out-name', 'Ofis stuli');
    type('out-cost', '600000');
    const shown = () => screen.getByTestId('out-customer').textContent;
    expect(shown()).toContain('750 000');
    expect(shown()).toContain('780 000');
    type('out-pct', '501');
    expect((screen.getByTestId('out-done') as HTMLButtonElement).disabled).toBe(true);
    type('out-pct', '50');
    expect(shown()!.split('900 000')).toHaveLength(3);
    click('out-done');
    expect(saved().links).toEqual([{ id: 'x_g1', kind: 'goods', price: 600_000, markupPct: 50 }]);
  });

  it("a saved good's % is kept with the prices, and emptied it is gone", () => {
    const goods = [{ id: 'x_g1', name: 'Stul', collections: ['MODEST'], visible: true }];
    render(<Page start={{ ...EMPTY, goods }} />);
    const set = (v: string) => {
      click('out-edit-x_g1');
      type('out-pct', v);
      click('out-done');
    };
    set('0');
    expect(prices.goodsMarkupPct).toEqual({ x_g1: 0 });
    set('');
    expect(prices.goodsMarkupPct).toEqual({});
    expect(now.goods![0]!.collections).toEqual(['MODEST']);
  });

  it('an assistant sees neither the price nor the %', () => {
    render(<Page money={false} />);
    click('out-add');
    for (const id of ['out-cost', 'out-pct', 'out-customer'])
      expect(screen.queryByTestId(id)).toBeNull();
  });
});
