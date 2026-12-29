import { Copy, PencilLine, Printer } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { money } from '../manager/model';
import { LOGO_URL } from '../theme/ThemeProvider';
import { Button } from '../ui/Button';
import type { CostAnswer } from './b2bApi';
import { Asked } from './Asked';
import { day } from './day';
import { DEMO_MARK, isDemo } from './demo';
import { Foot } from './Foot';
import { amount } from './labels';
import { MAX_B2B_MARKUP } from './limits';
import { offerFile } from './offerFile';
import {
  STATES,
  goodsText,
  photoOf,
  rowsOf,
  sameRows,
  type Offer,
  type OfferRow,
  type OfferState,
} from './offer';
import type { Pictures } from './pictures';
import type { CustomerRequest, RequestsState } from './requests';
import { saveFile } from './saveFile';
import { pictureUrl } from './outsideGoods';

/**
 * The customer's price and the paper they get. Every paper given out is kept as it was; the
 * agreed one ends the work here, the order itself is placed in the CRM.
 */
export function OfferStage({
  state,
  request,
  cost,
  pictures,
  fetchImpl,
}: {
  state: RequestsState;
  request: CustomerRequest;
  cost: CostAnswer;
  pictures: Pictures;
  fetchImpl?: typeof fetch;
}) {
  const { t } = useI18n();
  const { report } = cost;
  const { offers, lines } = request;
  const rows = rowsOf(lines, report, t);
  const last = offers.at(-1);
  /** the number of the paper chosen in the list; null = the one the work stands at */
  const [looked, setLooked] = useState<number | null>(null);
  const [making, setMaking] = useState(false);
  /** what has just been done */
  const [note, setNote] = useState<string | null>(null);
  const total = report?.sell ?? null;
  const office = report?.officeMarkup ?? null;
  const ready = !cost.stale && !cost.error && total !== null && lines.length > 0;
  /** a picture drawn since the last paper, of the same furniture too */
  const redrawn = !!last?.rows.some((r) => photoOf(r, pictures) !== pictures.byId(r.id));
  const fresh = !last || (ready && (redrawn || !sameRows(rows, last.rows)));
  const draft: Omit<Offer, 'total' | 'state'> & { total: number | null; state: null } = {
    no: (last?.no ?? 0) + 1,
    at: new Date().toISOString(),
    state: null,
    rows,
    total,
  };
  // a paper waiting for its answer stays in sight: 1C's prices may move while it waits
  const shown =
    looked === draft.no && fresh
      ? draft
      : (offers.find((o) => o.no === looked) ??
        (fresh && (!last || last.state === 'change') ? draft : last!));
  /** changed since its picture was drawn: the paper would show the furniture of before */
  const outdated =
    shown.state === null
      ? lines.filter((l) => l.kind !== 'goods' && pictures.of(l)?.old).length
      : 0;
  const share = report && report.total > 0 ? Math.round((report.demo / report.total) * 100) : 0;

  /** the file goes to the downloads; a paper counts as given out once there is one */
  const pdf = async (o: Pick<Offer, 'no' | 'at' | 'rows' | 'total'>, then?: () => void) => {
    setMaking(true);
    setNote(null);
    try {
      const { file, missing } = await offerFile(request, o, pictures, fetchImpl);
      saveFile(file);
      setNote(
        missing > 0
          ? `PDF yuklandi, lekin ${missing} ta mahsulotning rasmi saytdan olinmadi`
          : 'PDF yuklandi',
      );
      then?.();
    } catch {
      setNote("PDF chiqmadi. Qayta urinib ko'ring");
    }
    setMaking(false);
  };
  const give = () => {
    if (total === null) return;
    void pdf({ ...draft, total }, () => {
      // the paper keeps the pictures it was given with
      const given = rows.map((r) =>
        r.image ? r : { ...r, photo: pictures.keep(r.id, `${r.id}/${draft.no}`) },
      );
      state.give(request.id, { ...draft, rows: given, total, state: 'sent' });
      setLooked(null);
    });
  };
  const change = (patch: Partial<Offer>) =>
    state.note({ offers: offers.map((o) => (o === shown ? { ...o, ...patch } : o)) });
  const answer = (to: OfferState) => change({ state: to });
  const copy = async (o: Offer) => {
    try {
      await navigator.clipboard.writeText(goodsText(o));
      setNote('Nusxa olindi');
    } catch {
      setNote("Nusxa olinmadi, ro'yxatni varaqdan belgilab oling");
    }
  };

  /** what keeps the offer from having a price, by name */
  const priceless = [
    ...new Set(rows.filter((r) => r.price === null).map((r) => `«${r.title}»`)),
  ].join(', ');
  const says =
    shown.state !== null
      ? shown.state === 'agreed'
        ? 'Kelishildi. Endi buyurtmani CRM da oching.'
        : `${STATES[shown.state]}${fresh ? `. Mebel, narx yoki rasm o'zgargan: ${draft.no}-variantni ham berish mumkin` : ''}`
      : lines.length === 0
        ? "Yetishmayapti: mebel qo'shilmagan"
        : cost.error
          ? 'Narx hisoblanmadi. Internetni tekshiring'
          : report && !cost.stale && request.markup === null && office === null
            ? "Yetishmayapti: ustama foizi. Bosh menejer uni «Foyda va narx» bo'limida kiritadi"
            : !cost.stale && total === null
              ? `Narxi to'liq emas: ${priceless}. «Mebel» qadamida ochib ko'ring`
              : null;

  return (
    <>
      <Asked request={request} answered={shown === last} />
      <div className="b2b-offer">
        <aside className="b2b-offer-side" aria-label="Taklif sozlamalari">
          <label className="mgr-field">
            <span>Tannarxga ustama, %</span>
            {/* the office's own ("Foyda va narx") until the staff write another for this customer */}
            <Markup
              key={request.id}
              value={request.markup}
              office={office}
              onChange={(markup) => state.note({ markup })}
            />
            {office !== null && (
              <small className="mgr-sub" data-testid="b2b-office-markup">
                {request.markup === null
                  ? "Boshqaruv sahifasidan olindi. Shu mijozga boshqacha bo'lsa, yozing."
                  : `Boshqaruv sahifasida ${amount(office)}%. Unga qaytish uchun katakni bo'shating.`}
              </small>
            )}
          </label>
          <p className="mgr-sub">
            Mebel narxi 1 000 so&apos;mgacha yaxlitlanadi. dafna.uz mahsulotlari saytdagi narxida
            qoladi.
          </p>
          <dl>
            <div>
              <dt>Tannarx, faqat sizga ko&apos;rinadi</dt>
              <dd>{report ? `${money(report.total)} so'm` : '—'}</dd>
            </div>
            <div>
              <dt>Mijozga</dt>
              <dd data-testid="b2b-sell">{total !== null ? `${money(total)} so'm` : '—'}</dd>
            </div>
          </dl>
          {share > 0 && (
            <p className="b2b-trust" role="note">
              <span>
                {' '}
                Tannarxning {share}% sinov narxida. Haqiqiy narxlar kiritilmaguncha bu taklifni
                mijozga bermang.{' '}
                <a href="/manager#narxlar" target="_blank" rel="noreferrer">
                  Real narxlarni kiritish
                </a>
              </span>{' '}
            </p>
          )}
          {outdated > 0 && (
            <div className="b2b-trust" role="note" data-testid="b2b-outdated">
              <div>
                <p>{outdated} ta mebel o&apos;zgargan, rasmi esa eski.</p>
                <button type="button" className="mgr-link" onClick={() => state.go('pictures')}>
                  Rasmlarni yangilash
                </button>
              </div>
            </div>
          )}
          {offers.length > 0 && (
            <div className="b2b-variants" role="group" aria-label="Berilgan variantlar">
              {offers.map((o) => (
                <button
                  key={o.no}
                  type="button"
                  aria-pressed={o === shown}
                  onClick={() => setLooked(o.no)}
                  data-testid="b2b-variant"
                >
                  <span>
                    {o.no}-variant, {day(o.at)}
                  </span>
                  <small>
                    {money(o.total)} so&apos;m, {STATES[o.state]}
                  </small>
                </button>
              ))}
              {fresh && (
                <button
                  type="button"
                  aria-pressed={shown === draft}
                  onClick={() => setLooked(draft.no)}
                >
                  <span>{draft.no}-variant, yangi</span>
                  <small>Mebel, narx yoki rasm o&apos;zgargan, hali berilmagan</small>
                </button>
              )}
            </div>
          )}
          {shown.state === 'change' && (
            <label className="mgr-field">
              <span>Mijoz nimani o&apos;zgartirishni so&apos;radi</span>
              <textarea
                key={shown.no}
                rows={4}
                autoFocus={!(shown as Offer).feedback}
                value={(shown as Offer).feedback ?? ''}
                placeholder="Masalan: stol 1400 bo'lsin, rangi ochroq, 2 ta kreslo kam"
                maxLength={2000}
                onChange={(e) => change({ feedback: e.target.value })}
                data-testid="b2b-feedback"
              />
            </label>
          )}
          {note && (
            <p className="mgr-sub" role="status">
              {note}
            </p>
          )}
        </aside>
        <Sheet
          request={request}
          offer={shown}
          pictures={pictures}
          // what was given before stays as it was: only the newest leads to its furniture
          editable={(id) => (shown === draft || shown === last) && lines.some((l) => l.id === id)}
          onEdit={state.select}
        />
      </div>
      <Foot says={says}>
        {shown.state === null ? (
          <Button
            variant="primary"
            icon={<Printer className="mgr-icon" aria-hidden />}
            disabled={!ready || making}
            onClick={give}
            data-testid="b2b-give"
          >
            {making ? 'PDF tayyorlanmoqda…' : 'Taklifni PDF qilish'}
          </Button>
        ) : (
          <>
            <Button
              icon={<Printer className="mgr-icon" aria-hidden />}
              disabled={making}
              onClick={() => void pdf(shown as Offer)}
              data-testid="b2b-print"
            >
              {making ? 'PDF tayyorlanmoqda…' : 'PDF'}
            </Button>
            {shown.state === 'agreed' ? (
              <>
                <Button onClick={() => answer('sent')}>Kelishuvni bekor qilish</Button>
                <Button
                  variant="primary"
                  icon={<Copy className="mgr-icon" aria-hidden />}
                  onClick={() => void copy(shown)}
                  data-testid="b2b-goods-copy"
                >
                  Tovarlar ro&apos;yxatini nusxalash
                </Button>
              </>
            ) : (
              <>
                {shown.state === 'sent' && (
                  <Button onClick={() => answer('change')} data-testid="b2b-change">
                    O&apos;zgartirish so&apos;radi
                  </Button>
                )}
                {shown.state === 'change' && shown === last && !fresh && (
                  <Button variant="primary" onClick={() => state.go('furniture')}>
                    Mebelni o&apos;zgartirish
                  </Button>
                )}
                <Button
                  variant={shown.state === 'sent' ? 'primary' : 'secondary'}
                  onClick={() => answer('agreed')}
                  data-testid="b2b-agreed"
                >
                  Mijoz rozi bo&apos;ldi
                </Button>
              </>
            )}
          </>
        )}
      </Foot>
    </>
  );
}

