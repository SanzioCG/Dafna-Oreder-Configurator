import type { LeadRecord, Notifier } from './types';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Telegram message for a new application (HTML parse mode). The phone is written as
 * +998XXXXXXXXX so Telegram turns it into a tappable number. Customer input is escaped.
 */
export function telegramText(lead: LeadRecord): string {
  const name = [lead.firstName, lead.lastName].filter(Boolean).join(' ');
  const [w, h, d] = lead.sizeMm.split(' × ').map((x) => Math.round(Number(x) / 10));
  const sizeCm = [w, h, d].every((x) => Number.isFinite(x)) ? `${w} × ${h} × ${d} sm` : '';
  // ADR-025: a collection model ('modest-desk', …) has one decor: its board
  const collection = !['', 'wardrobe', 'pedestal', 'desk'].includes(lead.templateId);
  const [main, second] = collection
    ? ['Rang', '']
    : lead.templateId === 'desk'
      ? ['Stoleshnitsa', 'Oyoq']
      : lead.templateId === 'pedestal'
        ? ['Korpus', 'Old panel']
        : ['Korpus', 'Eshik'];
  const colors =
    `${main}: ${lead.corpus}` +
    (lead.door && lead.door !== '—' ? ` · ${second}: ${lead.door}` : '');
  return [
    `🆕 <b>Yangi ariza ${escapeHtml(lead.id)}</b>${lead.product ? ` · ${escapeHtml(lead.product)}` : ''}`,
    // D-25: one order with several products: every product is its own application
    ...(lead.orderItem
      ? [`🧾 Buyurtma <b>${escapeHtml(lead.orderId)}</b> · ${escapeHtml(lead.orderItem)} mahsulot`]
      : []),
    ...(lead.quantity > 1 ? [`🔢 Soni: <b>${lead.quantity}</b> ta`] : []),
    `👤 ${escapeHtml(name)}`,
    `📞 ${escapeHtml(lead.phone)}`,
    `📐 ${escapeHtml(sizeCm)} (${escapeHtml(lead.sizeMm)} mm)`,
    `🎨 ${escapeHtml(colors)}`,
    ...(lead.sections ? [`🗄 ${escapeHtml(lead.sections)}`] : []),
    ...(lead.doors
      ? [`🚪 ${lead.templateId === 'pedestal' ? 'Asos' : 'Eshiklar'}: ${escapeHtml(lead.doors)}`]
      : []),
    `📍 Kiosk: ${escapeHtml(lead.kiosk || '—')} · Til: ${escapeHtml(lead.lang)}`,
    `Holat: <b>${escapeHtml(lead.status)}</b>`,
  ].join('\n');
}

/** Telegram photo captions are limited to 1024 characters. */
const CAPTION_LIMIT = 1024;

export interface TelegramConfig {
  token: string;
  chatId: string;
  fetch?: typeof fetch;
  /** non-production only: every call fails (verifies the failure + retry path) */
  forceFail?: boolean;
  /** D-11: the order sheet PDF for the workshop (null = cannot be built) */
  orderPdf?: (lead: LeadRecord) => Promise<Uint8Array | null>;
  /** D-16: the GibLab .project file (cutting + edge banding; null = cannot be built) */
  giblab?: (lead: LeadRecord) => Promise<Uint8Array | null>;
}

export class TelegramNotifier implements Notifier {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: TelegramConfig) {
    this.fetchImpl = config.fetch ?? fetch;
  }

  private async call(method: string, body: BodyInit, headers?: Record<string, string>) {
    if (this.config.forceFail) throw new Error('telegram: forced failure (TELEGRAM_FORCE_FAIL)');
    const res = await this.fetchImpl(`https://api.telegram.org/bot${this.config.token}/${method}`, {
      method: 'POST',
      body,
      headers,
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;
    // never include the URL (it contains the token) in errors
    if (!res.ok || !data?.ok)
      throw new Error(`telegram ${method}: ${res.status} ${data?.description ?? ''}`.trim());
  }

  async notify(lead: LeadRecord, renderPng?: Uint8Array): Promise<void> {
    await this.sendSummary(lead, renderPng);
    await this.sendOrderPdf(lead);
    await this.sendGiblab(lead);
  }

  /** D-16: the GibLab file after the order PDF; a bonus too (errors never fail the lead). */
  private async sendGiblab(lead: LeadRecord): Promise<void> {
    if (!this.config.giblab) return;
    try {
      const file = await this.config.giblab(lead);
      if (!file) return;
      const form = new FormData();
      form.append('chat_id', this.config.chatId);
      form.append('caption', `🪚 ${lead.id}: GibLab — kesish va kromka`);
      form.append(
        'document',
        new Blob([file as BlobPart], { type: 'application/xml' }),
        `Dafna-${lead.id}.project`,
      );
      await this.call('sendDocument', form);
    } catch {
      // the summary is delivered; the file can be rebuilt from the sheet row's params
    }
  }

  /**
   * D-11: the order sheet as a document after the summary. A bonus like the photo: when it
   * cannot be built or sent, the notification still counts as delivered (the summary is there,
   * and a retry would only duplicate it).
   */
  private async sendOrderPdf(lead: LeadRecord): Promise<void> {
    if (!this.config.orderPdf) return;
    try {
      const pdf = await this.config.orderPdf(lead);
      if (!pdf) return;
      const form = new FormData();
      form.append('chat_id', this.config.chatId);
      form.append('caption', `📄 ${lead.id}: chizma, detallar va furnitura`);
      form.append(
        'document',
        new Blob([pdf as BlobPart], { type: 'application/pdf' }),
        `Dafna-${lead.id}.pdf`,
      );
      await this.call('sendDocument', form);
    } catch {
      // the summary is delivered; the PDF can be rebuilt from the sheet row's params
    }
  }

  private async sendSummary(lead: LeadRecord, renderPng?: Uint8Array): Promise<void> {
    const text = telegramText(lead);
    if (renderPng && text.length <= CAPTION_LIMIT) {
      const form = new FormData();
      form.append('chat_id', this.config.chatId);
      form.append('caption', text);
      form.append('parse_mode', 'HTML');
      form.append(
        'photo',
        new Blob([renderPng as BlobPart], { type: 'image/png' }),
        `${lead.id}.png`,
      );
      try {
        await this.call('sendPhoto', form);
        return;
      } catch {
        // the photo is a bonus: fall back to the text message
      }
    }
    await this.call(
      'sendMessage',
      JSON.stringify({ chat_id: this.config.chatId, text, parse_mode: 'HTML' }),
      { 'content-type': 'application/json' },
    );
  }
}
