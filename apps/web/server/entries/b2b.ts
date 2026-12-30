/**
 * Vercel Function entry: GET / PUT / POST /api/b2b (ADR-048: the B2B cost calculator, for staff
 * who see money). Bundled by scripts/build-api.mjs into api/b2b.js.
 */
import { serverLog, watched } from '../alerts';
import {
  B2B_LIMIT,
  asksSiteGoods,
  GoogleSheetsCostSettingsStore,
  b2bErp,
  handleB2b,
  siteList,
  type B2bDeps,
} from '../b2bCost';
import { authOfEnv, catalogFromEnv, customerPricesFromEnv, sessionSecretFromEnv } from '../config';
import { erpFromEnv } from '../erp1c';
import { RateLimiter } from '../rateLimit';
import { siteGoodsSource } from '../siteGoods';
import { parseServiceAccount } from '../sheets';

const siteGoods = siteGoodsSource();
const log: B2bDeps['log'] = serverLog;
let deps: B2bDeps | null = null;

function handle(request: Request): Promise<Response> {
  // the shop's public list needs none of our keys (a preview deployment has none)
  if (!deps && asksSiteGoods(request)) return siteList({ siteGoods, log });
  const account = parseServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account || !process.env.GOOGLE_SHEET_ID) {
    return Promise.resolve(
      new Response(JSON.stringify({ error: { code: 'server_misconfigured' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }
  const erp = erpFromEnv(process.env);
  deps ??= {
    erp: erp && b2bErp(erp),
    siteGoods,
    secret: sessionSecretFromEnv(process.env),
    store: new GoogleSheetsCostSettingsStore({ sheetId: process.env.GOOGLE_SHEET_ID, account }),
    prices: customerPricesFromEnv(process.env),
    catalog: catalogFromEnv(process.env).catalog,
    auth: authOfEnv(process.env),
    limiter: new RateLimiter(B2B_LIMIT.limit, B2B_LIMIT.windowMs),
    now: () => new Date(),
    log,
  };
  return handleB2b(request, deps);
}

export const GET = watched(handle);
export const PUT = watched(handle);
export const POST = watched(handle);
