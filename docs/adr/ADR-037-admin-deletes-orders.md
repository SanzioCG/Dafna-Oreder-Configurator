# ADR-037: The admin deletes an application

- Status: accepted (2026-12-17)
- Builds on: D-47 (the Google Sheet "Arizalar" is the store of applications), ADR-031 (roles),
  ADR-029 (a change checks the row is still the same application)

## Context

The first real order arrived. "Arizalar" and the manager page's "Buyurtmalar" are full of test
applications from the launch weeks. The founder (2026-12-17): the admin must be able to delete
applications on the manager page ("adminda buyurtmalarni o'chirish iloji ham bo'lsin", "faqat
adminda").

## Decision

- `POST /api/orders {ref, id, delete: true}` -> `{deleted: id}`: deletes the application's whole
  row of "Arizalar" (Sheets `deleteDimension`; the rows below move up one).
- Only the `admin` role. Managers, assistants and operators get `403 forbidden_delete`; the
  button is not shown to them.
- As every manager-page change (ADR-029), the row number must still hold that ID, or `409
row_moved` and nothing is deleted: a wrong row is never removed.
- The drawer of an application shows "Arizani o'chirish" to the admin; it asks once more,
  naming the ID and the customer, before anything is sent. After a delete the list is loaded
  again (the row numbers below it changed).
- Any status may be deleted (test orders were also "given to production" while testing).
- Nothing is deleted automatically, and there is no bulk delete: one application at a time.
- The server logs `order_deleted` with the ID and the admin's login, never contact data.

## Consequences

- A deleted application is gone from the page, the sheet and its counts. It can still be
  brought back by hand from the Google Sheet's version history (File -> Version history).
- Funnel statistics (ADR-032, the "Statistika" sheet) are separate and do not change.
- `LeadStore` gains `deleteRow(ref)` (sheet and in-memory store).

## Update (2026-12-17): the Google Sheet's link only for the admin

The founder: "google shietga otish imkonini qoldirish kerakmas admindan boshqa, bu xavfli".
`GET /api/orders` gives `sheetUrl` to the admin role only (before: admin and managers, ADR-031),
so "Google Sheetda ochish" is shown to the admin alone. In the sheet anyone could change or
delete rows by hand. This hides the link only: who may open the sheet itself is set by the
sheet's sharing in Google Drive.
