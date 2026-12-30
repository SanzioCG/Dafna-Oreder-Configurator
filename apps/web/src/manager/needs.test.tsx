import { priceListDemo, type PriceList } from '@dafna/engine';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Readiness } from './Readiness';
import { MoneyContext } from './money';
import { confirmPrice, isReal, pricedParts, sourceOfPart } from './realPrices';
import { needsBySection, readiness } from './needs';
import { ServicesSection } from './ServicesSection';
import { ErpContext } from './erp';
import { toServiceModel } from './model';

afterEach(cleanup);
const none = { offList: [], materials: [] };
const service = (id: string, price: number) => ({
  id,
  name: id,
  basis: 'm2' as const,
  products: [],
  price,
});
/** as a new office finds it: the demo figures, nothing typed */
const empty: PriceList = {
  ...priceListDemo,
  demo: false,
  boardSheets: {},
  laborPerM2: 0,
  assembly: {},
  services: [service('s_labor', 35_000), service('s_edge', 0)],
};
/** everything typed on /manager, the fittings at the very figures of the demo list */
function filled(): PriceList {
  let list: PriceList = {
    ...empty,
    b2bMarkupPct: 30,
    offerInfo: { phone: '+998 00 000 00 00' },
    services: [service('s_labor', 35_000), service('s_edge', 2_000)],
    hardware: { ...empty.hardware },
    boardSheets: {},
  };
  for (const p of pricedParts()) {
    if (p.kind === 'board')
      list.boardSheets![p.id] = { price: 500_000, lengthMm: 2800, widthMm: 2070 };
    else if (p.kind === 'hardware') list.hardware[p.id] ||= 10_000;
  }
  for (const p of pricedParts())
    if (!isReal(sourceOfPart(p, list)))
      list = confirmPrice(list, p.id, p.kind === 'edge' ? list.edgePerM : list.hardware[p.id]!);
  return confirmPrice(list, 's_labor', 35_000);
}

describe('ADR-060: what is left to enter', () => {
  it('nothing typed: every kind is named, with its page', () => {
    const needs = readiness(empty, none, true);
    const ids = needs.map((n) => n.id);
    expect(ids).toEqual([
      'boards',
      'edge',
      'hardware',
      'work-none',
      'work-trial',
      'b2b-markup',
      'b2b-hardware-none',
      'b2b-hardware',
      'b2b-boards',
      'offer-info',
    ]);
    expect(needsBySection(needs).services).toBe(2);
    expect(needsBySection(needs).profit).toBe(2);
  });

  it('a real price may equal the trial figure; all typed: nothing is left', () => {
    expect(readiness(filled(), none, true)).toEqual([]);
    // it was confirmed for that price only
    const later = { ...filled(), edgePerM: priceListDemo.edgePerM, confirmed: { edge_band: 1 } };
    expect(readiness(later, none, true).map((n) => n.id)).toContain('edge');
  });

  it('an assistant is told of no work and no percent', () => {
    const ids = readiness(empty, none, false).map((n) => n.id);
    expect(ids.some((id) => /work|markup|offer/.test(id))).toBe(false);
    expect(ids).toContain('boards');
  });

  it('a jumped price and a silent 1C item are named once, as what they are', () => {
    const list: PriceList = {
      ...filled(),
      erpCodes: { hdf_white_3: 'A1', ldsp_kashemir_5981_16: 'A2' },
      erpSync: {
        at: '',
        updated: 0,
        notFound: ['hdf_white_3'],
        noPrice: [],
        currency: [],
        held: [{ id: 'ldsp_kashemir_5981_16', from: 1, to: 2 }],
      },
    };
    expect(readiness(list, none, true).map((n) => [n.id, n.names.length])).toEqual([
      ['held', 1],
      ['silent-boards', 1],
    ]);
  });

  it('a job taken off a saved list stays off', () => {
    const ids = (l: PriceList) => toServiceModel(l).services!.map((s) => s.id);
    expect(ids(empty)).toEqual(['s_labor', 's_edge']);
    expect(ids({ ...empty, demo: true })).toContain('s_rover');
  });

  it('the card leads to the page; with nothing left it says so', () => {
    const open = vi.fn();
    const { rerender } = render(<Readiness needs={readiness(empty, none, true)} open={open} />);
    expect(screen.queryByTestId('mgr-need-work-none')).toBeNull();
    fireEvent.click(screen.getByTestId('mgr-ready-all'));
    const row = screen.getByTestId('mgr-need-work-none');
    expect(row.textContent).toContain('s_edge');
    fireEvent.click(row.querySelector('button')!);
    expect(open).toHaveBeenCalledWith('services');
    rerender(<Readiness needs={[]} open={open} />);
    expect(screen.getByTestId('mgr-ready').textContent).toContain('Narxlar tayyor');
  });

  it('"Narx to\'g\'ri" on Xizmatlar', () => {
    const edit = vi.fn();
    render(
      <ErpContext.Provider value={null}>
        <MoneyContext.Provider value={true}>
          <ServicesSection list={empty} edit={edit} draft={none as never} setDraft={() => {}} />
        </MoneyContext.Provider>
      </ErpContext.Provider>,
    );
    fireEvent.click(screen.getByTestId('mgr-confirm-s_labor'));
    expect(edit.mock.calls[0]![0].confirmed).toEqual({ s_labor: 35_000 });
  });
});
