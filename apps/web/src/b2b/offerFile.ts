import { B2B_URL } from './b2bApi';
import { DEMO_MARK, isDemo } from './demo';
import { photoOf, type Offer, type OfferRow } from './offer';
import { readPicture } from './pictureFile';
import type { Pictures } from './pictures';
import { NO_NAME, type CustomerRequest } from './requests';

/** the shop's pictures as they stand in the PDF; the shop lets only its own page read them */
async function shopPictures(rows: OfferRow[], fetchImpl: typeof fetch) {
  const names = [...new Set(rows.map((r) => r.image).filter(Boolean))];
  const read = async (name: string) => {
    try {
      const res = await fetchImpl(`${B2B_URL}?picture=${encodeURIComponent(name)}`);
      return res.ok ? ([name, await readPicture(await res.blob())] as const) : null;
    } catch {
      return null;
    }
  };
  return new Map((await Promise.all(names.map(read))).filter((x) => x !== null));
}

/** The PDF, and how many of the shop's pictures could not be put on it. */
export async function offerFile(
  request: CustomerRequest,
  offer: Pick<Offer, 'no' | 'at' | 'rows' | 'total'>,
  pictures: Pictures,
  fetchImpl: typeof fetch = fetch,
): Promise<{ file: File; missing: number }> {
  const [{ offerPdf }, shop] = await Promise.all([
    import('./offerPdf'),
    shopPictures(offer.rows, fetchImpl),
  ]);
  const demo = isDemo();
  const bytes = await offerPdf(
    request,
    offer,
    (r) => (r.image ? (shop.get(r.image) ?? null) : photoOf(r, pictures)),
    demo ? DEMO_MARK : undefined,
  );
  const name = `${demo ? 'Namuna, ' : ''}Dafna taklif, ${request.name.trim() || NO_NAME}, ${offer.no}-variant.pdf`;
  return {
    // what Windows allows in a file's name
    file: new File([bytes as BlobPart], name.replace(/[\\/:*?"<>|]+/g, ' '), {
      type: 'application/pdf',
    }),
    missing: offer.rows.filter((r) => r.image && !shop.has(r.image)).length,
  };
}
