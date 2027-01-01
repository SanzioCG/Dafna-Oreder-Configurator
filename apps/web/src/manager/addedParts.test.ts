import { EMPTY_EXTENSION, applyCatalogExtension, priceListDemo } from '@dafna/engine';
import { afterEach, expect, it } from 'vitest';
import { readiness } from './needs';
import { giveTrial, pricedParts } from './realPrices';

afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

it('ADR-060 update: an added fitting in use waits for its real price, its trial one is of its type', () => {
  const handle = {
    ...{ id: 'x_h1', kind: 'handle' as const, brandKey: 'x_h1', brand: 'Xitoy', model: 'Oq' },
    ...{ softClose: false, visible: true },
  };
  applyCatalogExtension({
    ...EMPTY_EXTENSION,
    hardware: [handle],
    collections: { MODEST: { hardware: { handle_rim_160: 'x_h1' } } },
  });
  const part = pricedParts().find((p) => p.id === 'x_h1')!;
  expect(part).toEqual({ id: 'x_h1', kind: 'hardware' });
  const list = giveTrial({ ...priceListDemo, demo: false }, [part]);
  expect(list.hardware.x_h1).toBe(15_000);
  const waits = (l: typeof list) =>
    readiness(l, { materials: [] }, true).some((n) => n.names.includes('Xitoy Oq'));
  expect(waits(list)).toBe(true);
  expect(waits({ ...list, hardware: { ...list.hardware, x_h1: 18_000 } })).toBe(false);
});
