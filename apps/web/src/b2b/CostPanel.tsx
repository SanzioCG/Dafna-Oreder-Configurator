import type { CostGroup, PieceLine } from '@dafna/engine';
import {
  Copy,
  Plus,
  ArrowLeftRight,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import type { CostAnswer } from './b2bApi';
import { MAX_B2B_ADDED } from './limits';
import { NOTES, SOURCE, amount, lineName, unitName } from './labels';
import type { B2bLine, Changes, ErpPickRef, ErpWhat, LineCost } from './request';
import { countIn, lineTitle, mostOf, ourName, withCount } from './requestState';

const GROUPS: { id: CostGroup; label: string }[] = [
  { id: 'goods', label: 'Mahsulot' },
  { id: 'board', label: 'Plita' },
  { id: 'edge', label: 'Kromka' },
  { id: 'hardware', label: 'Furnitura' },
  { id: 'work', label: 'Ishlar' },
];

const ERRORS: Record<string, string> = {
  unauthorized: 'Kirish muddati tugadi. Sahifani yangilab, qayta kiring',
  forbidden: "Tannarxni ko'rishga ruxsat yo'q",
  rate_limited: "So'rovlar juda ko'p. Bir necha daqiqadan keyin urinib ko'ring",
};

/** what a 1C item is looked for: in the place of `own` (one of ours), or one more */
export interface Wanted {
  what: ErpWhat;
  own: string | null;
  title: string;
}

/** What the chosen line costs to make, item by item; any item may be changed for one of 1C. */
export function CostPanel({
  line,
  size,
  cost,
  onChange,
  onWant,
  onItems,
  onCopy,
  onRemove,
}: {
  line: B2bLine;
  size: string | null;
  cost: CostAnswer;
  onChange: (l: B2bLine) => void;
  onWant: (w: Wanted) => void;
  onItems: () => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const r = cost.report?.lines.find((l) => l.id === line.id) ?? null;
  const change = (c: Partial<Changes>) => onChange({ ...line, ...c } as B2bLine);
  return (
    <section className="b2b-cost" aria-label="Tannarx">
      <div className="b2b-cost-head">
        <div>
          <h2>{lineTitle(line)}</h2>
          {size && <p className="mgr-sub">{size} mm</p>}
        </div>
        <button
          type="button"
          className="b2b-icon-btn"
          aria-label="Nusxa olish"
          title="Nusxa olish"
          onClick={onCopy}
        >
          <Copy className="mgr-icon" aria-hidden />
        </button>
        <button
          type="button"
          className="b2b-icon-btn"
          aria-label="So'rovdan olib tashlash"
          title="So'rovdan olib tashlash"
          onClick={onRemove}
          data-testid="b2b-remove"
        >
          <Trash2 className="mgr-icon" aria-hidden />
        </button>
      </div>
      {cost.error && (
        <div className="b2b-failed" role="alert">
          <p className="mgr-error">
            {ERRORS[cost.error] ??
              "Tannarx hisoblanmadi. Internetni tekshirib, qayta urinib ko'ring"}
          </p>
          <Button onClick={cost.retry}>Qayta urinish</Button>
        </div>
      )}
      <div className="b2b-total" data-stale={cost.stale || undefined} aria-live="polite">
        <div>
          <span>Tannarx, 1 dona</span>
          <strong data-testid="b2b-total">{r ? `${money(r.cost.total)} so'm` : '—'}</strong>
        </div>
        <label>
          <span>{line.kind === 'goods' && line.to ? 'Har biriga' : 'Soni'}</span>
          <NumberField
            value={countIn(line)}
            min={1}
            max={mostOf(line)}
            onChange={(n) => onChange(withCount(line, Math.round(n)))}
            testId="b2b-quantity"
          />
        </label>
        {line.quantity > 1 && (
          <div>
            <span>Jami, {line.quantity} dona</span>
            <strong className="b2b-order" data-testid="b2b-order">
              {r ? `${money(r.cost.total * line.quantity)} so'm` : '—'}
            </strong>
          </div>
        )}
        {r && r.sell !== null && (
          <div>
            <span>Mijozga, 1 dona</span>
            <strong className="b2b-order" data-testid="b2b-line-sell">
              {money(r.sell)} so&apos;m
            </strong>
          </div>
        )}
        {r && r.cost.alone > r.cost.total && (
          <p className="mgr-sub">
            Yakka o&apos;zi qilinsa {money(r.cost.alone)} so&apos;m. Butun so&apos;rov birga
            kesilganda plita kamroq ketadi.
          </p>
        )}
      </div>
      {r && <Trust cost={r} erpFailed={cost.report!.erpFailed} />}
      {r &&
        GROUPS.map(({ id, label }) => {
          const lines = r.cost.lines.filter((l) => l.group === id);
          if (lines.length === 0) return null;
          return (
            <div className="b2b-group" key={id} data-testid={`b2b-group-${id}`}>
              <h3>
                <span>{label}</span>
                <span>{money(lines.reduce((s, l) => s + (l.on ? l.cost : 0), 0))}</span>
              </h3>
              <ul>
                {lines.map((l) => (
                  <Item
                    key={`${l.item}-${l.own ?? l.ref}-${l.added ?? ''}`}
                    item={l}
                    changes={line.kind === 'goods' ? null : line}
                    onChange={change}
                    onWant={onWant}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      {line.kind !== 'goods' && (
        <Button
          icon={<Plus className="mgr-icon" aria-hidden />}
          onClick={() =>
            onWant({ what: 'hardware', own: null, title: "1C dan furnitura qo'shish" })
          }
          disabled={line.added.length >= MAX_B2B_ADDED}
          data-testid="b2b-hw-add"
        >
          1C dan furnitura qo&apos;shish
        </Button>
      )}
      {r && r.uncounted.length > 0 && (
        <p className="mgr-sub" data-testid="b2b-uncounted">
          Hali hisobda yo&apos;q:{' '}
          {r.uncounted.map((u) => `${ourName(u.ref)} (${u.qty} ta)`).join(', ')}.
        </p>
      )}
      {line.kind === 'own' && (
        <p className="mgr-sub">
          Vint va biriktirgichlar hisobda yo&apos;q. Konstruksiya taxminiy, kesishga berishdan oldin
          konstruktor tekshiradi.
        </p>
      )}
      <Button
        icon={<SlidersHorizontal className="mgr-icon" aria-hidden />}
        onClick={onItems}
        data-testid="b2b-items-open"
      >
        Hisobga nimalar kirishini tanlash
      </Button>
    </section>
  );
}

/** a number typed freely; it counts once it is one within its limits */
export function NumberField({
  value,
  min,
  max,
  onChange,
  testId,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  testId?: string;
  label?: string;
}) {
  const [text, setText] = useState(amount(value));
  const sent = useRef(value);
  useEffect(() => {
    // changed from outside, not by this field
    if (sent.current !== value) setText(amount(value));
    sent.current = value;
  }, [value]);
  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      aria-label={label}
      onChange={(e) => {
        const typed = e.target.value.replace(/[^\d.,]/g, '');
        const n = Math.min(max, Number(typed.replace(',', '.')));
        const ok = typed !== '' && Number.isFinite(n) && n >= min;
        setText(ok && n === max ? amount(n) : typed);
        if (ok) {
          sent.current = n;
          onChange(n);
        }
      }}
      onBlur={() => setText(amount(value))}
      data-testid={testId}
    />
  );
}

/** How far the number can be trusted. */
function Trust({
  cost: { cost, problems, notes },
  erpFailed,
}: {
  cost: LineCost;
  erpFailed: boolean;
}) {
  const share = cost.total > 0 ? Math.round((cost.demo / cost.total) * 100) : 0;
  const boards = problems.filter((p) => p !== 'configuration');
  const says = [
    cost.demo > 0 && (
      <>
        <strong>{share > 0 ? `${share}%` : '1% dan kami'} sinov narxida.</strong> Mijozga bu raqam
        bilan narx aytmang.
      </>
    ),
    cost.lines.some((l) => l.source === 'site') && <>Bu saytdagi sotuv narxi, tannarx emas.</>,
    cost.unpriced > 0 && <>{cost.unpriced} ta bandning narxi yo&apos;q, hisobda 0 turibdi.</>,
    erpFailed && <>1C javob bermadi, undan olingan narxlar 0 turibdi.</>,
    problems.includes('configuration') && <>Bu o&apos;lchamda mebel yig&apos;ilmaydi.</>,
    boards.length > 0 && (
      <>Detal listga sig&apos;maydi, hisob to&apos;liq emas: {boards.length} ta detal.</>
    ),
    ...notes.map((n) => NOTES[n]),
  ].filter(Boolean);
  if (says.length === 0) return null;
  return (
    <div className="b2b-trust" role="note" data-testid="b2b-trust">
      <TriangleAlert className="mgr-icon" aria-hidden />
      <div>
        {says.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
      </div>
    </div>
  );
}

const PIECE = /^(шт|штук|dona)/i;
const METRE = /^(м|m|пог|п\.?\s?м)\.?$|пог/i;
/** 1C counts it in something else than the line: how much is in one must be told */
const unlike = (l: PieceLine, pick: ErpPickRef) =>
  pick.per !== 1 ||
  !(l.unit === 'm' ? METRE : l.unit === 'pcs' ? PIECE : /пар|компл/i).test(pick.unit.trim());

function Item({
  item: l,
  changes,
  onChange,
  onWant,
}: {
  item: PieceLine;
  changes: Changes | null;
  onChange: (c: Partial<Changes>) => void;
  onWant: (w: Wanted) => void;
}) {
  const source = SOURCE[l.source];
  const pick = l.own ? changes?.swap[l.own] : undefined;
  const added = l.added !== undefined ? changes?.added[l.added] : undefined;
  const what: ErpWhat = l.group === 'board' ? 'board' : l.group === 'edge' ? 'edge' : 'hardware';
  const { own } = l;
  const count = l.group === 'hardware' && changes !== null;
  const setCount = (n: number) => {
    if (added)
      onChange({ added: changes!.added.map((a, i) => (i === l.added ? { ...a, qty: n } : a)) });
    else if (own) onChange({ counts: { ...changes!.counts, [own]: n } });
  };
  const restore = () => {
    if (added) return onChange({ added: changes!.added.filter((_, i) => i !== l.added) });
    onChange({
      // two boards of ours may stand on one 1C board: the line is both
      swap: Object.fromEntries(
        Object.entries(changes!.swap).filter(([, p]) => !pick || p.key !== pick.key),
      ),
      counts: Object.fromEntries(Object.entries(changes!.counts).filter(([k]) => k !== own)),
    });
  };
  const how =
    l.unit === 'pct'
      ? `xarajatlardan ${amount(l.unitPrice)}%`
      : l.unit === 'product'
        ? '1 mahsulotga'
        : l.sheets !== undefined
          ? `${amount(l.sheets)} list × ${money(l.unitPrice)}`
          : `${count ? '' : `${amount(l.qty)} `}${added ? added.pick.unit || 'dona' : unitName(l)} × ${money(l.unitPrice)}`;
  return (
    <li data-off={!l.on || undefined} data-testid={`b2b-item-line-${own ?? l.ref}`}>
      <span className="b2b-line-name">
        {lineName(l)}
        <small>
          {count && (
            <NumberField
              value={l.qty}
              min={0}
              max={10_000}
              onChange={setCount}
              label={`${lineName(l)}: soni`}
            />
          )}
          {how}
          {l.on ? (
            <em className={`b2b-tag ${l.source}`} title={source.title}>
              {source.label}
            </em>
          ) : (
            <em className="b2b-tag">hisobga olinmaydi</em>
          )}
        </small>
        {pick && l.group !== 'board' && unlike(l, pick) && (
          <small>
            1 {pick.unit || 'dona'} =
            <NumberField
              value={pick.per}
              min={0.01}
              max={100_000}
              onChange={(per) => onChange({ swap: { ...changes!.swap, [own!]: { ...pick, per } } })}
              label={`1 ${pick.unit} ichida nechta`}
            />
            {unitName(l)}
          </small>
        )}
      </span>
      <span className="b2b-line-cost">{l.on ? money(l.cost) : '—'}</span>
      {changes && own && (
        <button
          type="button"
          className="b2b-line-btn"
          aria-label={`${lineName(l)}: 1C dan almashtirish`}
          title="1C dan almashtirish"
          onClick={() => onWant({ what, own, title: `Almashtirish: ${ourName(own)}` })}
          data-testid={`b2b-swap-${own}`}
        >
          <ArrowLeftRight className="mgr-icon" aria-hidden />
        </button>
      )}
      {changes && (added || pick || l.counted) && (
        <button
          type="button"
          className="b2b-line-btn"
          aria-label={added ? `${lineName(l)}: olib tashlash` : `${lineName(l)}: asliga qaytarish`}
          title={added ? 'Olib tashlash' : 'Asliga qaytarish'}
          onClick={restore}
        >
          {added ? (
            <Trash2 className="mgr-icon" aria-hidden />
          ) : (
            <Undo2 className="mgr-icon" aria-hidden />
          )}
        </button>
      )}
    </li>
  );
}
