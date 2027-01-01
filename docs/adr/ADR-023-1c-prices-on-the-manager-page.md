# ADR-023: Dafna's 1C prices on the manager page (D-30)

- Status: accepted (D-30, 2026-11-24)
- Builds on: ADR-016 (live prices, manager page), ADR-017 (catalog extension), ADR-022 (hardware)

## Context

EMAN's developers gave Dafna access to 1C through the OData API at `api.eman.uz`. The access
has these limits:

- one base, `eman_materials`;
- one token, read-only (GET);
- only `Catalog_*`, `InformationRegister_*` and `AccumulationRegister_*`;
- 1500 requests per minute;
- no expiry and no IP restriction.

The base holds about 20 000 items. Dafna needs only some of them: laminate, chipboard and some
hardware. A live check (Master 18 mm hinge 11 599 so'm, Kronostar 16 mm chipboard 341 600 so'm
per sheet, both in UZS) matched the items of Dafna's stock report.

## Decision

- **Nothing is imported wholesale.** The manager links our items one by one. The existing
  "1C kodi" field (article) of every board, the edge band and every hardware item gets a
  **"1C"** button. It searches 1C by name words or the exact article, and a click puts the
  article into the field.
- **"1C narxlarini olish"** pulls the current price of every linked item into the fields:
  - hardware: per unit;
  - edge band: per metre;
  - boards: per sheet. A price per m² is turned into the sheet price with the board's sheet
    size.
  - UZS is taken as it is, and USD is converted with the price list's `usdRate`. Any other
    currency is left alone and reported.

  The manager checks the result and saves with "Saqlash" as before. The kiosk price is still
  computed only on the server.

