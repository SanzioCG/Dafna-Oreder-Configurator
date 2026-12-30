/**
 * Vercel Function entry: GET /api/health (public: is the site able to work) and
 * the same address with the CRON_SECRET bearer (Vercel Cron, daily 20:00 UTC = 01:00 Tashkent):
 * the nightly copy of the spreadsheet. One entry for both: the Hobby plan allows 12.
 * Bundled by scripts/build-api.mjs into api/health.js.
 */
import { serverLog, watched } from '../alerts';
import { SheetBackup } from '../backup';
import { bearerMatches } from '../bearer';
import { missingEnv } from '../config';
import { healthHandler } from '../health';
import { parseServiceAccount } from '../sheets';

const DAY_MS = 86_400_000;

function backup(): SheetBackup {
  const { GOOGLE_SHEET_ID: from, BACKUP_SHEET_ID: to } = process.env;
  const account = parseServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account || !from) throw new Error('google sheets env missing');
  // without a second spreadsheet only the working one is looked at
  return new SheetBackup({ from, to: to ?? '', account });
}

const health = healthHandler({
  log: serverLog,
  checks: {
    settings: async () => missingEnv(process.env).length === 0,
    sheet: () => backup().sourceOk(),
    telegram: async () => {
      const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getMe`;
      try {
        return (await fetch(url, { signal: AbortSignal.timeout(8000) })).ok;
      } catch {
        return false; // the error may hold the address, which holds the token
      }
    },
    backup: async () => {
      if (!process.env.BACKUP_SHEET_ID) return true;
      const day = await backup().newest();
      return day !== null && Date.now() - Date.parse(day) < 2.5 * DAY_MS;
    },
  },
});

export const GET = watched(async (request) => {
  const bearer = request.headers.get('authorization');
  if (bearer === null) return health();
  if (!bearerMatches(bearer, process.env.CRON_SECRET))
    return new Response('unauthorized', { status: 401 });
  if (!process.env.BACKUP_SHEET_ID) return Response.json({ status: 'off' });
  try {
    const report = await backup().run();
    console.log(JSON.stringify({ event: 'backup_done', ...report }));
    return Response.json({ status: 'done', ...report });
  } catch (e) {
    serverLog('backup_failed', { message: (e as Error).message });
    return new Response('backup failed', { status: 500 });
  }
});
