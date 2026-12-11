/**
 * Vercel Function entry: POST / GET /api/stats (ADR-031: the anonymous configurator funnel).
 * Bundled by scripts/build-api.mjs into api/stats.js.
 */
import { authOfEnv } from '../config';
import { RateLimiter } from '../rateLimit';
import { parseServiceAccount } from '../sheets';
import { GoogleSheetsStatsStore, STATS_LIMIT, handleStats, type StatsDeps } from '../stats';

let deps: StatsDeps | null = null;

function handle(request: Request): Promise<Response> {
  const account = parseServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account || !process.env.GOOGLE_SHEET_ID) {
    return Promise.resolve(
      new Response(JSON.stringify({ error: { code: 'server_misconfigured' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }
  deps ??= {
    store: new GoogleSheetsStatsStore({ sheetId: process.env.GOOGLE_SHEET_ID, account }),
    auth: authOfEnv(process.env),
    limiter: new RateLimiter(STATS_LIMIT.limit, STATS_LIMIT.windowMs),
    now: () => new Date(),
    log: (event, detail) => console.error(JSON.stringify({ event, ...detail })),
  };
  return handleStats(request, deps);
}

export const GET = handle;
export const POST = handle;
