import { within } from './within';

/**
 * ADR-062: a fault the office must hear of goes to Telegram, in plain words. Every event is still
 * printed for Vercel's log; only those below are told, and seldom: a chat full of alerts is not read.
 */
interface Alarm {
  text: string;
  /** told at this many events within WINDOW_MS (one slow answer of Google is no fault) */
  after: number;
}

const ALARMS: Record<string, Alarm> = {
  quote_failed: { text: 'Mijozlarga narx chiqmayapti.', after: 3 },
  catalog_failed: { text: "Saytda materiallar ro'yxati ochilmayapti.", after: 3 },
  b2b_failed: { text: 'B2B sahifasida hisob chiqmayapti.', after: 3 },
  env_missing: { text: 'Server sozlamasi yetishmayapti, ariza va narx ishlamaydi.', after: 1 },
  erp_refresh_failed: { text: '1C dan narxlar yangilanmadi. Oldingi narxlar turibdi.', after: 1 },
  retry_failed: { text: "Yuborilmay qolgan arizalarni qayta yuborib bo'lmadi.", after: 1 },
  backup_failed: { text: 'Bugungi zaxira nusxa olinmadi.', after: 1 },
  health_sheet: { text: "Google jadvalga ulanib bo'lmayapti (arizalar va narxlar).", after: 1 },
  health_backup: { text: "Ikki kundan beri yangi zaxira nusxa yo'q.", after: 1 },
};

export const WINDOW_MS = 10 * 60_000;
/** the same alarm at most this often (per server instance) */
export const QUIET_MS = 60 * 60_000;
/** an answer to a customer never waits longer than this for an alert */
const SEND_WAIT_MS = 2000;

export interface AlertConfig {
  token: string;
  chatId: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export class Alerts {
  private readonly seen = new Map<string, number[]>();
  private readonly told = new Map<string, number>();
  private readonly sending = new Set<Promise<void>>();

  /** config null = nothing is sent (development, previews) */
  constructor(private readonly config: AlertConfig | null) {}

  note(event: string): void {
    const alarm = Object.hasOwn(ALARMS, event) ? ALARMS[event] : undefined;
    if (!this.config || !alarm) return;
    const now = (this.config.now ?? Date.now)();
    const recent = [...(this.seen.get(event) ?? []).filter((t) => now - t < WINDOW_MS), now];
    this.seen.set(event, recent.slice(-alarm.after));
    if (recent.length < alarm.after) return;
    if (now - (this.told.get(event) ?? -Infinity) < QUIET_MS) return;
    this.told.set(event, now);
    const work = this.send(alarm.text, event)
      .catch((e: Error) => {
        // not told: the next event tries again
        this.told.delete(event);
        console.error(JSON.stringify({ event: 'alert_failed', message: e.message }));
      })
      .finally(() => this.sending.delete(work));
    this.sending.add(work);
  }

  /** Vercel freezes the instance after the answer: what is being sent goes first */
  async settled(): Promise<void> {
    if (this.sending.size === 0) return;
    await within(Promise.all(this.sending), SEND_WAIT_MS, 'alert').catch(() => {});
  }

  /** the event's name for the developer; never its details (they may hold more than a name) */
  private async send(text: string, event: string): Promise<void> {
    const { token, chatId, fetch: f = fetch } = this.config!;
    const res = await f(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: `🚨 Dafna sayti: ${text}\nKod: ${event}` }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`telegram alert: ${res.status}`);
  }
}

type Env = Record<string, string | undefined>;

/** production only; TELEGRAM_ALERT_CHAT_ID, else the sales chat */
export function alertsFromEnv(env: Env): Alerts {
  const chatId = env.TELEGRAM_ALERT_CHAT_ID || env.TELEGRAM_CHAT_ID;
  return new Alerts(
    env.VERCEL_ENV === 'production' && env.TELEGRAM_BOT_TOKEN && chatId
      ? { token: env.TELEGRAM_BOT_TOKEN, chatId }
      : null,
  );
}

let shared: Alerts | null = null;
const alerts = () => (shared ??= alertsFromEnv(process.env));

/** the log of every Function: error codes only, never contact data or secrets */
export function serverLog(event: string, detail?: Record<string, unknown>): void {
  console.error(JSON.stringify({ event, ...detail }));
  alerts().note(event);
}

/** a Function's handler that lets its alerts leave before it answers */
export const watched =
  (handle: (request: Request) => Promise<Response>) =>
  async (request: Request): Promise<Response> => {
    try {
      return await handle(request);
    } finally {
      await alerts().settled();
    }
  };
