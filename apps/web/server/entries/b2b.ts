/**
 * Vercel Function entry: GET / PUT / POST /api/b2b (ADR-048: the B2B cost calculator, for staff
 * who see money). Bundled by scripts/build-api.mjs into api/b2b.js.
 */
import {
  B2B_LIMIT,
  GoogleSheetsCostSettingsStore,
  b2bErp,
  handleB2b,
  type B2bDeps,
} from '../b2bCost';
import { authOfEnv, catalogFromEnv, customerPricesFromEnv } from '../config';
import { erpFromEnv } from '../erp1c';
import { RateLimiter } from '../rateLimit';
import { siteGoodsSource } from '../siteGoods';
import { parseServiceAccount } from '../sheets';

let deps: B2bDeps | null = null;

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
  const erp = erpFromEnv(process.env);
  deps ??= {
    erp: erp && b2bErp(erp),
    siteGoods: siteGoodsSource(),
    store: new GoogleSheetsCostSettingsStore({ sheetId: process.env.GOOGLE_SHEET_ID, account }),
    prices: customerPricesFromEnv(process.env),
    catalog: catalogFromEnv(process.env).catalog,
    auth: authOfEnv(process.env),
    limiter: new RateLimiter(B2B_LIMIT.limit, B2B_LIMIT.windowMs),
    now: () => new Date(),
    log: (event, detail) => console.error(JSON.stringify({ event, ...detail })),
  };
  return handleB2b(request, deps);
}

export const GET = handle;
export const PUT = handle;
export const POST = handle;
