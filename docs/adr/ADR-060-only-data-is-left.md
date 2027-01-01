# ADR-060: only data is left to enter

Date: 2026-12-30. Status: accepted (founder's goal), release waits for the founder's yes.

## Context

Founder, 2026-12-30: the software must be ready so that linking the materials and entering the fittings on
`/manager` is all that is left, and everything then calculates right, on the site and on `/b2b`.

A run over every model, colour and size showed that every part has a place on `/manager`. What still
needed a developer:

- `DEMO_BOARD_TOTALS` (ADR-045 update 3) had to be switched off by hand once the boards are linked;
- a real price that equals the trial figure (cutting 35 000, edge band 3 500) stayed "sinov" for ever;
- 1C's dollar prices were turned at 12 900, a guess with no field;
- the B2B offer had no place for Dafna's phone, address and terms;
- a job deleted on "Xizmatlar" (Rover) came back at 0 with the next load, and a job at 0 keeps every B2B
  offer from having a price;
- nothing said in one place what is missing and what that does.

## Decision

1. **The safeguard comes back by itself, board by board** (`countedAtDemo`, `orderPrice.ts`; replaces the
   constant). A built-in board nobody ever priced is counted at the demo price of its kind. One that was
   priced and has no price now, or one the staff added, gives no total: "Narxni menejer aytadi".
2. **"Narx to'g'ri"** beside the "sinov" mark (only those who see money): `PriceList.confirmed[id] = price`,
   sheet rows `tasdiqlangan`. It holds for that price only: another price has to speak for itself.
3. **The dollar's rate** is typed on "Foyda va narx" (`usdRate`, sheet row `usd_kurs`). Empty = no dollar
   price is taken; the demo list's 12 900 is no longer used for 1C.
4. **The lines under the B2B offer** (`offerInfo`: phone, address, payment, delivery, note; sheet rows
   `taklif`) are typed there too. A paper given out keeps the lines it had. Empty ones are left out. No
   validity and no lead time: the founder said deadlines are not ours.
5. **A deleted job stays deleted** once the list was saved (`toServiceModel`).
6. **"Bosh sahifa" lists what is left** (`needs.ts`, `Readiness.tsx`): what, by name, what its absence
   does, and a button to its page; the menu shows the counts. What the site needs comes first, B2B's own
   after it. An assistant sees no work and no percent (ADR-031). The same lists on top of the
   catalogue pages are gone; a 1C price that jumped is still asked about there.
7. `src/manager/onlyData.test.ts` holds the finish line: everything typed, at the trial list's own figures,
   confirmed, through the sheet and back; then every model, colour and the ends of its sizes, and B2B's own
   furniture in every board, has a whole price with no trial part.

## Consequences

- No code change is needed when the boards are linked. A new collection or a new kind of part still is one.
- The live list has no dollar rate yet: an item priced in dollars is refused with a word on where to type it.
  All links made so far are in so'm.

## Update 2027-01-01: a trial price for what nobody has a price of

Founder: "give trial prices here, where the material is unclear". Until now an added part without a price left the customer
without a total.

- A new fitting or board saved without a price and without a 1C item gets a trial one (`trialFitting`: the demo list's middle
  one of its type; `trialBoard`: the demo list's m² price of its thickness and kind, by its sheet). The server
  computes it, so an assistant's entry gets one too. One taken from 1C whose price could not be used waits for 1C, as before.
- "Furnitura" and "Materiallar" have a button that gives one to everything that stands at 0, B2B's own parts too.
- `PriceList.trial[id]` (rows `sinov_narxi`) remembers the figure. While the list holds that very figure it is a trial price:
  the "sinov" mark, "Narx to'g'ri", the list on "Bosh sahifa" and the trial share of a cost treat it as any other. Another price,
  typed or from 1C, or the same one confirmed, ends it. 1C's first price is not compared with it (ADR-045's 30 %).
- So a customer may see a total that rests on a trial price, as with the boards that are not linked yet.
- Work, percents and finished goods get none: those are the manager's to enter.
