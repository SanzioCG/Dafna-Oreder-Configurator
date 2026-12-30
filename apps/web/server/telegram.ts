import { readGoods } from '../src/lead/goods';
import { STEP_LABELS, readRequest } from '../src/lead/api';
import {
  isDemoPriceList,
  type LeadRecord,
  type Notifier,
  type NotifyOptions,
  type WorkshopSender,
} from './types';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 1438000 -> "1 438 000" */
export const som = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * founder 2026-12-03: "💰 Narx: 1 438 000 so'm" (with the piece price when there are several and
 * a note on the demo list); null when the application has no price (before that day)
 */
export function priceLine(lead: Pick<LeadRecord, 'price' | 'priceList' | 'quantity'>) {
  if (lead.price === null) return null;
  const pieces =
    lead.quantity > 1 ? ` (${lead.quantity} × ${som(lead.price / lead.quantity)})` : '';
  const demo = isDemoPriceList(lead.priceList) ? ' · sinov narxi' : '';
  return `💰 Narx: <b>${som(lead.price)} so'm</b>${pieces}${demo}`;
}

/** what was ordered: size, colours, interior, doors (the sales message and the workshop's) */
function productLines(lead: LeadRecord, notChosen: string[] = []): string[] {
  // width × depth × height; the electric desk: its top's length × width (ADR-042)
  const cm = lead.sizeMm.split(' × ').map((x) => Math.round(Number(x) / 10));
  const sizeCm =
    cm.length >= 2 && cm.every((x) => Number.isFinite(x)) ? `${cm.join(' × ')} sm` : '';
  // ADR-025: a collection model ('modest-desk', …) has one decor: its board
  const collection = !['', 'wardrobe', 'pedestal', 'desk'].includes(lead.templateId);
  const [main, second] = collection
    ? // ADR-042: only the electric desk has a second colour, its steel frame's
      ['Rang', 'Karkas']
    : lead.templateId === 'desk'
      ? ['Stoleshnitsa', 'Oyoq']
      : lead.templateId === 'pedestal'
        ? ['Korpus', 'Old panel']
        : ['Korpus', 'Eshik'];
  const colors =
    `${main}: ${lead.corpus}` +
    (lead.door && lead.door !== '—' ? ` · ${second}: ${lead.door}` : '');
  return [
    // ADR-050: a value the visitor never got to is the model's own, not a choice: left out
    `📐 ${escapeHtml(sizeCm)} (${escapeHtml(lead.sizeMm)} mm)`,
    ...(notChosen.includes(STEP_LABELS.color) ? [] : [`🎨 ${escapeHtml(colors)}`]),
    ...(lead.sections && !notChosen.includes(STEP_LABELS.interior)
      ? [`🗄 ${escapeHtml(lead.sections)}`]
      : []),
    ...(lead.doors
      ? [`🚪 ${lead.templateId === 'pedestal' ? 'Asos' : 'Eshiklar'}: ${escapeHtml(lead.doors)}`]
      : []),
  ];
}

/** D-25: the order this product belongs to, and its pieces */
const orderLines = (lead: LeadRecord) => [
  ...(lead.orderItem
    ? [`🧾 Buyurtma <b>${escapeHtml(lead.orderId)}</b> · ${escapeHtml(lead.orderItem)} mahsulot`]
    : []),
  ...(lead.quantity > 1 ? [`🔢 Soni: <b>${lead.quantity}</b> ta`] : []),
];

/** ADR-051: the page where the product is turned by hand, as in the drawing's QR code */
const modelLine = (url?: string) =>
  url ? [`🔗 <a href="${escapeHtml(url).replace(/"/g, '&quot;')}">3D modelni ochish</a>`] : [];

/**
 * Telegram message for a new application (HTML parse mode). The phone is written as
 * +998XXXXXXXXX so Telegram turns it into a tappable number. Customer input is escaped.
 */
