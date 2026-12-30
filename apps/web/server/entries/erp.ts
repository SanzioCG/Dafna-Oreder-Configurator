/**
 * Vercel Function entry: POST /api/erp (D-30: Dafna's 1C for the manager page; env
 * EMAN_1C_TOKEN; D-38: staff signed in). GET /api/erp = the 1C price refresh, twice a day
 * (Vercel Cron, vercel.json: 01:00 and 08:00 UTC = 06:00 and 13:00 Tashkent; the CRON_SECRET
 * bearer). The Hobby plan allows one run a day per entry, so each time has its own entry, and
 * starts it at any minute of that hour. Bundled by scripts/build-api.mjs into api/erp.js.
 */
import { bearerMatches } from '../bearer';
import { blobPutter, blobTokenFrom } from '../blob';
import { authOfEnv, pricesFromEnv } from '../config';
import { erpFromEnv, handleErp } from '../erp1c';
import { refreshErpPrices } from '../erpRefresh';
import { RateLimiter } from '../rateLimit';

/**
 * 400 requests per IP per 10 minutes: the pages search 1C while a person types, and the whole
 * office comes from one IP
 */
const limiter = new RateLimiter(400, 10 * 60 * 1000);

export async function POST(request: Request): Promise<Response> {
  return handleErp(request, {
    erp: erpFromEnv(process.env),
    auth: authOfEnv(process.env),
    limiter,
    // D-34: a picture taken from eman.uz goes into the decor photo store
    putPicture: blobPutter(blobTokenFrom(process.env)),
  });
}

export async function GET(request: Request): Promise<Response> {
  if (!bearerMatches(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return new Response('unauthorized', { status: 401 });
  }
  const erp = erpFromEnv(process.env);
  if (!erp || !process.env.GOOGLE_SERVICE_ACCOUNT_JSON || !process.env.GOOGLE_SHEET_ID) {
    return new Response('misconfigured', { status: 503 });
  }
  try {
    const report = await refreshErpPrices({
      erp,
      store: pricesFromEnv(process.env).store,
      now: () => new Date(),
    });
    // the log keeps counts only (never 1C's answer)
    console.log(
      JSON.stringify({
        event: 'erp_refresh',
        status: report.status,
        ...('sync' in report
          ? { updated: report.sync.updated, changed: report.changed }
          : { reason: report.reason }),
      }),
    );
    return Response.json(report);
  } catch (e) {
    console.error(JSON.stringify({ event: 'erp_refresh_failed', message: (e as Error).message }));
    return new Response('refresh failed', { status: 500 });
  }
}
