import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { priceListDemo } from '@dafna/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PriceAlerts } from './PriceAlerts';

afterEach(cleanup);

describe('ADR-045: what needs the manager before customers see a right price', () => {
  it('nothing jumped: nothing on the page', () => {
    const { container } = render(
      <PriceAlerts list={priceListDemo} held={[]} onAccept={() => {}} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('a 1C price that jumped is taken only by the button', () => {
    const onAccept = vi.fn();
    const held = { id: 'edge_band', from: 4000, to: 400 };
    render(<PriceAlerts list={priceListDemo} held={[held]} onAccept={onAccept} />);
    expect(screen.getByTestId('mgr-held').textContent).toContain('4 000 → 400 so');
    fireEvent.click(screen.getByRole('button', { name: 'Qabul qilish' }));
    expect(onAccept).toHaveBeenCalledWith([held]);
  });
});
