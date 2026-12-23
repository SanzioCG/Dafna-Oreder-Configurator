import { priceListDemo, type PriceList } from '@dafna/engine';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PriceAlerts, demoHardware, unpricedBoards } from './PriceAlerts';

afterEach(cleanup);

/** every board and hardware item of the site priced by the office */
function complete(): PriceList {
  const list: PriceList = { ...priceListDemo, demo: false, boardSheets: {} };
  for (const id of unpricedBoards(list))
    list.boardSheets![id] = { price: 500_000, lengthMm: 2800, widthMm: 2070 };
  list.hardware = { ...list.hardware };
  for (const id of demoHardware(list)) list.hardware[id]! += 100;
  return list;
}

describe('ADR-045: what needs the manager before customers see a right price', () => {
  it('everything priced: nothing on the page', () => {
    const { container } = render(<PriceAlerts list={complete()} held={[]} onAccept={() => {}} />);
    expect(container.innerHTML).toBe('');
  });

  it('names a board without a price and hardware still at the demo price', () => {
    const list = complete();
    delete list.boardSheets!.hdf_white_3;
    list.hardware.handle_rim_160 = priceListDemo.hardware.handle_rim_160!;
    expect(unpricedBoards(list)).toEqual(['hdf_white_3']);
    expect(demoHardware(list)).toEqual(['handle_rim_160']);
    // linked to 1C: its price is the office's, whatever the number
    expect(demoHardware({ ...list, erpCodes: { handle_rim_160: 'FR014' } })).toEqual([]);
    render(<PriceAlerts list={list} held={[]} onAccept={() => {}} />);
    expect(screen.getByTestId('mgr-unpriced').textContent).toContain('Narxni menejer aytadi');
    expect(screen.getByTestId('mgr-demo-hw')).toBeTruthy();
  });

  it('a 1C price that jumped is taken only by the button', () => {
    const onAccept = vi.fn();
    const held = { id: 'edge_band', from: 4000, to: 400 };
    render(<PriceAlerts list={complete()} held={[held]} onAccept={onAccept} />);
    expect(screen.getByTestId('mgr-held').textContent).toContain('4 000 → 400 so');
    fireEvent.click(screen.getByRole('button', { name: 'Qabul qilish' }));
    expect(onAccept).toHaveBeenCalledWith([held]);
  });
});
