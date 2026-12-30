# ADR-030: A save never silently undoes another one (Narxlar, Katalog, Xodimlar)

- Status: accepted (2026-12-10)
- Builds on: ADR-028 (one-request tab writes; this item was left open there), D-19 / D-20
  (price list and catalog on the manager page), D-38 (staff), founder 2026-12-01 (the daily
  1C cron)

## Context

The office's tabs are written whole (read the tab, write every row). Three writers can overlap:

- The 1C cron reads "Narxlar", waits for 1C (seconds), then writes the list back with the new
  prices. A manager who saved in between lost the change.
- A manager page writes the whole list it loaded, maybe hours ago: it undid the 1C prices (or a
  colleague's save) that came after.
- "Xodimlar" changes are made on a list cached up to 30 s per server instance: an account added
  on one instance could be dropped by a change on another.

Google Sheets has no compare-and-set.

## Decision

- **A version per tab.** `SheetTab.readVersioned()` gives the rows and a hash of them;
  `write(rows, expectVersion)` reads the tab again right before its one PUT and throws
  `TabConflict` (nothing written) when the hash differs. The memory stores do the same.
- **1C cron.** It applies the 1C prices to the list as it is when it saves, against that
  version. On a conflict it reads the list again and re-applies the same 1C answer once; a
  second conflict ends the run with an error (nothing written; the next day's run catches up).
- **Manager page.** GET `/api/manager` reads the tab itself (not the cache) and returns
  `version`; PUT sends it back. A changed tab answers 409 `conflict` with the current list and
  version, and nothing is written. The page keeps the manager's edits and says so: refresh and
  re-enter, or press "Saqlash" again to knowingly write over (the page now holds the new
  version). A page without a version (opened before this release) saves as before.
- **Catalog.** Merged (append-only) into the tab's current content and saved against that
  version, one more merge on a conflict.
- **Staff.** `CachedStaff` keeps the version it read; a save names it and drops the cache. A
  stale one answers 409 `conflict` ("Qayta urinib ko'ring"); the next try reads the tab.

## Consequences

- A save reads the tab once more (before the write), plus one read for the new version after a
  manager save. Sheets requests per save: about 3 instead of 2.
- A small window stays between that last read and the PUT (milliseconds, not the seconds of a 1C
  call or the hours of an open page).
- A manager can still overwrite on purpose (the second "Saqlash"), but never without being told.

## Update 2026-12-23: what one person saves reaches everyone (founder)

Everything saved on `/manager` was already stored centrally (the Google Sheet); a browser keeps only its
theme and the kiosk flag. But an open page kept showing what it had loaded. Now:

- **The version names both tabs** (`<Narxlar>.<Katalog>`): a page with older collections or photos can no
  longer undo newer ones. The page is always given the tabs themselves, not a server's 60 s cache.
- **An open `/manager` page asks once a minute** and when the person comes back to the tab
  (`useFresh.ts`; the request limit is 200 per IP per 10 minutes). Nothing unsaved: the new state is shown.
  Unsaved edits: they stay and a note says someone else saved. "Buyurtmalar" is kept fresh the same way.
- **A save after someone else's is merged** (`sharedEdit.ts`): from the state both started from, each keeps
  what they changed, and it is saved at once. Only a value both changed differently stops the save: the page
  names it, keeps mine, and the next "Saqlash" writes it. This replaces "refresh and re-enter".
- **The site and the kiosks** ask for the catalogue again every five minutes while they stand on the start
  screen; a configuration in progress is never changed. Prices were always taken from the server.
- Prices are checked before the catalogue is written, so a wrong price leaves nothing half saved.

## Update 2026-12-30: the catalogue goes back when the prices cannot be written

A save writes "Katalog" first, then "Narxlar". When the second write failed, a board or hinge just taken from 1C stayed in the
catalogue without its link and price; a hinge was then added a second time by the next "Saqlash". Now the catalogue is put
back (`putBack` in `server/prices.ts`), unless a colleague has changed it since. If Google is silent for that write too, the
page still joins the two halves of a board as before (`dropAlreadyAdded`).
