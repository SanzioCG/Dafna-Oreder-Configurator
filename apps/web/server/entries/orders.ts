/**
 * Vercel Function entry: GET / POST /api/orders (D-47: the applications of the Google Sheet for
 * the manager page's "Buyurtmalar"). Bundled by scripts/build-api.mjs into api/orders.js.
 */
import { serverLog, watched } from '../alerts';
import {
  applyCatalogFromEnv,
  authOfEnv,
  linkSecretFromEnv,
  notifierFromEnv,
  peopleOfEnv,
  siteOriginFromEnv,
  customerPricesFromEnv,
  storeFromEnv,
} from '../config';
import { handleOrders, type OrdersDeps } from '../orders';

let deps: OrdersDeps | null = null;

function handle(request: Request): Promise<Response> {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON || !process.env.GOOGLE_SHEET_ID) {
    return Promise.resolve(
      new Response(JSON.stringify({ error: { code: 'server_misconfigured' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }
  deps ??= {
    store: storeFromEnv(process.env),
    auth: authOfEnv(process.env),
    linkSecret: linkSecretFromEnv(process.env),
    siteOrigin: siteOriginFromEnv(process.env),
    people: peopleOfEnv(process.env),
    sheetUrl: `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID}/edit`,
    // founder 2026-12-03: "Ishlab chiqarishga berildi" sends the files to the workshop's chat
    ...(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID
      ? { workshop: notifierFromEnv(process.env) }
      : {}),
    log: serverLog,
    // ADR-026 update: a product changed on the phone is priced again, like /api/quote
    prices: customerPricesFromEnv(process.env),
    engineVersion: process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev',
  };
  return handleOrders(request, deps);
}

export const GET = watched(async (request) => {
  // ADR-026 update: the workshop's order PDF may use a material added on the manager page
  if (new URL(request.url).searchParams.has('pdf')) await applyCatalogFromEnv(process.env);
  return handle(request);
});

export const POST = watched(async (request) => {
  // the workshop's PDF / GibLab may use a material or hardware added on the manager page
  await applyCatalogFromEnv(process.env);
  return handle(request);
});
