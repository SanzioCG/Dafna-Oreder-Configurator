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
import { isOutside } from './outside';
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
    demo: false,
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
/** the fitting of this name from the list into the collection that is open; its id or key */
const attach = (name: string) => {
  const pick = screen.getByTestId('mgr-col-fit-pick');
  const id = [...pick.querySelectorAll('option')].find((o) => o.textContent!.includes(name))!.value;
  fireEvent.change(pick, { target: { value: id } });
  click('mgr-col-fit-add');
  return id;
};
const addNew = (group: 'board' | 'fitting' | 'goods') => {
  click('out-add');
  click(`out-pick-${group}`);
};
const addFoot = () => {
  addNew('fitting');
  type('out-type', 'foot');
  type('out-brand', 'Mahalliy');
  type('out-model', 'Nojka 20 mm');
  type('out-cost', '4000');
  click('out-done');
};

describe('ADR-058: gathered in a list first, put into a collection on "Kolleksiyalar"', () => {
  it('a fitting: its type is asked first; the collection takes it in the same save', () => {
    render(<Page />);
    addNew('fitting');
    expect(screen.queryByTestId('out-brand')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yopish' }));
    addFoot();
    expect(now.collections).toBeUndefined();
    folder('hardware');
    expect(screen.queryByTestId('mgr-col-hw-pick-foot_bingo_20')).toBeNull();
    const ref = attach('Nojka');
    expect(saved().ext.collections!.MODEST!).toEqual({ fittings: ['x_h1'] });
    expect(screen.getByTestId(`mgr-col-fit-${ref}`).textContent).toContain('ishlatilmaydi');
    const pick = screen.getByTestId('mgr-col-hw-pick-foot_bingo_20');
    const mine = [...pick.querySelectorAll('option')].find((o) => o.textContent!.includes('Nojka'));
    fireEvent.change(pick, { target: { value: mine!.value } });
    expect(screen.getByTestId('mgr-col-hw-hint-foot_bingo_20').textContent).toContain('balandligi');
    const r = saved();
    expect(r.links).toEqual([{ id: 'x_h1', kind: 'hardware', price: 4000 }]);
    expect(r.ext.collections!.MODEST!.hardware).toEqual({ foot_bingo_20: 'x_h1' });
    expect(screen.getByTestId(`mgr-col-fit-used-${ref}`)).toBeTruthy();
    // taking the unsaved one out of the list takes it out of the collection
    goTo('goods');
    expect(screen.getByTestId('out-row-new').textContent).toContain('MODEST');
    fireEvent.click(screen.getByRole('button', { name: 'Mahalliy Nojka 20 mm: olib tashlash' }));
    expect(saved().ext.collections?.MODEST).toEqual({});
  });

  it('several of a type are attached, one is used; taken off, the drawn one is back', () => {
    const fitting = (id: string, kind: 'handle' | 'lock', model: string) => ({
      id,
      kind,
      brandKey: id,
      brand: 'Do‘kon',
      model,
      softClose: false,
      visible: true,
    });
    const hardware = [
      fitting('x_h1', 'handle', 'Qora'),
      fitting('x_h2', 'handle', 'Oq'),
      fitting('x_h3', 'lock', 'Qulf'),
    ];
    render(<Page start={{ ...EMPTY, hardware }} />);
    folder('hardware');
    for (const m of ['Qora', 'Oq', 'Qulf']) attach(m);
    expect(screen.getByTestId('mgr-col-fit-empty')).toBeTruthy();
    // no MODEST model has a place for a lock
    expect(screen.getByTestId('mgr-col-fit-noplace-x_h3').textContent).toContain("joy yo'q");
    click('mgr-col-fit-use-x_h1-handle_rim_160');
    click('mgr-col-fit-use-x_h2-handle_rim_160');
    const mine = () => now.collections!.MODEST!;
    expect(mine()).toEqual({
      fittings: ['x_h1', 'x_h2', 'x_h3'],
      hardware: { handle_rim_160: 'x_h2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Do‘kon Oq: MODESTdan olib tashlash' }));
    expect(mine()).toEqual({ fittings: ['x_h1', 'x_h3'] });
  });

  it('no price known: a trial one is given, marked and counted as not real', () => {
    render(<Page />);
    addNew('fitting');
    type('out-type', 'foot');
    type('out-brand', 'Mahalliy');
    type('out-model', 'Nojka');
    expect(screen.getByTestId('out-trial').textContent).toContain('3 000');
    click('out-done');
    expect(screen.getByTestId('out-row-new').textContent).toContain('sinov narxi');
    expect(saved().links).toEqual([{ id: 'x_h1', kind: 'hardware', price: 3000, trial: true }]);
    folder('hardware');
    const ref = attach('Nojka');
    expect(screen.getByTestId(`mgr-col-fit-${ref}`).textContent).toContain('sinov');
  });

  it('the ones at 0 get a trial price with one button', () => {
    render(<Page page="fittings" />);
    expect(screen.queryByTestId('mgr-hw-b2b_lock')).toBeTruthy();
    click('mgr-trial-give');
    expect(prices.hardware.b2b_lock).toBe(20_000);
    expect(prices.trial!.b2b_lock).toBe(20_000);
    expect(screen.getByTestId('mgr-source-b2b_lock').className).toContain('warn');
    expect(screen.queryByTestId('mgr-trial-give')).toBeNull();
    // the real price typed, the mark is gone
    type('mgr-hw-b2b_lock', '45000');
    expect(screen.getByTestId('mgr-source-b2b_lock').className).not.toContain('warn');
  });

  it('a castor says no collection has a place for it', () => {
    render(<Page />);
    addNew('fitting');
    type('out-type', 'castor');
    expect(screen.getByTestId('out-no-slot')).toBeTruthy();
  });

  it('a board: its colour is chosen in the collection; taken away, it stays in the list', () => {
    render(<Page />);
    addNew('board');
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
    render(<Page />);
    addNew('board');
    type('out-name', 'Qalin plita');
    type('out-board-mm', '22');
    expect(screen.getByTestId('out-board-place').textContent).toContain('faqat 16 mm');
    click('out-done');
    expect(saved().ext.materials[0]).toMatchObject({ name: 'Qalin plita', thicknessMm: 22 });
  });

  it('a finished good needs no collection; it is added to one from the list', () => {
    render(<Page />);
    addNew('goods');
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
    addNew('goods');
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
    addNew('goods');
    for (const id of ['out-cost', 'out-pct', 'out-customer'])
      expect(screen.queryByTestId(id)).toBeNull();
  });

  it('everything 1C does not have is one list, filtered by kind; linked to 1C it leaves it', () => {
    const fitting = (id: string, kind: 'handle' | 'foot', model: string) => ({
      ...{ id, kind, brandKey: id, brand: 'X', model, softClose: false, visible: true },
    });
    const start: CatalogDraft = {
      ...EMPTY,
      hardware: [fitting('x_h1', 'handle', 'Ruchka'), fitting('x_h2', 'foot', 'Nojka')],
      goods: [{ id: 'x_g1', name: 'Stul', collections: [], visible: true }],
    };
    render(<Page start={start} />);
    addNew('board');
    type('out-name', 'Xitoy yong‘oq');
    click('out-done');
    const shown = () =>
      [...document.querySelectorAll('[data-testid^="out-row-"]')].map((x) =>
        x.getAttribute('data-testid')!.slice(8),
      );
    expect(shown()).toEqual(['new', 'x_h1', 'x_h2', 'x_g1']);
    click('out-filter-board');
    expect(shown()).toEqual(['new']);
    click('out-filter-fitting');
    type('out-filter-type', 'foot');
    expect(shown()).toEqual(['x_h2']);
    click('out-filter-all');
    type('out-search', 'stul');
    expect(shown()).toEqual(['x_g1']);
    type('out-search', '');
    // one price: typed here, only shown on "Furnitura"
    type('out-price-x_h1', '18000');
    expect(prices.hardware.x_h1).toBe(18_000);
    applyCatalogExtension({
      ...EMPTY_EXTENSION,
      hardware: start.hardware.map((h) => ({ ...h, id: h.id!, brandKey: h.brandKey! })),
    });
    goTo('fittings');
    expect((screen.getByTestId('mgr-hw-x_h1') as HTMLInputElement).readOnly).toBe(true);
    expect((screen.getByTestId('mgr-hw-foot_bingo_20') as HTMLInputElement).readOnly).toBe(false);
  });

  it('with a 1C item it is no outside good any more', () => {
    const list = { ...priceListDemo, erpCodes: { x_h1: 'FR-1' } };
    expect(isOutside({ id: 'x_h1' }, list)).toBe(false);
    expect(isOutside({ id: 'x_h2' }, list)).toBe(true);
    expect(isOutside({ id: 'foot_bingo_20' }, list)).toBe(false);
    expect(isOutside({ erpArticle: 'A' }, list)).toBe(false);
  });
});
