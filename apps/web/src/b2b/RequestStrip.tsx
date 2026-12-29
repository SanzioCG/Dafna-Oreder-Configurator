import { List, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import type { CostAnswer } from './b2bApi';
import { MAX_B2B_LINES } from './limits';
import type { B2bLine } from './request';
import { countOf } from './AllRequests';
import { lineTitle } from './requestState';
import { Thumb } from './Thumb';

/** Over an open line: the way back to the list, the other lines, what the whole request costs. */
export function RequestStrip({
  lines,
  selected,
  cost,
  onSelect,
  onAdd,
  back = "Ro'yxat",
}: {
  lines: B2bLine[];
  selected: string | null;
  cost: CostAnswer;
  /** null = the list */
  onSelect: (id: string | null) => void;
  onAdd: () => void;
  /** where the way back leads */
  back?: string;
}) {
  const r = cost.report;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // the chosen line is seen in a long request too
    const el = list.current?.querySelector('[aria-pressed="true"]');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selected]);
  return (
    <section className="b2b-strip" aria-label="So'rov">
      <Button
        icon={<List className="mgr-icon" aria-hidden />}
        onClick={() => onSelect(null)}
        data-testid="b2b-back"
      >
        {back}
      </Button>
      <ol ref={list}>
        {lines.map((l, i) => {
          const c = r?.lines.find((x) => x.id === l.id)?.cost;
          return (
            <li key={l.id}>
              <button
                type="button"
                aria-pressed={l.id === selected}
                onClick={() => onSelect(l.id)}
                data-testid="b2b-strip-line"
              >
                <Thumb line={l} />
                <span>
                  <em>
                    {i + 1}. {lineTitle(l)}
                  </em>
                  <small>
                    {l.quantity} dona{c ? ` × ${money(c.total)}` : ''}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <Button
        icon={<Plus className="mgr-icon" aria-hidden />}
        onClick={onAdd}
        disabled={lines.length >= MAX_B2B_LINES}
        data-testid="b2b-add"
      >
        Qo&apos;shish
      </Button>
      <RequestSum lines={lines} cost={cost} />
    </section>
  );
}

export function RequestSum({ lines, cost }: { lines: B2bLine[]; cost: CostAnswer }) {
  const r = cost.report;
  const share = r && r.total > 0 ? Math.round((r.demo / r.total) * 100) : 0;
  const shop = r?.lines.filter((l) => l.cost.lines.some((x) => x.source === 'site')).length ?? 0;
  const unpriced = r?.lines.filter((l) => l.cost.unpriced > 0).length ?? 0;
  return (
    <div className="b2b-sum" data-stale={cost.stale || undefined} aria-live="polite">
      <span>So&apos;rov tannarxi, {countOf(lines)}</span>
      <strong data-testid="b2b-request-total">{r ? `${money(r.total)} so'm` : '—'}</strong>
      {r && (share > 0 || unpriced > 0 || shop > 0) && (
        <small>
          {[
            share > 0 ? `${share}% sinov narxida` : null,
            shop > 0 ? `${shop} qator saytdagi sotuv narxida` : null,
            unpriced > 0 ? `${unpriced} qatorda narxi yo'q band bor` : null,
          ]
            .filter(Boolean)
            .join(', ')}
        </small>
      )}
    </div>
  );
}
