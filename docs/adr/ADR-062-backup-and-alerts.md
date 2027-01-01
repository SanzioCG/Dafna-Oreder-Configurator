# ADR-062: A nightly copy of the data, and the site says when it is broken

- Status: proposed (production audit of 2026-12-30)
- Date: 2026-12-30

## Context

Applications, prices, the catalogue and the staff list live in one Google spreadsheet; its own version
history was the only way back. A fault was seen only by a customer: Vercel keeps the log for an hour.

## Decision

- **Backup.** Every night (01:00 Tashkent) each tab, without "Statistika", is copied into a second
  spreadsheet as "Arizalar 2026-12-31" (`server/backup.ts`). The rows are counted in the copy. The
  newest 14 days stay; old ones are removed only after a good copy. The original is only read. Off until
  `BACKUP_SHEET_ID` is set: where customers' data is copied is the founder's decision.
- **Alerts.** `serverLog` prints every event and tells the few that matter to Telegram in plain words:
  prices, catalogue or B2B failing three times in ten minutes; a nightly job at once; each at most once
  an hour per server instance. Production only. `TELEGRAM_ALERT_CHAT_ID`, else the sales chat.
- **From outside.** A site that is down cannot tell. `.github/workflows/watch.yml` asks the page and
  `/api/health` every hour of the day, three times before it believes a fault, then opens a GitHub issue
  for the owner (an e-mail) and closes it when the site is back.

## Consequences

- The copy is with the same Google account: it helps against deleted or spoiled data, not against losing
  the account. It holds customers' phones and the staff's password hashes: share it with nobody.
- To restore: open the copy, the tab's menu, "Copy to", the working spreadsheet; rename the damaged tab,
  then give the copy its name without the date; the site puts its look on again. To be tried once on a spare spreadsheet.
- After `BACKUP_SHEET_ID` is set, run the job once by hand (Vercel, Cron Jobs, Run) to see that it can
  write. A spreadsheet without any copy yet is no fault (update 2026-12-30: it was told as "no copy for
  two days"). So nobody is told if the job never starts at all before the first copy.
- `/api/health` is public; it names the failing part only, and asks Google at most once a minute.
- The Hobby plan allows 12 Functions: this is the 12th.

## Update 2027-01-02 (the second night failed)

The first night copied all tabs with Google's `sheets.copyTo`; on the second night Google refused the
first tab with a 400, and its reason was not logged. Not proven why (suspected: a formatted tab copied a
second time into the same spreadsheet). The job no longer uses it: the cells are read, written into a
new tab, read back and compared, and only then the tab gets its name. The copy has the data without the
look. A failed night is tried again at 06:30 Tashkent, and Google's reason is logged.
