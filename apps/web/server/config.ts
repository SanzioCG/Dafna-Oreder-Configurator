import { serverLog } from './alerts';
import { linkSecretFrom, modelUrl } from './assemblyLink';
import { giblabForLead } from './giblab';
import { orderPdfInput } from './orderPdf';
import { buildOrderPdf } from './orderSheet';
import { buildWorkshopAssemblyPdf, workshopAssemblyInput } from './workshopAssemblyPdf';
import { CachedCatalog, GoogleSheetsCatalogStore } from './catalog';
import { GoogleSheetsPriceStore } from './priceSheet';
import { CachedPrices, savedPricesOnly, tashkentMinute, type PriceSource } from './prices';
import {
  assignees,
  CachedStaff,
  GoogleSheetsStaffStore,
  resendMailer,
  sessionSecretFrom,
  workingUser,
  type AuthDeps,
} from './staffAuth';
import { RateLimiter } from './rateLimit';
import { GoogleSheetsStore, parseServiceAccount } from './sheets';
import type { SubmitDeps } from './submit';
import { TelegramNotifier } from './telegram';

/**
 * Required Vercel environment variables (secrets live ONLY there, never in the repo or client):
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_SHEET_ID
 * Cron: CRON_SECRET (Vercel sends it as "Authorization: Bearer …" to the cron endpoint).
 * Optional, non-production only: TELEGRAM_FORCE_FAIL=1 (simulates a Telegram outage).
 * Optional: TELEGRAM_WORKSHOP_CHAT_ID (founder 2026-12-03: the workshop's group; an application
 * given to production sends its PDF + GibLab there; without it they go to TELEGRAM_CHAT_ID).
 * ADR-062, optional: TELEGRAM_ALERT_CHAT_ID (faults of the site; default TELEGRAM_CHAT_ID) and
 *   BACKUP_SHEET_ID (the spreadsheet of the nightly copies; without it none are made).
 * D-38: ADMIN_PASSWORD (the built-in "admin" staff account; other staff are added by the admin
 * on /manager, tab "Xodimlar"). The price list lives in the same Google Sheet (tab "Narxlar").
 * ADR-029, optional but recommended (each at least 32 characters, see MIN_SECRET_LENGTH):
 *   ASSEMBLY_LINK_SECRET (the QR links to the assembly PDF) and SESSION_SECRET (staff sign-in).
 *   Without them both keys are derived from the service-account private key, so rotating that
 *   key would break every printed QR link and sign every staff member out.
 */
export const REQUIRED_ENV = [
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'GOOGLE_SERVICE_ACCOUNT_JSON',
  'GOOGLE_SHEET_ID',
] as const;

type Env = Record<string, string | undefined>;

export function missingEnv(env: Env): string[] {
  const missing: string[] = REQUIRED_ENV.filter((k) => !env[k]);
  if (env.GOOGLE_SERVICE_ACCOUNT_JSON && !parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON)) {
    missing.push('GOOGLE_SERVICE_ACCOUNT_JSON (invalid JSON)');
  }
  return missing;
}

/** ADR-029: the dedicated keys (optional) and their least length */
export const OWN_SECRETS = ['ASSEMBLY_LINK_SECRET', 'SESSION_SECRET'] as const;
export const MIN_SECRET_LENGTH = 32;

/**
 * A dedicated key, if set and long enough. A too short one is never used (the derived key stays,
 * so a typo never stops applications) and is logged by name, never by value.
 */
function ownSecret(env: Env, key: (typeof OWN_SECRETS)[number]): string | undefined {
  const v = env[key]?.trim();
  if (!v) return undefined;
  if (v.length >= MIN_SECRET_LENGTH) return v;
  console.error(JSON.stringify({ event: 'secret_too_short', key, min: MIN_SECRET_LENGTH }));
  return undefined;
}

/** the key derived from the service-account private key (the pre-ADR-029 key) */
function legacyLinkSecret(env: Env): string | undefined {
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  return account ? linkSecretFrom(account.private_key) : undefined;
}

