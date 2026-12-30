/**
 * Vercel Cron entry: GET /api/retry-telegram (daily 04:00 UTC = 09:00 Tashkent, vercel.json;
 * Hobby plan allows daily crons only — a 10-min schedule needs Pro or an external scheduler
 * calling this URL with the CRON_SECRET bearer). Bundled by
 * scripts/build-api.mjs into api/retry-telegram.js — edit this source, never the bundle.
 */
import { serverLog, watched } from '../alerts';
import { bearerMatches } from '../bearer';
import { applyCatalogFromEnv, missingEnv, notifierFromEnv, storeFromEnv } from '../config';
import { retryNotifications } from '../retry';

export const GET = watched(async (request) => {
  if (!bearerMatches(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return new Response('unauthorized', { status: 401 });
  }
  if (missingEnv(process.env).length > 0) return new Response('misconfigured', { status: 503 });
  await applyCatalogFromEnv(process.env);
  try {
    const report = await retryNotifications(
      storeFromEnv(process.env),
      notifierFromEnv(process.env),
    );
    return Response.json(report);
  } catch (e) {
    serverLog('retry_failed', { message: (e as Error).message });
    return new Response('retry failed', { status: 500 });
  }
});
