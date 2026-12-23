# ADR-031: A manager without money (role "assistant"), and no prices for operators

- Status: accepted (2026-12-11)
- Builds on: ADR-024 (staff sign-in; D-54 roles admin / manager / operator), ADR-016 (the price
  is computed on the server), ADR-030 (saves against the version read)

## Context

Founder, 2026-12-11: "staff get roles that limit what they see: someone sees the money, someone
does not; for someone only the order itself is enough." Clarified: "money" means the prices,
the services and the percentages (profit %). The manager keeps seeing everything as today; one
role needs only the orders; another sees everything except prices and services. The founder is
the super admin and the only one who gives logins, passwords and roles.

Before this, D-54 had three roles. The operator already saw only the applications given to them,
but still saw each application's price; a manager saw all money.

## Decision

Four roles (column "rol" of "Xodimlar"; only the admin adds or changes them, as before):

| Role              | Label             | Applications               | Catalogue (Kolleksiyalar, 1C, Materiallar, Furnitura) | Xizmatlar, Foyda va narx | Prices / money   |
| ----------------- | ----------------- | -------------------------- | ----------------------------------------------------- | ------------------------ | ---------------- |
| `admin`           | Admin             | all                        | yes                                                   | yes                      | yes (+ Xodimlar) |
| `manager`         | Menejer           | all, gives them out        | yes                                                   | yes                      | yes              |
| `assistant` (new) | Menejer (narxsiz) | all, gives them out        | yes, without prices                                   | no                       | **no**           |
| `operator`        | Operator          | all (never gives them out) | no                                                    | no                       | **no** (new)     |

"Money" = the price of an application (and the price the customer first saw), the price list
("Narxlar": board sheet prices, per-m² prices, edge band, hardware, labour, assembly), the
services, the profit %, the USD rate, 1C prices and the quote's cost breakdown.

**Enforced on the server**, not only hidden on the page (`seesMoney` / `worksCatalogue` in
`server/staffAuth.ts`):

- `GET /api/orders` and every answer of `POST /api/orders` (change, product edit, its preview,
  revert): for an assistant or operator `price` is `null`, `priceList` is `''`, and so in
  `original`.
- `GET /api/manager` (and its 409 / save answers): an assistant gets the price list with the
  same shape but every amount 0, no services, no USD rate, profit % 0 (`listWithoutMoney`). What is
  not money stays: 1C articles and groups, sheet sizes, waste factor, billing mode, last 1C sync.
- `PUT /api/manager` by an assistant: only what is not money is taken from the request (1C
  articles, 1C groups, the sheet size of an already priced board); every amount, the services
  and the profit % stay as stored, whatever the request says (`assistantSave`). A new 1C item an
  assistant adds brings no price: the manager prices it. The catalogue (materials, hardware,
  decor photos, collections) is saved as for a manager.
- `POST /api/erp`: an assistant gets names, units and stock, `price` / `currency` = `null`.
- `POST /api/quote`: the cost breakdown only for the admin and managers.
- An assistant can be chosen as "Mas'ul" like a manager or an operator.
- Founder, 2026-12-11 ("hamma buyurtmani boshqaradi"): an **operator works on every
  application** (status, note, product change, order PDF), no longer only those given to them;
  an operator still never gives one out ("Mas'ul") and gets no staff list. The Google Sheet link
  (it holds the prices) only for the admin and managers.

The page hides the empty price fields and columns (`MoneyContext`), the "Xizmatlar" and
"Foyda va narx" sections and the "1C narxlarini olish" button for an assistant, and the price
column / facts of the orders for an assistant or operator.

## Consequences

- No new sheet column and no migration: existing staff keep their roles; the admin moves a
  person to "Menejer (narxsiz)" on the "Xodimlar" page.
- Operators lose the price they saw in their applications (intended: "only the order itself"),
  and see every application instead of only those given to them.
- The built-in hardware catalogue's USD cost (`costUsd`, part of the public engine bundle) is only
  hidden on the page, not secret; it is a reference cost, not Dafna's price list.
- Still open: a finer per-person switch (e.g. an operator who may see prices), if asked.

## Update 2026-12-23: an assistant sees what the parts cost

The constructors link the site's boards to 1C with this role. Founder (decision card): "narxini ko'rsin, foizni
yo'q" - an assistant sees the prices of boards, edge band and hardware and takes them from 1C; the profit %, the
services, work and assembly prices, and the price of an application stay closed.

- `GET /api/manager`: `listForAssistant` leaves out only services and zeroes labour, assembly and profit %.
  `POST /api/erp` answers with prices. Orders and the quote's breakdown are as before (`seesMoney`).
- **An assistant still types no amount.** Price fields are read-only on the page, and the server ignores the
  amounts of the request. For the parts they linked anew or pulled with "1C narxlarini olish" the server asks 1C
  itself on "Saqlash" (`pricesFromErp`, at most 8 s); 1C silent = the link is saved and the twice-a-day refresh
  brings the price. A price that jumped (ADR-045) waits for the manager: an assistant sees it, cannot accept it.
- The hardware's reference cost in USD ("Tannarx, $") stays hidden from an assistant.