export function telegramText(
  lead: LeadRecord,
  modelUrl?: string,
  { unsaved = false }: NotifyOptions = {},
): string {
  const request = lead.request ? readRequest(lead.request) : null;
  const name = [lead.firstName, lead.lastName].filter(Boolean).join(' ');
  const price = priceLine(lead);
  return [
    // ADR-061: this message is the application's only copy: the office works from it
    ...(unsaved
      ? [
          "⚠️ <b>Jadvalga yozilmadi</b>: Google javob bermadi. Ariza /manager sahifasida ko'rinmasligi mumkin, mijozga shu xabar bo'yicha qo'ng'iroq qiling.",
        ]
      : []),
    `🆕 <b>Yangi ariza ${escapeHtml(lead.id)}</b>${lead.product ? ` · ${escapeHtml(lead.product)}` : ''}`,
    // ADR-050: "Yordam so'radi", the step they stopped on, what they have not chosen yet
    ...(request?.parts ?? []).map((p, i) =>
      i === 0 ? `🙋 <b>${escapeHtml(p)}</b>` : `${i === 1 ? '📌' : '⏳'} ${escapeHtml(p)}`,
    ),
    ...orderLines(lead),
    `👤 ${escapeHtml(name || 'Ism yozilmagan')}`,
    `📞 ${escapeHtml(lead.phone)}`,
    ...(request ? ['<b>Shu paytgacha tanlagani:</b>'] : []),
    ...productLines(lead, request?.notChosen),
    ...(price ? [price] : []),
    // ADR-058: finished goods, each with its sum (not in the price above)
    ...readGoods(lead.goods).map(
      (g) =>
        `🪑 ${escapeHtml(g.name)} × ${g.quantity}: <b>${g.sum === null ? "narxi yo'q" : `${som(g.sum)} so'm`}</b>`,
    ),
    ...modelLine(modelUrl),
    `📍 Kiosk: ${escapeHtml(lead.kiosk || '—')} · Til: ${escapeHtml(lead.lang)}`,
    `Holat: <b>${escapeHtml(lead.status)}</b>`,
  ].join('\n');
}

/**
 * founder 2026-12-03: the workshop's message when the office gives an application to
 * production: what to make and the manager's note (changes agreed on the phone), never the
 * customer's name, phone or price.
 */
