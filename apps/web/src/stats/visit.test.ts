import { describe, expect, it } from 'vitest';
import { VisitTracker, newVisitId } from './visit';

const INFO = { channel: 'site', device: 'mobile', lang: 'uz' } as const;

function tracker() {
  let t = 0;
  const v = new VisitTracker('abcdefgh1234', () => t);
  return { v, at: (s: number) => (t = s * 1000) };
}

describe('VisitTracker', () => {
  it('records the screens in order with the seconds on each', () => {
    const { v, at } = tracker();
    v.enter('products');
    at(5);
    v.enter('size');
    at(35);
    v.enter('color');
    at(40);
    v.enter('size');
    at(50);
    const body = JSON.parse(v.report(INFO)!);
    expect(body.path).toEqual([
      ['products', 5],
      ['size', 30],
      ['color', 5],
      ['size', 10],
    ]);
    expect(body.seq).toBe(1);
    expect(body.done).toBe(false);
  });

  it('a hidden tab stops the clock; the stay continues afterwards', () => {
    const { v, at } = tracker();
    v.enter('size');
    at(10);
    v.pause();
    at(1000);
    v.resume();
    at(1005);
    expect(JSON.parse(v.report(INFO)!).path).toEqual([['size', 15]]);
  });

  it('sends nothing new when nothing changed; seq grows with each beacon', () => {
    const { v, at } = tracker();
    v.enter('size');
    at(3);
    expect(JSON.parse(v.report(INFO)!).seq).toBe(1);
    expect(v.report(INFO)).toBeNull();
    v.help();
    v.markInvalid();
    v.addedToCart();
    v.enter('submitted');
    const b = JSON.parse(v.report({ ...INFO, product: 'desk', model: 'modest-desk' })!);
    expect(b).toMatchObject({ seq: 2, helps: 1, cart: 1, invalid: ['size'], done: true });
    expect(b.product).toBe('desk');
    expect(b.steps).toBeUndefined();
    v.enter('size');
    const steps = ['size', 'interior', 'color', 'review'] as const;
    expect(JSON.parse(v.report({ ...INFO, steps: [...steps] })!).steps).toEqual(steps);
  });

  it('carries nothing personal', () => {
    const { v } = tracker();
    v.enter('contact');
    const keys = Object.keys(JSON.parse(v.report(INFO)!)).sort();
    expect(keys).toEqual(
      [
        'cart',
        'channel',
        'device',
        'done',
        'helps',
        'invalid',
        'lang',
        'path',
        'seq',
        'sid',
        'v',
      ].sort(),
    );
  });

  it('a random id of the shape the server takes', () => {
    expect(newVisitId()).toMatch(/^[a-z0-9]{12}$/);
  });
});