/**
 * D-12 / ADR-029: the key new assembly links are signed with: ASSEMBLY_LINK_SECRET, or (not set)
 * the key derived from the service-account private key.
 */
export function linkSecretFromEnv(env: Env): string {
  const own = ownSecret(env, 'ASSEMBLY_LINK_SECRET');
  if (own) return own;
  const legacy = legacyLinkSecret(env);
  if (!legacy) throw new Error('google service account missing');
  return legacy;
}

/**
 * ADR-029: the keys of links made before ASSEMBLY_LINK_SECRET was set (the derived one, while the
 * service-account key is still the same), so no QR code already given to a customer breaks.
 */
export function olderLinkSecretsFromEnv(env: Env): string[] {
  const legacy = legacyLinkSecret(env);
  return legacy && legacy !== linkSecretFromEnv(env) ? [legacy] : [];
}

/** ADR-029: the staff session key: SESSION_SECRET, or the one derived from the service account */
export function sessionSecretFromEnv(env: Env): string {
  const own = ownSecret(env, 'SESSION_SECRET');
  if (own) return own;
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account) throw new Error('google service account missing');
  return sessionSecretFrom(account.private_key);
}

export function storeFromEnv(env: Env): GoogleSheetsStore {
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account || !env.GOOGLE_SHEET_ID) throw new Error('google sheets env missing');
  return new GoogleSheetsStore({ sheetId: env.GOOGLE_SHEET_ID, account });
}

/**
 * ADR-051: the site's public address for links in files and messages: SITE_URL, else the project's
 * production domain (Vercel sets it on every deployment)
 */
export function siteOriginFromEnv(env: Env): string | undefined {
  if (env.SITE_URL) return env.SITE_URL;
  return env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
    : undefined;
}

export function notifierFromEnv(env: Env): TelegramNotifier {
  const origin = siteOriginFromEnv(env);
  const linkOf = (id: string) =>
    origin ? modelUrl(id, linkSecretFromEnv(env), origin) : undefined;
  return new TelegramNotifier({
    token: env.TELEGRAM_BOT_TOKEN ?? '',
    chatId: env.TELEGRAM_CHAT_ID ?? '',
    forceFail: env.TELEGRAM_FORCE_FAIL === '1' && env.VERCEL_ENV !== 'production',
    orderPdf: async (lead) => {
      const input = orderPdfInput(lead);
      return input ? buildOrderPdf({ ...input, modelUrl: linkOf(lead.id) }) : null;
    },
    modelUrl: (lead) => linkOf(lead.id),
    giblab: async (lead) => giblabForLead(lead),
    // ADR-035: the assemblers' card goes with the order PDF and the GibLab file
    assemblyPdf: async (lead) => {
      const input = workshopAssemblyInput(lead);
      return input ? buildWorkshopAssemblyPdf(input) : null;
    },
    // founder 2026-12-03: optional; without it the workshop's files go to the sales chat
    workshopChatId: env.TELEGRAM_WORKSHOP_CHAT_ID || undefined,
  });
}

/** Rate limits: per client IP (a shop's kiosks may share one) and per kiosk id. */
export const IP_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };
export const KIOSK_LIMIT = { limit: 10, windowMs: 10 * 60 * 1000 };

export function submitDepsFromEnv(env: Env): SubmitDeps {
  return {
    store: storeFromEnv(env),
    notifier: notifierFromEnv(env),
    now: () => new Date(),
    ipLimiter: new RateLimiter(IP_LIMIT.limit, IP_LIMIT.windowMs),
    kioskLimiter: new RateLimiter(KIOSK_LIMIT.limit, KIOSK_LIMIT.windowMs),
    engineVersion: env.VERCEL_GIT_COMMIT_SHA ?? 'dev',
    linkSecret: linkSecretFromEnv(env),
    log: serverLog,
    // founder 2026-12-03: the application keeps the price the customer saw
    prices: customerPricesFromEnv(env),
  };
}

