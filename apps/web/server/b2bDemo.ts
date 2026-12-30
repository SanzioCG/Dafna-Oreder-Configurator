import { b2bHardware, catalogExtension, type PriceList, type PriceService } from '@dafna/engine';

/**
 * ADR-056: made-up figures, so'm, for what has no price yet. They stand in the answers of
 * /b2b?namoyish=1 only and are never written anywhere; no one at Dafna gave them.
 */
const WORK: Record<PriceService['basis'], number> = {
  m2: 15_000,
  edge_m: 3_000,
  product: 40_000,
  pct: 5,
  manual_m: 0,
};
const PART = { m: 30_000, pcs: 20_000 };
const GOODS = 500_000;
const MARKUP_PCT = 25;
const USD_RATE = 12_900;

/** The office's list with its gaps filled. All of it is a trial (`demo`), the real prices too. */
export function demoPrices(list: PriceList): PriceList {
  const hardware = { ...list.hardware };
  for (const h of b2bHardware.items)
    if (!(hardware[h.id]! > 0)) hardware[h.id] = h.unit === 'm' ? PART.m : PART.pcs;
  for (const g of catalogExtension().goods ?? [])
    if (!(hardware[g.id]! > 0)) hardware[g.id] = GOODS;
  return {
    ...list,
    demo: true,
    b2bMarkupPct: list.b2bMarkupPct ?? MARKUP_PCT,
    usdRate: list.usdRate ?? USD_RATE,
    hardware,
    services: list.services?.map((s) => (s.price > 0 ? s : { ...s, price: WORK[s.basis] })),
  };
}
