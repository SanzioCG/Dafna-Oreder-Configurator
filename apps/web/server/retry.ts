import { MAX_TELEGRAM_ATTEMPTS, type LeadStore, type Notifier } from './types';

export interface RetryReport {
  checked: number;
  sent: number;
  failed: number;
}

/**
 * Cron job (daily on Vercel Hobby; any scheduler may call it more often): re-sends failed (or stuck pending) Telegram notifications, at most
 * MAX_TELEGRAM_ATTEMPTS per lead in total. The render image is not stored, so a retry sends the text and the order PDF (D-11).
 */
export async function retryNotifications(
  store: LeadStore,
  notifier: Notifier,
): Promise<RetryReport> {
  const leads = await store.listForRetry();
  const report: RetryReport = { checked: leads.length, sent: 0, failed: 0 };
  for (const lead of leads) {
    if (lead.telegramAttempts >= MAX_TELEGRAM_ATTEMPTS) continue;
    const attempts = lead.telegramAttempts + 1;
    try {
      await notifier.notify(lead);
    } catch {
      await store.updateTelegram(lead, 'failed', attempts).catch(() => {});
      report.failed += 1;
      continue;
    }
    // ADR-061: delivered is delivered: a failed note of it never marks the message as failed
    await store.updateTelegram(lead, 'sent', attempts).catch(() => {});
    report.sent += 1;
  }
  return report;
}
