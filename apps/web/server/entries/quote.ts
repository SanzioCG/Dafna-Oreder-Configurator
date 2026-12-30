/**
 * Vercel Function entry: POST /api/quote (D-19: the price, computed on the server; customers
 * get the final number only). Bundled by scripts/build-api.mjs into api/quote.js.
 */
import { serverLog, watched } from '../alerts';
import { authOfEnv, catalogFromEnv, customerPricesFromEnv } from '../config';
import { handleQuote, QUOTE_LIMIT, type QuoteDeps } from '../prices';
import { RateLimiter } from '../rateLimit';

let deps: QuoteDeps | null = null;

export const POST = watched(async (request) => {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON || !process.env.GOOGLE_SHEET_ID) {
    serverLog('env_missing', { missing: ['GOOGLE_*'] });
    return new Response(JSON.stringify({ error: { code: 'server_misconfigured' } }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  }
  // module scope survives between invocations of a warm instance (the cached price list)
  deps ??= {
    prices: customerPricesFromEnv(process.env),
    auth: authOfEnv(process.env),
    catalog: catalogFromEnv(process.env).catalog,
    limiter: new RateLimiter(QUOTE_LIMIT.limit, QUOTE_LIMIT.windowMs),
    log: serverLog,
  };
  return handleQuote(request, deps);
});
