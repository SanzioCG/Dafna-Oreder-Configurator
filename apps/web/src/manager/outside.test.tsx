import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EMPTY_EXTENSION, applyCatalogExtension, priceListDemo } from '@dafna/engine';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { mergeCatalog } from '../../server/catalog';
import { MoneyContext } from './money';
import type { CatalogDraft } from './model';
import { HardwareSection } from './HardwareSection';
import { MaterialsSection } from './MaterialsSection';
import { OutsideSection } from './OutsideSection';

afterEach(() => {
  cleanup();
  applyCatalogExtension(EMPTY_EXTENSION);
});

let now: CatalogDraft;
type PageName = 'goods' | 'fittings' | 'boards';
function Page({ money = true, page = 'goods' }: { money?: boolean; page?: PageName }) {
  const [list, edit] = useState({ ...priceListDemo, markupPct: 25, roundTo: 1000 });
  const [draft, setDraft] = useState<CatalogDraft>({ materials: [], hardware: [], goods: [] });
  now = draft;
  const props = { list, edit, draft, setDraft };
  return (
    <MoneyContext.Provider value={money}>
      {page === 'goods' && <OutsideSection {...props} />}
      {page === 'fittings' && <HardwareSection {...props} />}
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

describe('ADR-058 "Tashqi tovarlar"', () => {
  it('a fitting: its type is asked first, then where it stands; the server takes it', () => {
    render(<Page page="fittings" />);
    click('mgr-hw-manual');
    expect(screen.queryByTestId('out-brand')).toBeNull();
    type('out-type', 'foot');
    type('out-brand', 'Mahalliy');
    type('out-model', 'Nojka 20 mm');
    type('out-cost', '4000');
    click('out-slot-MODEST:foot_bingo_20');
    click('out-done');
    expect(screen.getByTestId('mgr-hw-new-row').textContent).toContain('MODEST');
    const r = saved();
    expect(r.links).toEqual([{ id: 'x_h1', kind: 'hardware', price: 4000 }]);
    expect(r.ext.collections!.MODEST!.hardware).toEqual({ foot_bingo_20: 'x_h1' });
  });

  it('taking an unsaved fitting out takes it out of the collection', () => {
    render(<Page page="fittings" />);
    click('mgr-hw-manual');
    type('out-type', 'handle');
    type('out-brand', 'A');
    type('out-model', 'B');
    click('out-slot-MODEST:handle_rim_160');
    click('out-done');
    fireEvent.click(screen.getByRole('button', { name: 'A B: olib tashlash' }));
    expect(now.hardware).toEqual([]);
    expect(saved().ext.collections?.MODEST?.hardware).toBeUndefined();
  });

  it('a castor says no collection has a place for it', () => {
    render(<Page page="fittings" />);
    click('mgr-hw-manual');
    type('out-type', 'castor');
    expect(screen.getByTestId('out-no-slot')).toBeTruthy();
  });

  it('a board joins the colours the collection has', () => {
    render(<Page page="boards" />);
    click('mgr-material-manual');
    type('out-name', 'Xitoy yong‘oq');
    type('out-cost', '300000');
    click('out-family-MODEST');
    click('out-done');
    const decors = saved().ext.collections!.MODEST!.decors!;
    expect(decors.length).toBeGreaterThan(2);
    expect(decors.at(-1)).toBe('x_m1');
  });

  it('a board that is not 16 mm LDSP is no collection colour, and is saved all the same', () => {
    render(<Page page="boards" />);
    click('mgr-material-manual');
    type('out-name', 'Qalin plita');
    click('out-family-MODEST');
    type('out-board-mm', '22');
    expect(screen.queryByTestId('out-family-MODEST')).toBeNull();
    click('out-done');
    const r = saved();
    expect(r.ext.materials[0]).toMatchObject({ name: 'Qalin plita', thicknessMm: 22 });
    expect(r.ext.collections?.MODEST?.decors).toBeUndefined();
  });

  it('dropping an unsaved board takes it out of the colours', () => {
    render(<Page page="boards" />);
    click('mgr-material-manual');
    type('out-name', 'X');
    click('out-family-MODEST');
    click('out-done');
    click('mgr-material-row-new-0');
    click('mgr-material-drop');
    expect(now.materials).toEqual([]);
    expect(saved().ext.collections!.MODEST!.decors).not.toContain('x_m1');
  });

  it('a finished good shows what the customer will pay; an assistant types no price', () => {
    render(<Page />);
    click('out-add');
    type('out-name', 'Ofis stuli');
    type('out-cost', '600000');
    expect(screen.getByTestId('out-customer').textContent).toContain('750 000');
    expect((screen.getByTestId('out-done') as HTMLButtonElement).disabled).toBe(true);
    click('out-family-MODEST');
    click('out-done');
    expect(saved().links).toEqual([{ id: 'x_g1', kind: 'goods', price: 600_000 }]);
    cleanup();
    render(<Page money={false} />);
    click('out-add');
    expect(screen.queryByTestId('out-cost')).toBeNull();
  });
});
