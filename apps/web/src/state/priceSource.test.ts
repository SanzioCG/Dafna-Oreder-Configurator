import { currentTemplate, generate } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { fetchQuote, pickQuote, type Quote } from './priceSource';

const quote = (total: number): Quote => ({
  total,
  currency: 'UZS',
  demo: false,
  priceListVersion: 'live',
});

describe("D-59 the price on screen is this configuration's", () => {
  const wardrobe = {
    key: 'wardrobe@0.16.0|{"width":1000}',
    product: 'wardrobe',
    quote: quote(3735000),
  };

  it('the answer for what is on screen is shown as it is', () => {
    expect(pickQuote(wardrobe, wardrobe.key, 'wardrobe')).toEqual(quote(3735000));
  });

  it("another product's price is never shown (the pedestal showed the wardrobe's)", () => {
    expect(pickQuote(wardrobe, 'pedestal@0.7.0|{}', 'pedestal')).toBeNull();
  });

  it('an earlier configuration of the same product is marked stale until the new answer', () => {
    expect(pickQuote(wardrobe, 'wardrobe@0.16.0|{"width":1200}', 'wardrobe')).toEqual({
      ...quote(3735000),
      stale: true,
    });
  });

  it('no answer (the server unreachable): no price', () => {
    expect(pickQuote({ ...wardrobe, quote: null }, wardrobe.key, 'wardrobe')).toBeNull();
  });
});

describe('ADR-045: an answer without a number', () => {
  const template = currentTemplate('modest-wardrobe')!;
  const input = { template, params: {}, result: generate(template, {}) };
  const answer = (body: unknown) =>
    fetchQuote(input, undefined, (async () => new Response(JSON.stringify(body))) as typeof fetch);

  it('is kept when the server says the price is not complete; anything else is no price', async () => {
    const base = { currency: 'UZS', demo: false, priceListVersion: 'live' };
    expect(await answer({ ...base, total: null, incomplete: true })).toMatchObject({ total: null });
    expect(await answer({ ...base, total: null })).toBeNull();
    expect(await answer({ ...base, total: '5' })).toBeNull();
  });
});
