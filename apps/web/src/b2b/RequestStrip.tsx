import { Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { money } from '../manager/model';
import { MODEL_PICTURES } from '../start/modelPictures';
import { Button } from '../ui/Button';
import type { CostAnswer } from './b2bApi';
import { MAX_B2B_LINES } from './limits';
import { PieceDrawing } from './PieceDrawing';
import type { B2bLine } from './request';
import { lineTitle, useLineView } from './requestState';
import { sitePicture } from './siteGoods';

/** The request: every line with its quantity and cost, and what the whole of it costs. */
export function RequestStrip({
  lines,
  selected,
  cost,
  onSelect,
  onAdd,
}: {
  lines: B2bLine[];
  selected: string | null;
  cost: CostAnswer;
  onSelect: (id: string) => void;
  onAdd: () => void;
}) {
  const r = cost.report;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // the chosen line is seen in a long request too
    const el = list.current?.querySelector('[aria-pressed="true"]');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selected]);
  const share = r && r.total > 0 ? Math.round((r.demo / r.total) * 100) : 0;
  const shop = r?.lines.filter((l) => l.cost.lines.some((x) => x.source === 'site')).length ?? 0;
  const unpriced = r?.lines.filter((l) => l.cost.unpriced > 0).length ?? 0;
  return (
    <section className="b2b-strip" aria-label="So'rov">
      <ol ref={list}>
        {lines.map((l, i) => {
          const c = r?.lines.find((x) => x.id === l.id)?.cost;
          return (
            <li key={l.id}>
              <button
                type="button"
                aria-pressed={l.id === selected}
                onClick={() => onSelect(l.id)}
                data-testid="b2b-line"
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
      {lines.length > 0 && (
        <div className="b2b-sum" data-stale={cost.stale || undefined} aria-live="polite">
          <span>So&apos;rov tannarxi</span>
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
      )}
    </section>
  );
}

function Thumb({ line }: { line: B2bLine }) {
  const view = useLineView(line.kind === 'own' ? line : null);
  if (line.kind === 'site')
    return <img src={MODEL_PICTURES[line.templateId]} alt="" draggable={false} />;
  if (line.kind === 'goods' && line.site?.image)
    return <img src={sitePicture(line.site.image, 256)} alt="" draggable={false} />;
  return view ? <PieceDrawing result={view.result} /> : null;
}
