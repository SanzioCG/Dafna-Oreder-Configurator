import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ColourGrid, type Colour } from './ColourGrid';

afterEach(cleanup);
const colour = (id: string, name: string, more = ''): Colour => ({
  id,
  name,
  more,
  background: '#ccc',
});
const all = [
  colour('sonoma', 'Дуб Сонома', '16 mm, 3025 PR'),
  colour('grey', 'Дуб серый', '16 mm, K002 PW'),
  colour('white', 'Белый шагрень', '16 mm'),
  colour('dark', 'Антрацит серый', 'U963 ST9'),
];
const show = (colours: Colour[], onPick = vi.fn()) => {
  render(
    <ColourGrid
      groups={[{ key: 'all', colours }]}
      value="white"
      label="Rang"
      words={{ find: 'Izlash', none: "Yo'q" }}
      onPick={onPick}
    />,
  );
  return onPick;
};
const names = () => screen.queryAllByRole('radio').map((b) => b.dataset['material']);
const find = (value: string) =>
  fireEvent.change(screen.getByTestId('colour-q'), { target: { value } });

describe('ADR-055 the one colour picker', () => {
  it('finds by name in either alphabet and by code; the names stay as they are', () => {
    show(all);
    find('dub');
    expect(names()).toEqual(['sonoma', 'grey']);
    find('Дуб сер');
    expect(names()).toEqual(['grey']);
    find('u963');
    expect(names()).toEqual(['dark']);
    expect(screen.getByRole('radio').textContent).toContain('Антрацит серый');
    find('qizil');
    expect(names()).toEqual([]);
    expect(screen.getByRole('status').textContent).toBe("Yo'q");
  });

  it('Enter takes the only one found, never one of several', () => {
    const onPick = show(all);
    find('dub');
    fireEvent.keyDown(screen.getByTestId('colour-q'), { key: 'Enter' });
    expect(onPick).not.toHaveBeenCalled();
    find('sonoma');
    fireEvent.keyDown(screen.getByTestId('colour-q'), { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('sonoma');
  });

  it('tells which one is on; a few colours need no search', () => {
    show(all.slice(0, 3));
    expect(screen.queryByTestId('colour-q')).toBeNull();
    expect(
      screen
        .getAllByRole('radio')
        .filter((b) => b.getAttribute('aria-checked') === 'true')
        .map((b) => b.dataset['material']),
    ).toEqual(['white']);
  });
});
