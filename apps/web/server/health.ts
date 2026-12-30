/**
 * ADR-062: GET /api/health -> 200 {ok: true} or 503 {ok: false, failed: ["sheet", …]}, asked every hour
 * from outside (.github/workflows/watch.yml). It says what is wrong, never why or any number.
 */
export const HEALTH_CACHE_MS = 60_000;

export type HealthCheck = () => Promise<boolean>;

export interface HealthDeps {
  checks: Record<string, HealthCheck>;
  log: (event: string, detail?: Record<string, unknown>) => void;
  now?: () => number;
}

/** the answer is kept a minute, also a bad one: anyone may ask, Google allows 60 reads a minute */
export function healthHandler({ checks, log, now = Date.now }: HealthDeps) {
  let last: { at: number; failed: Promise<string[]> } | null = null;
  const run = async () => {
    const results = await Promise.all(
      Object.entries(checks).map(async ([name, check]) => {
        const ok = await check().catch((e: Error) => {
          log('health_error', { check: name, message: e.message });
          return false;
        });
        if (!ok) log(`health_${name}`);
        return ok ? null : name;
      }),
    );
    return results.filter((name) => name !== null);
  };
  return async (): Promise<Response> => {
    if (!last || now() - last.at >= HEALTH_CACHE_MS) last = { at: now(), failed: run() };
    const failed = await last.failed;
    return new Response(JSON.stringify(failed.length > 0 ? { ok: false, failed } : { ok: true }), {
      status: failed.length > 0 ? 503 : 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  };
}
