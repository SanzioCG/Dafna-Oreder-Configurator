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
