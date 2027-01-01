import { MAX_TELEGRAM_ATTEMPTS, type LeadStore, type Notifier, type StoredLead } from './types';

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
  // ADR-063: the products of one order go in one message, here too
  const orders = new Map<string, StoredLead[]>();
  for (const lead of leads) {
    if (lead.telegramAttempts >= MAX_TELEGRAM_ATTEMPTS) continue;
    const key = lead.orderId || lead.id;
    orders.set(key, [...(orders.get(key) ?? []), lead]);
  }
  for (const order of orders.values()) {
    let sent = true;
    try {
      await notifier.notifyOrder(order.map((lead) => ({ lead })));
    } catch {
      sent = false;
    }
    // ADR-061: delivered is delivered: a failed note of it never marks the message as failed
    for (const lead of order)
      await store
        .updateTelegram(lead, sent ? 'sent' : 'failed', lead.telegramAttempts + 1)
        .catch(() => {});
    report[sent ? 'sent' : 'failed'] += order.length;
  }
  return report;
}
