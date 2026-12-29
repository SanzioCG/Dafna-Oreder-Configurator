import { allMaterials, getMaterial } from '@dafna/engine';
import { Link2, Palette, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import { chipBackground } from '../ui/MaterialSwatch';
import type { CostAnswer } from './b2bApi';
import { coloursFor, coloursOf, type ColourOffer } from './colours';
import { Dialog } from './Dialog';
import { Quantity } from './Quantity';
import type { B2bLine, LineCost } from './request';
import { countOf } from './AllRequests';
import type { RequestsState } from './requests';
import { countIn, lineTitle, mostOf, useLineView, withCount } from './requestState';
import { RequestSum } from './RequestStrip';
import { Thumb } from './Thumb';

const swatch = (id: string) =>
  chipBackground(id, getMaterial(allMaterials, id)?.colorHex ?? '#cccccc');

/** A customer's request as a list: every thing with its picture, colour, quantity and cost. */
export function RequestList({
  state,
  cost,
  onAdd,
}: {
  state: RequestsState;
  cost: CostAnswer;
  onAdd: (to: B2bLine | null) => void;
}) {
  const { t } = useI18n();
  const { lines } = state;
  const request = state.current!;
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [painting, setPainting] = useState(false);
  // a line taken out since is no longer marked
  const chosen = lines.filter((l) => marked.has(l.id));
  const mark = (id: string) =>
    setMarked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const paint = (o: ColourOffer) => {
    const tops = o.lines.filter((p) => p.topKept).length;
    state.updateAll(
      o.lines.map((p) => p.line),
      `${o.lines.length} ta mebel rangi: ${t(o.colour)}` +
        (tops > 0 ? `. ${tops} tasida stol usti o'z rangida qoldi` : ''),
    );
    setPainting(false);
    setMarked(new Set());
  };
  return (
    <>
      <div className="b2b-list-head">
        <Button
          variant={lines.length === 0 ? 'primary' : 'secondary'}
          icon={<Plus className="mgr-icon" aria-hidden />}
          onClick={() => onAdd(null)}
          data-testid="b2b-add"
        >
          Narsa qo&apos;shish
        </Button>
        {lines.length > 0 && <RequestSum lines={lines} cost={cost} />}
      </div>
      {request.lost > 0 && (
        <div className="b2b-trust" role="note" data-testid="b2b-lost">
          <p>
            {request.lost} ta qator olib tashlandi: modeli yoki plitasi yangilangan. Kerak
            bo&apos;lsa qaytadan qo&apos;shing.
          </p>
          <button type="button" className="mgr-link" onClick={() => state.note({ lost: 0 })}>
            Tushunarli
          </button>
        </div>
      )}
      {cost.error && (
        <div className="b2b-failed" role="alert">
          <p className="mgr-error">
            Tannarx hisoblanmadi. Internetni tekshirib, qayta urinib ko&apos;ring
          </p>
          <Button onClick={cost.retry}>Qayta urinish</Button>
        </div>
      )}
      {lines.length === 0 ? (
        <div className="b2b-empty">
          <h2>So&apos;rov bo&apos;sh</h2>
          <p>
            Kolleksiya, B2B mebeli va tayyor mahsulotlarni bitta oynadan, soni bilan birga
            qo&apos;shing.
          </p>
        </div>
      ) : (
        <div className="b2b-list">
          <label className="b2b-all">
            <input
              type="checkbox"
              checked={chosen.length === lines.length}
              onChange={() =>
                setMarked(new Set(chosen.length === lines.length ? [] : lines.map((l) => l.id)))
              }
              data-testid="b2b-all"
            />
            Hammasini belgilash
          </label>
          <ul>
            {lines.map((l) => (
              <Row
                key={l.id}
                line={l}
                marked={marked.has(l.id)}
                cost={cost.report?.lines.find((c) => c.id === l.id) ?? null}
                stale={cost.stale}
                onMark={() => mark(l.id)}
                onOpen={() => state.select(l.id)}
                onChange={state.update}
                onAttach={state.full ? null : () => onAdd(l)}
              />
            ))}
          </ul>
        </div>
      )}
      {chosen.length > 0 && (
        <div className="b2b-bulk" role="toolbar" aria-label="Belgilangan qatorlar">
          <strong>{chosen.length} ta belgilandi</strong>
          <Button
            variant="primary"
            icon={<Palette className="mgr-icon" aria-hidden />}
            onClick={() => setPainting(true)}
            data-testid="b2b-paint"
          >
            Rangini almashtirish
          </Button>
          <button
            type="button"
            className="b2b-icon-btn"
            aria-label="Belgilanganlarni o'chirish"
            title="O'chirish"
            onClick={() => state.remove(chosen.map((l) => l.id))}
            data-testid="b2b-remove-marked"
          >
            <Trash2 className="mgr-icon" aria-hidden />
          </button>
          <button
            type="button"
            className="b2b-icon-btn"
            aria-label="Belgilashni bekor qilish"
            title="Bekor qilish"
            onClick={() => setMarked(new Set())}
          >
            <X className="mgr-icon" aria-hidden />
          </button>
        </div>
      )}
      {painting && <Colours lines={chosen} onPick={paint} onClose={() => setPainting(false)} />}
    </>
  );
}

function Row({
  line,
  marked,
  cost,
  stale,
  onMark,
  onOpen,
  onChange,
  onAttach,
}: {
  line: B2bLine;
  marked: boolean;
  cost: LineCost | null;
  stale: boolean;
  onMark: () => void;
  onOpen: () => void;
  onChange: (l: B2bLine) => void;
  /** goods that go with this furniture; null = the request is full */
  onAttach: (() => void) | null;
}) {
  const { t } = useI18n();
  const view = useLineView(line);
  const title = lineTitle(line);
  const colours = coloursOf(line);
  const attached = line.kind === 'goods' && line.to !== undefined;
  const under =
    line.kind === 'goods'
      ? line.site
        ? `Kodi ${line.site.article}`
        : line.pick
          ? '1C dan'
          : "Qo'lda yozilgan"
      : view
        ? `${view.widthMm} × ${view.depthMm} × ${view.heightMm} mm`
        : "Bu o'lchamda yig'ilmaydi";
  const says =
    cost === null
      ? null
      : cost.problems.length > 0
        ? "hisob to'liq emas"
        : cost.cost.unpriced > 0
          ? "narxi yo'q band bor"
          : cost.cost.lines.some((x) => x.source === 'site')
            ? 'sayt narxi'
            : null;
  return (
    <li data-marked={marked || undefined} data-under={attached || undefined}>
      <label className="b2b-mark">
        <input
          type="checkbox"
          checked={marked}
          onChange={onMark}
          aria-label={`${title}: belgilash`}
        />
      </label>
      <button type="button" className="b2b-row-open" onClick={onOpen} data-testid="b2b-line">
        <span className="b2b-pic">
          <Thumb line={line} />
        </span>
        <span>
          <strong>{title}</strong>
          <small>{under}</small>
        </span>
      </button>
      <span className="b2b-row-colours">
        {colours.map((c) => (
          <span key={c.id}>
            <i style={{ background: swatch(c.id) }} />
            {c.swapped ?? (c.name ? t(c.name) : c.id)}
          </span>
        ))}
        {line.kind !== 'goods' && onAttach && (
          <button
            type="button"
            className="mgr-link b2b-attach"
            aria-label={`${title}: mahsulot biriktirish`}
            onClick={onAttach}
            data-testid="b2b-attach"
          >
            <Link2 className="mgr-icon" aria-hidden />
            Mahsulot biriktirish
          </button>
        )}
        {attached && <small>har biriga, jami {line.quantity} dona</small>}
      </span>
      <Quantity
        value={countIn(line)}
        min={1}
        max={mostOf(line)}
        label={title}
        onChange={(n) => onChange(withCount(line, n))}
      />
      <span className="b2b-row-cost" data-stale={stale || undefined}>
        <strong>{cost ? money(cost.cost.total * line.quantity) : '—'}</strong>
        <small>{cost ? `${money(cost.cost.total)} × ${line.quantity}` : ''}</small>
        {says && <small className="b2b-hint">{says}</small>}
      </span>
    </li>
  );
}

/** One colour for the marked lines: which of them can have it is said before it is chosen. */
function Colours({
  lines,
  onPick,
  onClose,
}: {
  lines: B2bLine[];
  onPick: (o: ColourOffer) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const furniture = lines.filter((l) => l.kind !== 'goods');
  const offers = coloursFor(furniture);
  const goods = lines.length - furniture.length;
  return (
    <Dialog title={`Rangi: ${countOf(lines)}`} wide onClose={onClose}>
      {goods > 0 && (
        <p className="mgr-sub">{goods} ta tayyor mahsulotning rangi o&apos;zgarmaydi.</p>
      )}
      {offers.length === 0 ? (
        <p>Belgilanganlar orasida rangi o&apos;zgaradigan mebel yo&apos;q.</p>
      ) : (
        <div className="b2b-decors" role="group" aria-label="Rang">
          {offers.map((o) => {
            const tops = o.lines.filter((p) => p.topKept).length;
            return (
              <button
                key={o.colour}
                type="button"
                onClick={() => onPick(o)}
                data-testid="b2b-colour"
              >
                <i style={{ background: swatch(o.id) }} />
                <span>{t(o.colour)}</span>
                <small>
                  {o.lines.length === furniture.length
                    ? 'hammasiga mos'
                    : `${furniture.length} tadan ${o.lines.length} tasiga mos`}
                  {tops > 0 && `, ${tops} tasida stol usti o'zgarmaydi`}
                </small>
              </button>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
