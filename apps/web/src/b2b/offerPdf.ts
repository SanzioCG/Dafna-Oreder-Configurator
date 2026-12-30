import { PDFDocument, type PDFImage } from 'pdf-lib';
import { INK, LINE, MUTED, Writer, drawLogo, loadFonts, logoHeight } from '../../server/pdfKit';
import { money } from '../manager/model';
import { day } from './day';
import { infoLines, type Offer, type OfferRow } from './offer';

/**
 * ADR-048, update 2026-12-29: the offer as a PDF file, made in the browser: who the customer is
 * stays there. Loaded only when an offer is made (the fonts are large). It says what the sheet on
 * the page says, no cost and no markup.
 */

/** the columns, from the right edge of each */
const RIGHT = Writer.W - Writer.M;
const COUNT = RIGHT - 170;
const PRICE = RIGHT - 85;
const LOWEST = Writer.M + 24;
/** every picture stands in the same square, furniture and goods alike (founder 2026-12-30) */
const PICTURE = 88;
/** where the text of a line under the total starts */
const INFO = 84;

export async function offerPdf(
  to: { name: string; who: string },
  offer: Pick<Offer, 'no' | 'at' | 'rows' | 'total' | 'info'>,
  /** a JPEG as a data URL; null = none */
  pictureOf: (r: OfferRow) => string | null,
  /** said on every page */
  mark?: string,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const w = new Writer(doc, await loadFonts(doc));
  doc.setTitle(`Dafna, narx taklifi, ${offer.no}-variant`);
  w.newPage();

  drawLogo(w, Writer.M, w.y, 104);
  w.text(day(offer.at), RIGHT, w.y - 9, { size: 10, align: 'right' });
  w.text(`${offer.no}-variant`, RIGHT, w.y - 23, { size: 10, align: 'right', color: MUTED });
  w.y -= logoHeight(104) + 40;
  w.text('Narx taklifi', Writer.M, w.y, { size: 22, bold: true });
  const who = [to.name, to.who].map((s) => s.trim()).filter(Boolean);
  if (who.length > 0) {
    w.y -= 20;
    w.text(who.join(', '), Writer.M, w.y, { size: 12, maxWidth: RIGHT - Writer.M });
  }
  w.y -= 28;

  const heads = () => {
    const o = { size: 9, color: MUTED };
    w.text('Mahsulot', Writer.M, w.y, o);
    w.text('Soni', COUNT, w.y, { ...o, align: 'right' });
    w.text("Narxi, so'm", PRICE, w.y, { ...o, align: 'right' });
    w.text("Jami, so'm", RIGHT, w.y, { ...o, align: 'right' });
    w.y -= 7;
    w.line(Writer.M, w.y, RIGHT, w.y, INK, 0.8);
  };
  heads();

  // no pictures at all: their column would be an empty hole
  const textX = offer.rows.some((r) => pictureOf(r)) ? Writer.M + PICTURE + 14 : Writer.M;
  const images = new Map<string, PDFImage>();
  for (const r of offer.rows) {
    const data = pictureOf(r);
    let image: PDFImage | null = null;
    if (data) {
      image = images.get(data) ?? (await doc.embedJpg(data));
      images.set(data, image);
    }
    const lines = [
      ...split(w, r.title, 11, true, COUNT - 30 - textX).map((text) => ({ text, bold: true })),
      ...r.about.flatMap((a) =>
        split(w, a, 9, false, COUNT - 30 - textX).map((text) => ({ text, bold: false })),
      ),
    ];
    const texts = lines.reduce((s, l) => s + (l.bold ? 15 : 13), 0);
    const high = Math.max(image ? PICTURE : 0, texts) + 16;
    if (w.y - high < LOWEST) {
      w.newPage();
      w.y -= 10;
      heads();
    }
    const middle = w.y - high / 2;
    if (image) {
      const fit = image.scaleToFit(PICTURE, PICTURE);
      w.page.drawImage(image, {
        x: Writer.M + (PICTURE - fit.width) / 2,
        y: middle - fit.height / 2,
        ...fit,
      });
    }
    let y = middle + texts / 2;
    for (const l of lines) {
      y -= l.bold ? 15 : 13;
      w.text(l.text, textX, y + 4, l.bold ? { size: 11, bold: true } : { size: 9, color: MUTED });
    }
    const at = { size: 10, align: 'right' as const };
    const price = r.price ?? 0;
    w.text(String(r.quantity), COUNT, middle - 3.5, at);
    w.text(money(price), PRICE, middle - 3.5, at);
    w.text(money(price * r.quantity), RIGHT, middle - 3.5, { ...at, bold: true });
    w.y -= high;
    w.line(Writer.M, w.y, RIGHT, w.y, LINE, 0.5);
  }

  if (w.y - 40 < LOWEST) w.newPage();
  w.y -= 28;
  w.text('Jami', Writer.M, w.y, { size: 14 });
  w.text(`${money(offer.total)} so'm`, RIGHT, w.y, { size: 16, bold: true, align: 'right' });

  // ADR-060: the phone, the terms: as the office typed them on /manager
  const info = infoLines(offer.info).map(({ label, text }) => ({
    label,
    lines: split(w, text, 10, false, RIGHT - Writer.M - INFO),
  }));
  // read as one piece: they go to the next page together
  const tall = info.reduce((s, i) => s + i.lines.length * 14 + 4, 0);
  if (w.y - 28 - tall < LOWEST - 14) w.newPage();
  else w.y -= 28 - 10;
  w.y -= 10;
  for (const { label, lines } of info) {
    w.text(label, Writer.M, w.y, { size: 10, color: MUTED });
    for (const l of lines) {
      w.text(l, Writer.M + INFO, w.y, { size: 10 });
      w.y -= 14;
    }
    w.y -= 4;
  }

  if (mark)
    for (const page of w.pages) {
      w.page = page;
      w.text(mark, Writer.M, Writer.M - 10, { size: 10, bold: true });
    }
  if (w.pages.length > 1)
    w.pages.forEach((page, i) => {
      w.page = page;
      w.text(`${i + 1} / ${w.pages.length}`, RIGHT, Writer.M - 10, {
        size: 8,
        color: MUTED,
        align: 'right',
      });
    });
  return doc.save();
}

/** by words, no line wider than `most` points */
function split(w: Writer, text: string, size: number, bold: boolean, most: number): string[] {
  const out: string[] = [];
  for (const word of text.split(' ')) {
    const last = out.at(-1);
    if (last !== undefined && w.width(`${last} ${word}`, size, bold) <= most)
      out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}
