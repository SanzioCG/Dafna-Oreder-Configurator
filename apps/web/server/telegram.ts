import { readGoods } from '../src/lead/goods';
import { STEP_LABELS, readRequest } from '../src/lead/api';
import {
  isDemoPriceList,
  type LeadRecord,
  type Notifier,
  type NotifyOptions,
  type OrderPart,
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

/** "80 × 60 × 220 sm" and "Rang: Дуб Сонома" of an application */
function sizeAndColours(lead: LeadRecord) {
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
  return { sizeCm, colors };
}

/** what was ordered: size, colours, interior, doors (the sales message and the workshop's) */
function productLines(lead: LeadRecord, notChosen: string[] = []): string[] {
  const { sizeCm, colors } = sizeAndColours(lead);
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

/** ADR-061: this message is the application's only copy: the office works from it */
const unsavedLines = (unsaved: boolean) =>
  unsaved
    ? [
        "⚠️ <b>Jadvalga yozilmadi</b>: Google javob bermadi. Ariza /manager sahifasida ko'rinmasligi mumkin, mijozga shu xabar bo'yicha qo'ng'iroq qiling.",
      ]
    : [];

const customerLines = (lead: LeadRecord) => [
  `👤 ${escapeHtml([lead.firstName, lead.lastName].filter(Boolean).join(' ') || 'Ism yozilmagan')}`,
  `📞 ${escapeHtml(lead.phone)}`,
];

const goodsLines = (lead: LeadRecord) =>
  readGoods(lead.goods).map(
    (g) =>
      `🪑 ${escapeHtml(g.name)} × ${g.quantity}: <b>${g.sum === null ? "narxi yo'q" : `${som(g.sum)} so'm`}</b>`,
  );

const sourceLines = (lead: LeadRecord) => [
  `📍 Kiosk: ${escapeHtml(lead.kiosk || '—')} · Til: ${escapeHtml(lead.lang)}`,
  `Holat: <b>${escapeHtml(lead.status)}</b>`,
];

/** the product's place in its order: "2/3" -> 2 of 3 */
const placeOf = (lead: LeadRecord) => {
  const [n, of] = lead.orderItem.split('/').map(Number);
  return { n: n || 1, of: of || 1 };
};

/**
 * ADR-063: several products of one customer in ONE message: who, then the products under the
 * numbers on their pictures, then everything's sum. Each keeps its own application ID.
 */
export function orderText(
  leads: LeadRecord[],
  modelUrl: (lead: LeadRecord) => string | undefined = () => undefined,
  { unsaved = false }: NotifyOptions = {},
): string {
  const first = leads[0]!;
  const pieces = leads.reduce((n, l) => n + l.quantity, 0);
  const all = placeOf(first).of;
  const goods = leads.flatMap((l) => readGoods(l.goods));
  const sums = [...leads.map((l) => l.price), ...goods.map((g) => g.sum)];
  const known = sums.filter((s) => s !== null);
  const demo = leads.some((l) => l.price !== null && isDemoPriceList(l.priceList));
  return [
    ...unsavedLines(unsaved),
    `🆕 <b>Yangi buyurtma ${escapeHtml(first.orderId)}</b> · ${leads.length} xil, ${pieces} dona`,
    // a resend after a fault: the others were told before, in their own message
    ...(leads.length < all
      ? [`ℹ️ Buyurtmada jami ${all} xil mahsulot: qolgani boshqa xabarda`]
      : []),
    ...customerLines(first),
    ...leads.flatMap((lead) => {
      const { sizeCm, colors } = sizeAndColours(lead);
      const url = modelUrl(lead);
      const price =
        lead.price === null
          ? null
          : lead.quantity > 1
            ? `${lead.quantity} × ${som(lead.price / lead.quantity)} = ${som(lead.price)} so'm`
            : `${som(lead.price)} so'm`;
      const last = [
        ...(price ? [price] : []),
        ...(url ? [`<a href="${escapeHtml(url).replace(/"/g, '&quot;')}">3D model</a>`] : []),
      ];
      return [
        '',
        `<b>${placeOf(lead).n}. ${escapeHtml(lead.product)}</b> · ${lead.quantity} dona · ${escapeHtml(lead.id)}`,
        escapeHtml([sizeCm || `${lead.sizeMm} mm`, colors].join(' · ')),
        ...(lead.sections ? [escapeHtml(lead.sections)] : []),
        ...(lead.doors
          ? [`${lead.templateId === 'pedestal' ? 'Asos' : 'Eshiklar'}: ${escapeHtml(lead.doors)}`]
          : []),
        ...(last.length > 0 ? [last.join(' · ')] : []),
      ];
    }),
    '',
    ...leads.flatMap(goodsLines),
    ...(known.length > 0
      ? [
          `💰 <b>Jami: ${som(known.reduce((a, b) => a + b, 0))} so'm</b>` +
            (known.length < sums.length ? " (narxi yo'qlari kirmagan)" : '') +
            (demo ? ' · sinov narxi' : ''),
        ]
      : []),
    ...sourceLines(first),
  ].join('\n');
}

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
  const price = priceLine(lead);
  return [
    ...unsavedLines(unsaved),
    `🆕 <b>Yangi ariza ${escapeHtml(lead.id)}</b>${lead.product ? ` · ${escapeHtml(lead.product)}` : ''}`,
    // ADR-050: "Yordam so'radi", the step they stopped on, what they have not chosen yet
    ...(request?.parts ?? []).map((p, i) =>
      i === 0 ? `🙋 <b>${escapeHtml(p)}</b>` : `${i === 1 ? '📌' : '⏳'} ${escapeHtml(p)}`,
    ),
    ...orderLines(lead),
    ...customerLines(lead),
    ...(request ? ['<b>Shu paytgacha tanlagani:</b>'] : []),
    ...productLines(lead, request?.notChosen),
    ...(price ? [price] : []),
    // ADR-058: finished goods, each with its sum (not in the price above)
    ...goodsLines(lead),
    ...modelLine(modelUrl),
    ...sourceLines(lead),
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

/** Telegram photo captions are limited to 1024 characters, counted without the markup. */
const CAPTION_LIMIT = 1024;
const shownLength = (html: string) =>
  html.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot);/g, '&').length;

const isPng = (bytes: Uint8Array) => bytes[0] === 0x89;
const pictureFile = (lead: LeadRecord, bytes: Uint8Array): [Blob, string] => [
  new Blob([bytes as BlobPart], { type: isPng(bytes) ? 'image/png' : 'image/jpeg' }),
  `${lead.id}.${isPng(bytes) ? 'png' : 'jpg'}`,
];
const pdfCaption = (lead: LeadRecord) => `📄 ${lead.id}: chizma, ichki o'lchamlar va 3D model`;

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
        ? pdfCaption(lead)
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
    if (renderPng && shownLength(text) <= CAPTION_LIMIT) {
      const form = new FormData();
      form.append('chat_id', this.config.chatId);
      form.append('caption', text);
      form.append('parse_mode', 'HTML');
      form.append('photo', ...pictureFile(lead, renderPng));
      try {
        await this.call('sendPhoto', form);
        return;
      } catch {
        // the photo is a bonus: fall back to the text message
      }
    }
    await this.sendText(text);
  }

  private async sendText(text: string): Promise<void> {
    await this.call(
      'sendMessage',
      JSON.stringify({ chat_id: this.config.chatId, text, parse_mode: 'HTML' }),
      { 'content-type': 'application/json' },
    );
  }

  /** 2 to 10 files in one message; the text under the first picture, or one under every document */
  private async sendAlbum(
    type: 'photo' | 'document',
    files: { file: [Blob, string]; caption?: string; html?: boolean }[],
  ): Promise<void> {
    const form = new FormData();
    form.append('chat_id', this.config.chatId);
    form.append(
      'media',
      JSON.stringify(
        files.map(({ caption, html }, i) => ({
          type,
          media: `attach://file${i}`,
          ...(caption ? { caption } : {}),
          ...(caption && html ? { parse_mode: 'HTML' } : {}),
        })),
      ),
    );
    files.forEach(({ file }, i) => form.append(`file${i}`, ...file));
    await this.call('sendMediaGroup', form);
  }

  /**
   * ADR-063: an order of several products: one message (the pictures as an album, the text under
   * it), then the drawings together. As with one product, only the text has to arrive: a picture
   * or a drawing that cannot be sent never fails the order.
   */
  async notifyOrder(order: OrderPart[], options: NotifyOptions = {}): Promise<void> {
    if (order.length === 1) return this.notify(order[0]!.lead, order[0]!.render, options);
    const leads = order.map((p) => p.lead);
    const text = orderText(
      leads,
      // the 3D page reads the sheet: an application that is not there has none
      (lead) => (options.unsaved ? undefined : this.config.modelUrl?.(lead)),
      options,
    );
    const pictures = order.flatMap(({ lead, render }) =>
      render ? [pictureFile(lead, render)] : [],
    );
    const fits = shownLength(text) <= CAPTION_LIMIT;
    // too long for a caption: the text first, as its own message, the pictures under it
    if (!fits || pictures.length === 0) await this.sendText(text);
    if (pictures.length > 0) {
      const caption = fits ? { caption: text, html: true } : {};
      try {
        if (pictures.length > 1)
          await this.sendAlbum(
            'photo',
            pictures.map((file, i) => ({ file, ...(i === 0 ? caption : {}) })),
          );
        else {
          const form = new FormData();
          form.append('chat_id', this.config.chatId);
          if (fits) {
            form.append('caption', text);
            form.append('parse_mode', 'HTML');
          }
          form.append('photo', ...pictures[0]!);
          await this.call('sendPhoto', form);
        }
      } catch {
        if (fits) await this.sendText(text);
      }
    }
    await this.sendOrderPdfs(leads);
  }

  private async sendOrderPdfs(leads: LeadRecord[]): Promise<void> {
    const made = await Promise.all(
      leads.map(async (lead) => ({ lead, pdf: await build(this.config.orderPdf, lead) })),
    );
    const files = made.flatMap(({ lead, pdf }) => (pdf ? [{ lead, pdf }] : []));
    try {
      if (files.length === 1)
        await this.sendDocument(this.config.chatId, files[0]!.lead, files[0]!.pdf, 'pdf');
      else if (files.length > 1)
        await this.sendAlbum(
          'document',
          files.map(({ lead, pdf }) => ({
            file: [
              new Blob([pdf as BlobPart], { type: 'application/pdf' }),
              `Dafna-${lead.id}.pdf`,
            ],
            caption: pdfCaption(lead),
          })),
        );
    } catch {
      // the order is told; a drawing can be opened on /manager
    }
  }
}