export function workshopText(
  lead: LeadRecord,
  by: string,
  missing: { pdf: boolean; giblab: boolean; assembly?: boolean },
  modelUrl?: string,
): string {
  const gone = [
    missing.pdf ? 'PDF' : '',
    missing.giblab ? 'GibLab' : '',
    missing.assembly ? 'ustalar chizmasi' : '',
  ].filter(Boolean);
  return [
    `🏭 <b>Ishlab chiqarishga: ${escapeHtml(lead.id)}</b>${lead.product ? ` · ${escapeHtml(lead.product)}` : ''}`,
    ...orderLines(lead),
    ...productLines(lead),
    ...modelLine(modelUrl),
    ...(lead.managerNote.trim()
      ? [`📝 Menejer izohi: ${escapeHtml(lead.managerNote.trim())}`]
      : []),
    // ADR-026 update: the product was changed on the phone; the files below are the changed one
    ...(lead.edited
      ? [`✏️ Telefonda o'zgartirilgan (${escapeHtml(lead.edited)}): fayllar yangi holatda`]
      : []),
    `👤 Topshirdi: ${escapeHtml(by)} · ariza ${escapeHtml(lead.createdAt)}`,
    ...(gone.length > 0
      ? [`⚠️ ${gone.join(' va ')} fayli yaratilmadi: texnolog qo'lda tayyorlasin`]
      : []),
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
  /** ADR-051: the address of the turnable 3D model */
  modelUrl?: (lead: LeadRecord) => string | undefined;
  orderPdf?: (lead: LeadRecord) => Promise<Uint8Array | null>;
  /** D-16: the GibLab .project file (cutting + edge banding; null = cannot be built) */
  giblab?: (lead: LeadRecord) => Promise<Uint8Array | null>;
  /** ADR-035: the assemblers' card (null = cannot be built), sent with the hand-off */
  assemblyPdf?: (lead: LeadRecord) => Promise<Uint8Array | null>;
  /**
   * founder 2026-12-03: the workshop's chat (TELEGRAM_WORKSHOP_CHAT_ID); absent = the sales chat
   * gets the workshop's message and files too
   */
  workshopChatId?: string;
}

/** a file that could not be built (or threw) is missing, never an error of the whole send */
async function build(
  make: ((lead: LeadRecord) => Promise<Uint8Array | null>) | undefined,
  lead: LeadRecord,
): Promise<Uint8Array | null> {
  try {
    return (await make?.(lead)) ?? null;
  } catch {
    return null;
  }
}

export class TelegramNotifier implements Notifier, WorkshopSender {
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

  /**
   * A new application to the sales chat: the summary, then the order PDF (the sales team talks
   * the customer through it). founder 2026-12-03: no GibLab file here any more - the cutting file
   * goes to the workshop only when the office gives the application to production.
   */
  async notify(
    lead: LeadRecord,
    renderPng?: Uint8Array,
    options: NotifyOptions = {},
  ): Promise<void> {
    await this.sendSummary(lead, renderPng, options);
    await this.sendOrderPdf(lead);
  }

  /**
   * founder 2026-12-03: the application given to production, to the workshop chat (the sales chat
   * when none is set): the message, the order PDF and the GibLab file. Unlike a new application,
   * every send must succeed (throws otherwise: the office sees it and the status stays); a file
   * that cannot be built is named in the message instead.
   */
  async sendToWorkshop(lead: LeadRecord, by: string): Promise<void> {
    const chatId = this.config.workshopChatId || this.config.chatId;
    const pdf = await build(this.config.orderPdf, lead);
    const giblab = await build(this.config.giblab, lead);
    const assembly = await build(this.config.assemblyPdf, lead);
    const text = workshopText(
      lead,
      by,
      {
        pdf: Boolean(this.config.orderPdf) && !pdf,
        giblab: Boolean(this.config.giblab) && !giblab,
        assembly: Boolean(this.config.assemblyPdf) && !assembly,
      },
      this.config.modelUrl?.(lead),
    );
    await this.call('sendMessage', JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }), {
      'content-type': 'application/json',
    });
    if (pdf) await this.sendDocument(chatId, lead, pdf, 'pdf');
    if (giblab) await this.sendDocument(chatId, lead, giblab, 'giblab');
    if (assembly) await this.sendDocument(chatId, lead, assembly, 'assembly');
  }

  /** D-11 order PDF / D-16 GibLab file as a Telegram document */
  private async sendDocument(
    chatId: string,
    lead: LeadRecord,
    file: Uint8Array,
    kind: 'pdf' | 'giblab' | 'assembly',
  ): Promise<void> {
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append(
      'caption',
      kind === 'pdf'
        ? `📄 ${lead.id}: chizma, ichki o'lchamlar va 3D model`
        : kind === 'assembly'
          ? `📐 ${lead.id}: ustalar uchun chizma — ko'rinishlar, pozitsiyalar, spetsifikatsiya`
          : `🪚 ${lead.id}: GibLab — kesish va kromka`,
    );
    form.append(
      'document',
      new Blob([file as BlobPart], {
        type: kind === 'giblab' ? 'application/xml' : 'application/pdf',
      }),
      kind === 'pdf'
        ? `Dafna-${lead.id}.pdf`
        : kind === 'assembly'
          ? `Dafna-${lead.id}-chizma.pdf`
          : `Dafna-${lead.id}.project`,
    );
    await this.call('sendDocument', form);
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
      await this.sendDocument(this.config.chatId, lead, pdf, 'pdf');
    } catch {
      // the summary is delivered; the PDF can be rebuilt from the sheet row's params
    }
  }

  private async sendSummary(
    lead: LeadRecord,
    renderPng: Uint8Array | undefined,
    options: NotifyOptions,
  ): Promise<void> {
    // the 3D page reads the sheet: an application that is not there has none
    const url = options.unsaved ? undefined : this.config.modelUrl?.(lead);
    const text = telegramText(lead, url, options);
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