- New Vercel Function **`POST /api/erp`** (`server/erp1c.ts`):
  - it needs the manager PIN and is rate limited;
  - it has two actions: `search` and `prices`;
  - for prices it batches the OData requests: articles → keys, then the price slice of price
    type `1b9d6aa5-…` (Dafna's retail type), free stock summed over the warehouses, and
    currency names;
  - a 1C error is answered as `erp_unavailable`, without 1C's own text.
- Configuration comes from the environment only:
  - **`EMAN_1C_TOKEN`** (secret, Vercel only);
  - optional `EMAN_1C_URL` and `EMAN_1C_PRICE_TYPE`.

  Without the token the button reports that 1C is not connected.

## Open

- Free stock is returned by the API but not shown on the page yet.
- Some 1C items are packs (e.g. "Retail … 20 Pcs"): the manager links the piece article.
- The token was shared in a chat. Dafna should ask EMAN for a new token, restricted to
  Vercel's addresses if possible.

## Update (D-31, 2026-11-24): the manager builds the kiosk catalogue from 1C

The founder asked for the whole 1C list to be available, with the manager marking which items
the kiosk shows.

- A new section **"1C katalogi"** browses all of `eman_materials` by item kind
  (`Catalog_ВидыНоменклатуры`: ЛДСП › Эггер ЛДСП › Эггер 16 мм, ЛМДФ, Кромка, …). It also has
  a search. Each row shows the 1C name, article, price and free stock. 1C's own item folders
  are almost flat (18 940 items at the top), so the item kind is the tree.
- **"Kioskga qo'shish"** opens a form prefilled from the 1C name: LDSP or MDF board, hinge or
  slide; thickness, brand, decor group and sheet size. The manager adds the colour and where
  the board is used.
  - The new entry goes into the catalog extension (ADR-017) as before, so it is append-only.
  - On save, the server links it to its 1C article and puts the 1C price (per sheet or per
    unit) into the price list under the new id. The article and price are not stored in the
    "Katalog" tab.
- "Kioskdan olish" hides an entry again; nothing is deleted.
- **1C is only read.** The token allows GET only, and the code sends nothing else. Nothing is
  ever written to 1C.
- **Pictures:** 1C has a picture field (`ФайлКартинки`), but it is empty for nearly every item
  (0 of 1000 chipboard items, 4 of 728 MDF, 0 hinges). The attached-files catalog is not
  published to OData either. Decor photos stay a manager upload (D-21).
- Server: `/api/erp` gains the actions `kinds` and `items`. 1C refuses `$expand` together
  with `$inlinecount`, so the item count is a request of its own.

## Update (D-32, D-33, 2026-11-24): search by section; mechanisms from 1C with customer info

- **Groups.** Each top 1C item kind belongs to one group:
  - material: ЛДСП, ЛМДФ, Кромка, Столешницы, …;
  - hardware: INFINITY (Hettich and other brands), Yechim (Samet, Camet, Mesan, Cebi, …),
    NUOMI, Опора;
  - other.

  The default comes from the kind's name. The manager changes it in "1C katalogi"; the choice
  is saved with the prices (sheet rows `erp_tur`).

- **Search by section.** The "1C" search beside a 1C code looks only in its section's group:
  - the Materials page searches materials;
  - a hinge row searches hinges, and a slide row slides (by the 1C kind path or the name).
- **«+ Yangi furnitura»** now starts in 1C:
  1. choose hinge or slide;
  2. search among hardware only (each result shows its price, stock and 1C kind);
  3. pick an item;
  4. set the brand (the brand group in the kiosk), the model, soft close and a **text for the
     customer**.

  On "Saqlash" the item is linked to its 1C article and priced from 1C. An item 1C does not
  have can still be added by hand.

- **Customer info.** An added mechanism carries `info` (up to 400 characters) and a `photoUrl`.
  Both are visual only and may change at any time. The photo is uploaded on the manager page
  with "Ma'lumot / rasm" (the decor-photo store), and both are kept in the Katalog tab
  (columns 15 and 16). The kiosk's hardware card shows them under the brand heading.
- Some 1C items are sets with price 0 (e.g. "Комплекты SENSYS"). For those, the manager links
  the piece article or types the price.

## Update (D-34, 2026-11-24): pictures from eman.uz

1C has almost no pictures, but EMAN's public shop (eman.uz) has them, and every shop product
shows the same 1C article.

- **Finding a picture.** `server/emanSite.ts` searches the shop by article
  (`/api/v1/product/search/?q=`). It opens up to five product pages (`/ru/product/<id>/`) and
  takes the image of the page whose "Артикул" is exactly that article. The search can also
  return the edge band of the same decor, which this check filters out. Results are cached for
  6 hours per warm instance.
- **Manager page.** "1C katalogi" and the "+ Yangi furnitura" search show the shop picture next
  to each item (`/api/erp` action `pictures`). In a live check of Egger 16 мм, 31 of 50 items
  had a picture.
- **Adding to the kiosk.** "eman.uz dagi rasmini olish" (on by default) copies the picture into
  our photo store (action `copyPicture`). The copy uses the Vercel Blob store when
  `BLOB_READ_WRITE_TOKEN` is set; the dev server uses a data URL. Only
  `https://eman.uz/media/…` images up to 3 MB are fetched.
  - For a board, the picture becomes its decor photo, taken as 1 m × 1 m. The manager can
    correct the scale in "Materiallar".
  - For a mechanism, it becomes its kiosk card photo.

  The kiosk and the 3D view never load from the shop directly.

- Read-only: only public shop pages are fetched, and nothing is sent to the shop.

## Update (D-35, 2026-11-24): demo items gone, the kiosk shows what came from 1C

The founder asked to remove the demo items everywhere. Items taken from 1C bring their price,
sheet size and thickness automatically.

- **Kiosk.** The engine's `kioskOptions(def)` and `kioskParams(template, params)` work per
  material parameter (corpus, door, top) and per brand parameter (hinges, slides):
  - Once the manager has added at least one visible entry that fits the parameter, the kiosk
    offers only the added entries.
  - A value the kiosk no longer offers (a template default, a ready-made model's decor) moves
    to the first offered one.
  - Until something is added, the built-in options stay, so the kiosk is never empty.

  The templates themselves are unchanged. Stored orders with a built-in decor or brand still
  regenerate (ADR-011).

- **Manager lists.**
  - "Materiallar" shows the added boards and the built-in back panel (HDF).
  - "Furnitura" shows the added mechanisms and the parts the products add by themselves:
    castors, lift frame, rail, rail holders.
  - The demo hinges and slides (Strax, Hettich, Samet, Camet) and the stock report's
    connectors and screws are no longer listed.
  - "+ Yangi material (1C dan)" opens "1C katalogi"; "Qo'lda qo'shish" stays for boards 1C
    does not have.

## Update (2026-12-01): the prices refresh by themselves every day (founder)

- A Vercel Cron (`apps/web/vercel.json`, 01:00 UTC = 06:00 Tashkent) calls `GET /api/erp` with the
  `CRON_SECRET` bearer (the same secret as the Telegram retry). It does what "1C narxlarini olish" +
  "Saqlash" do: every item linked to a 1C article takes its current 1C price (`src/manager/erpApply.ts`,
  shared with the page); a board also takes its sheet size from its 1C name ("4.57 кв" = 2500 × 1830,
  "5,796" = 2800 × 2070, "2800х2070").
- The list is saved with a report (`erpSync`: when, how many prices, the ids not found / without a price /
  not in so'm), kept in the "Narxlar" tab (row `1c_avto`) and shown on top of the manager page. A changed
  list gets the refresh's time as its version; an unchanged one keeps the manager's.
- 1C is only read. 1C not answering: the prices stay, the report says "1C javob bermadi". Nothing linked
  or no list saved yet: nothing happens. The log keeps counts only, never 1C's answer.

## Update (2026-12-23): twice a day (founder)

- The refresh runs at 01:00 and 08:00 UTC (06:00 and 13:00 Tashkent): before the shops open and after
  lunch. The times are our choice. Two entries in `apps/web/vercel.json`, because the Vercel Hobby plan
  allows one run a day per entry; it may start at any minute of that hour.
- An added hinge / slide (`x_h…`) takes its 1C price per piece; the refresh used to put it among the boards.

## Update (2026-12-30): 1C is searched on the page itself; "1C katalogi" is gone (founder)

"1C katalogini alohida qilmasdan, materiallarni o'zidan search qiladigan qilsak, furnituralar ham,
xizmatlar ham, 2 ta ish bo'lmasligi uchun."

- "Materiallar", "Furnitura" and "Xizmatlar" have one search box each. It looks in the page's list and,
  a moment after the last letter, in 1C. What 1C has stands under the list with its price and stock
  (`src/manager/ErpShelf.tsx`): "Qo'shish" puts it on the list, "Boriga ulash" links it to an item that
  is there already, and its price comes at once.
- Where it looks: boards, then edge bands (never all of 1C: films and facades of the same decor are no
  boards); fittings, then all of 1C; services, then all of 1C.
- What the separate page could do stays: the folders of 1C with their counts ("1C papkalari"), adding
  several at once, the eman.uz picture, the form of a board.
- **Services.** A job of "Xizmatlar" can be linked to a 1C service. Its price is taken only when the 1C
  unit is the one the job is counted in (m², metre, piece); counted another way, the link is dropped.
  The link refreshes twice a day like the others and is not shown to an assistant (ADR-031). A
  service of 1C is told by its folder or by how its name begins; not checked on the real 1C.

## Update (2026-12-30): off the list, and a photo for any fitting (founder)

- **Off the list.** "Ro'yxatdan chiqarish" on a board or an added fitting. Nothing is deleted: the entry
  stays in the "Katalog" tab (row `chiqarilgan`), so old orders open; it is offered neither in the
  configurator nor on /b2b and can be put back. What a collection offers, or a model or B2B's own
  furniture is made of, cannot leave; the card says where it is used. Two people at once: in use wins.
- **Photo.** A built-in fitting (handle, slide, hinge, foot) can have a photo too (row `furnitura_rasm`).
  It is optional. The configurator shows it at the mechanism; a handle, foot, castor or desk frame is
  listed there once it has one. /b2b shows it in the list of fittings.
- **Both pages.** A board added on "Materiallar" is now offered in B2B's own furniture as well (it was
  missed: added boards are in no catalog file).

## Update (2027-01-01): the boards without a sure price leave together (founder)

Founder: "shu materiallarni qoldiramiz, ya'ni narxi aniq materiallar bilan". "Materiallar" shows how many boards stand at a
trial price and are used nowhere, and takes them off the list at once (`TrialBoards.tsx`): the names first, one still
wanted is unticked. It is the same "off the list" as before: old orders open, each can be put back. A board a
collection is sold in, or a model or B2B's own furniture is made of, stays and says where; so does the HDF back.