/** this customer's own percent; empty = the office's, which stands in the field in grey */
function Markup({
  value,
  office,
  onChange,
}: {
  value: number | null;
  office: number | null;
  onChange: (n: number | null) => void;
}) {
  const [text, setText] = useState(value === null ? '' : amount(value));
  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      placeholder={office === null ? 'Foizni yozing' : amount(office)}
      onChange={(e) => {
        const typed = e.target.value.replace(/[^\d.,]/g, '');
        const n = Number(typed.replace(',', '.'));
        if (typed !== '' && !Number.isFinite(n)) return;
        setText(n > MAX_B2B_MARKUP ? amount(MAX_B2B_MARKUP) : typed);
        onChange(typed === '' ? null : Math.min(MAX_B2B_MARKUP, n));
      }}
      data-testid="b2b-markup"
    />
  );
}

/** What the customer gets, as the PDF will say it (offerPdf.ts). */
function Sheet({
  request,
  offer,
  pictures,
  editable,
  onEdit,
}: {
  request: CustomerRequest;
  offer: { no: number; at: string; rows: Offer['rows']; total: number | null };
  pictures: Pictures;
  editable: (id: string) => boolean;
  /** opens its size, colour and fittings with the 3D beside them */
  onEdit: (id: string) => void;
}) {
  const so = (n: number | null) => (n === null ? '—' : money(n));
  const pictureOf = (r: OfferRow) => (r.image ? pictureUrl(r.image, 256) : photoOf(r, pictures));
  // as in the PDF: with no pictures at all there is no column for them
  const pictured = offer.rows.some((r) => pictureOf(r));
  return (
    <article className="b2b-sheet" data-pictured={pictured || undefined} data-testid="b2b-sheet">
      <header>
        <img src={LOGO_URL.light} alt="Dafna" />
        <p>
          {day(offer.at)}
          <br />
          {offer.no}-variant
        </p>
      </header>
      <h2>Narx taklifi</h2>
      {(request.name || request.who) && (
        <p>{[request.name, request.who].filter(Boolean).join(', ')}</p>
      )}
      <table>
        <thead>
          <tr>
            <th colSpan={2}>Mahsulot</th>
            <th>Soni</th>
            <th>Narxi, so&apos;m</th>
            <th>Jami, so&apos;m</th>
          </tr>
        </thead>
        <tbody>
          {offer.rows.map((r) => {
            const picture = pictureOf(r);
            return (
              <tr
                key={r.id}
                data-under={r.each !== null || undefined}
                data-large={(!r.image && r.each === null) || undefined}
              >
                <td>{picture && <img src={picture} alt="" />}</td>
                <td>
                  <strong>{r.title}</strong>
                  {r.about.map((a) => (
                    <small key={a}>{a}</small>
                  ))}
                  {editable(r.id) && (
                    <button
                      type="button"
                      onClick={() => onEdit(r.id)}
                      aria-label={`${r.title}: o'zgartirish`}
                      data-testid="b2b-sheet-edit"
                    >
                      <PencilLine className="mgr-icon" aria-hidden />
                      O&apos;zgartirish
                    </button>
                  )}
                </td>
                <td>{r.quantity}</td>
                <td>{so(r.price)}</td>
                <td>{so(r.price === null ? null : r.price * r.quantity)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="b2b-sheet-total">
        <span>Jami</span>
        <strong>{offer.total === null ? '—' : `${money(offer.total)} so'm`}</strong>
      </p>
      {isDemo() && <p className="b2b-sheet-mark">{DEMO_MARK}</p>}
    </article>
  );
}
