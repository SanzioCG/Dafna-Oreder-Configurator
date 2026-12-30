/**
 * ADR-058: the finished goods of an order in the sheet's cell "Qo'shimcha tovarlar", one per line, as
 * the office reads them: "Ofis stuli CH-12 × 4 = 3 000 000 so'm". Written on the server, read back
 * by the message, the manager page and a Telegram retry.
 */
export interface GoodsLine {
  name: string;
  quantity: number;
  /** so'm, the pieces together; null = no price yet */
  sum: number | null;
}

const NO_PRICE = "narxi yo'q";
const money = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export const goodsText = (lines: GoodsLine[]) =>
  lines
    .map((l) => `${l.name} × ${l.quantity} = ${l.sum === null ? NO_PRICE : `${money(l.sum)} so'm`}`)
    .join('\n');

/** a line changed by hand in the sheet still shows: as a name, one piece, no sum */
export const readGoods = (cell: string | undefined): GoodsLine[] =>
  (cell ?? '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(.+) × (\d+)(?: = (?:([\d\s]+) so'm|.*))?$/.exec(line);
      if (!m) return { name: line, quantity: 1, sum: null };
      return {
        name: m[1]!,
        quantity: Number(m[2]),
        sum: m[3] ? Number(m[3].replace(/\s/g, '')) : null,
      };
    });

/** ADR-031: for staff who see no money */
export const goodsWithoutMoney = (cell: string) =>
  readGoods(cell)
    .map((l) => `${l.name} × ${l.quantity}`)
    .join('\n');
