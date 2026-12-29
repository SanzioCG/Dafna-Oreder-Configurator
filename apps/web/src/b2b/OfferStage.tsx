import { Copy, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { money } from '../manager/model';
import { LOGO_URL } from '../theme/ThemeProvider';
import { Button } from '../ui/Button';
import type { CostAnswer } from './b2bApi';
import { NumberField } from './CostPanel';
import { day } from './day';
import { Foot } from './Foot';
import { MAX_B2B_MARKUP } from './limits';
import { STATES, goodsText, rowsOf, sameRows, type Offer, type OfferState } from './offer';
import type { Pictures } from './pictures';
import { NO_NAME, type CustomerRequest, type RequestsState } from './requests';
import { sitePicture } from './siteGoods';

/**
 * The customer's price and the paper they get. Every paper given out is kept as it was; the
 * agreed one ends the work here, the order itself is placed in the CRM.
 */
export function OfferStage({
  state,
  request,
  cost,
  pictures,
}: {
  state: RequestsState;
  request: CustomerRequest;
  cost: CostAnswer;
  pictures: Pictures;
}) {
  const { t } = useI18n();
  const { report } = cost;
  const { offers, lines } = request;
  const rows = rowsOf(lines, report, t);
  const last = offers.at(-1);
  /** the number of the paper chosen in the list; null = the one the work stands at */
  const [looked, setLooked] = useState<number | null>(null);
  const [printing, setPrinting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const total = report?.sell ?? null;
  const ready = !cost.stale && !cost.error && total !== null && lines.length > 0;
  const fresh = !last || (ready && !sameRows(rows, last.rows));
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
  const share = report && report.total > 0 ? Math.round((report.demo / report.total) * 100) : 0;

  useEffect(() => {
    if (!printing) return;
    // the browser names the PDF after the page
    const { title } = document;
    document.title = `Dafna taklif, ${request.name || NO_NAME}, ${shown.no}`;
    window.print();
    document.title = title;
    setPrinting(false);
    // prints what is on screen once it is there
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printing]);

  const give = () => {
    if (total === null) return;
    state.note({ offers: [...offers, { ...draft, total, state: 'sent' }] });
    setLooked(null);
    setPrinting(true);
  };
  const answer = (to: OfferState) =>
    state.note({ offers: offers.map((o) => (o === shown ? { ...o, state: to } : o)) });
  const copy = async (o: Offer) => {
    try {
      await navigator.clipboard.writeText(goodsText(o));
      setCopied('Nusxa olindi');
    } catch {
      setCopied("Nusxa olinmadi, ro'yxatni varaqdan belgilab oling");
    }
  };

  const says =
    shown.state !== null
      ? shown.state === 'agreed'
        ? 'Kelishildi. Endi buyurtmani CRM da oching.'
        : `${STATES[shown.state]}${fresh ? `. Mebel yoki narx o'zgargan: ${draft.no}-variantni ham berish mumkin` : ''}`
      : lines.length === 0
        ? "Yetishmayapti: mebel qo'shilmagan"
        : request.markup === null
          ? 'Yetishmayapti: ustama foizi'
          : cost.error
            ? 'Narx hisoblanmadi. Internetni tekshiring'
            : !cost.stale && total === null
              ? "Ba'zi qatorlarning narxi to'liq emas, «Mebel» qadamida ko'ring"
              : null;

  return (
    <>
      <div className="b2b-offer">
        <aside className="b2b-offer-side" aria-label="Taklif sozlamalari">
          <label className="mgr-field">
            <span>Tannarxga ustama, %</span>
            {/* empty until the staff say it: nobody has confirmed a usual one */}
            <Markup value={request.markup} onChange={(markup) => state.note({ markup })} />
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
              Tannarxning {share}% sinov narxida. Haqiqiy narxlar kiritilmaguncha bu taklifni
              mijozga bermang.
            </p>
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
                  <small>Mebel yoki narx o&apos;zgargan, hali berilmagan</small>
                </button>
              )}
            </div>
          )}
          {copied && (
            <p className="mgr-sub" role="status">
              {copied}
            </p>
          )}
        </aside>
        <Sheet request={request} offer={shown} pictures={pictures} />
      </div>
      <Foot says={says}>
        {shown.state === null ? (
          <Button
            variant="primary"
            icon={<Printer className="mgr-icon" aria-hidden />}
            disabled={!ready}
            onClick={give}
            data-testid="b2b-give"
          >
            Taklifni PDF qilish
          </Button>
        ) : (
          <>
            <Button
              icon={<Printer className="mgr-icon" aria-hidden />}
              onClick={() => setPrinting(true)}
              data-testid="b2b-print"
            >
              PDF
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

/** a percent, or nothing yet */
function Markup({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
}) {
  const [empty, setEmpty] = useState(value === null);
  if (empty)
    return (
      <input
        type="text"
        inputMode="decimal"
        value=""
        placeholder="Foizni yozing"
        onChange={(e) => {
          const n = Number(e.target.value.replace(',', '.'));
          if (e.target.value.trim() === '' || !Number.isFinite(n) || n < 0) return;
          onChange(Math.min(MAX_B2B_MARKUP, n));
          setEmpty(false);
        }}
        data-testid="b2b-markup"
      />
    );
  return (
    <NumberField
      value={value ?? 0}
      min={0}
      max={MAX_B2B_MARKUP}
      onChange={onChange}
      testId="b2b-markup"
    />
  );
}

/** The page the customer gets; printed, it is all there is. */
function Sheet({
  request,
  offer,
  pictures,
}: {
  request: CustomerRequest;
  offer: { no: number; at: string; rows: Offer['rows']; total: number | null };
  pictures: Pictures;
}) {
  const so = (n: number | null) => (n === null ? '—' : money(n));
  return (
    <article className="b2b-sheet" data-testid="b2b-sheet">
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
            const picture = r.image ? sitePicture(r.image, 256) : pictures.byId(r.id);
            return (
              <tr key={r.id} data-under={r.each !== null || undefined}>
                <td>{picture && <img src={picture} alt="" />}</td>
                <td>
                  <strong>{r.title}</strong>
                  {r.about.map((a) => (
                    <small key={a}>{a}</small>
                  ))}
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
    </article>
  );
}