/** D-19: the price list store (same spreadsheet as the leads, tab "Narxlar"). */
export function priceStoreFromEnv(env: Env): GoogleSheetsPriceStore {
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account || !env.GOOGLE_SHEET_ID) throw new Error('google sheets env missing');
  return new GoogleSheetsPriceStore({ sheetId: env.GOOGLE_SHEET_ID, account });
}

export function pricesFromEnv(env: Env): { store: GoogleSheetsPriceStore; prices: CachedPrices } {
  const store = priceStoreFromEnv(env);
  return { store, prices: new CachedPrices(store) };
}

/**
 * The prices customers are given (quote, submit, the office's change of a product): in
 * production only a saved price list, never the DEMO fallback (savedPricesOnly).
 */
export function customerPricesFromEnv(env: Env): PriceSource {
  const { prices } = pricesFromEnv(env);
  return env.VERCEL_ENV === 'production' ? savedPricesOnly(prices) : prices;
}

/** D-20: the catalog extension (tab "Katalog"); one cache per warm instance. */
let catalogSingleton: { store: GoogleSheetsCatalogStore; catalog: CachedCatalog } | null = null;
export function catalogFromEnv(env: Env): {
  store: GoogleSheetsCatalogStore;
  catalog: CachedCatalog;
} {
  if (catalogSingleton) return catalogSingleton;
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account || !env.GOOGLE_SHEET_ID) throw new Error('google sheets env missing');
  const store = new GoogleSheetsCatalogStore({ sheetId: env.GOOGLE_SHEET_ID, account });
  catalogSingleton = { store, catalog: new CachedCatalog(store) };
  return catalogSingleton;
}

/**
 * D-20: applies the catalog extension before an entry generates anything (a product with a
 * material / hardware added on the manager page). A failed read is logged, never fatal: built-in
 * materials keep working.
 */
export async function applyCatalogFromEnv(env: Env): Promise<void> {
  try {
    await catalogFromEnv(env).catalog.get();
  } catch (e) {
    console.error(JSON.stringify({ event: 'catalog_load_failed', message: (e as Error).message }));
  }
}

/** D-38: staff sign-in (tab "Xodimlar", ADMIN_PASSWORD); one per warm instance */
let authSingleton: AuthDeps | null = null;
export function authFromEnv(env: Env): AuthDeps {
  if (authSingleton) return authSingleton;
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account || !env.GOOGLE_SHEET_ID) throw new Error('google sheets env missing');
  authSingleton = {
    secret: sessionSecretFromEnv(env),
    adminPassword: env.ADMIN_PASSWORD || undefined,
    staff: new CachedStaff(new GoogleSheetsStaffStore({ sheetId: env.GOOGLE_SHEET_ID, account })),
    // 10 sign-in attempts per IP per 10 minutes (per warm instance)
    limiter: new RateLimiter(10, 10 * 60 * 1000),
    now: Date.now,
    secure: true,
    stamp: () => tashkentMinute(new Date()),
    // D-39: "Parolni unutdim" e-mails (RESEND_API_KEY + MAIL_FROM); unset = ask the admin
    mailer:
      env.RESEND_API_KEY && env.MAIL_FROM
        ? resendMailer(env.RESEND_API_KEY, env.MAIL_FROM)
        : undefined,
    siteUrl: env.SITE_URL || undefined,
    log: (event, detail) => console.error(JSON.stringify({ event, ...detail })),
  };
  return authSingleton;
}

/**
 * D-38: the signed-in staff member of a request (null without a valid session; D-39: or while
 * the password is still the admin's temporary one)
 */
export const authOfEnv = (env: Env) => (req: Request) => workingUser(req, authFromEnv(env));

/** D-54: who an application can be given to (the "Xodimlar" tab, cached like the sign-in) */
export const peopleOfEnv = (env: Env) => async () => assignees(await authFromEnv(env).staff.get());
