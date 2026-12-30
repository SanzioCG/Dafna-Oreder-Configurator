import { hardwarePhoto } from '@dafna/engine';
import { ArrowLeftRight, Undo2 } from 'lucide-react';
import type { CostAnswer } from './b2bApi';
import type { Wanted } from './CostPanel';
import { amount, lineName, unitName } from './labels';
import type { B2bLine } from './request';
import { ourName, withoutSwap } from './requestState';
import type { RequestsState } from './requests';

/** What the furniture opens, slides and stands on, each to be changed for one of 1C. */
export function Fittings({
  line,
  cost,
  state,
  onWant,
}: {
  line: B2bLine;
  cost: CostAnswer;
  state: RequestsState;
  onWant: (w: Wanted) => void;
}) {
  if (line.kind === 'goods') return null;
  const of = (id: string) => cost.report?.lines.find((c) => c.id === id)?.cost.lines ?? [];
  const items = of(line.id).filter((l) => l.group === 'hardware' && l.own);
  if (items.length === 0) return null;
  return (
    <fieldset className="b2b-section b2b-fittings" data-testid="b2b-fittings">
      <legend>Furnitura</legend>
      <ul>
        {items.map((l) => {
          const own = l.own!;
          const pick = line.swap[own];
          // the other furniture that has the same part and not yet this one instead
          const others = pick
            ? state.lines.filter(
                (x) =>
                  x.kind !== 'goods' &&
                  x.id !== line.id &&
                  x.swap[own]?.key !== pick.key &&
                  of(x.id).some((o) => o.own === own),
              )
            : [];
          return (
            <li key={own}>
              {/* the photo of "Furnitura" on /manager; one swapped for another of 1C has none */}
              {!pick && hardwarePhoto(own) && (
                <img className="b2b-fit-photo" src={hardwarePhoto(own)} alt="" loading="lazy" />
              )}
              <span>
                {lineName(l)}
                <small>
                  {amount(l.qty)} {unitName(l)}
                </small>
              </span>
              <button
                type="button"
                className="mgr-link"
                onClick={() =>
                  onWant({ what: 'hardware', own, title: `Almashtirish: ${ourName(own)}` })
                }
                data-testid={`b2b-fit-${own}`}
              >
                <ArrowLeftRight className="mgr-icon" aria-hidden />
                Almashtirish
              </button>
              {pick && (
                <button
                  type="button"
                  className="mgr-link"
                  onClick={() => state.update(withoutSwap(line, own))}
                >
                  <Undo2 className="mgr-icon" aria-hidden />
                  Asliga qaytarish
                </button>
              )}
              {pick && others.length > 0 && (
                <button
                  type="button"
                  className="mgr-link"
                  onClick={() =>
                    state.updateAll(
                      others.map((x) =>
                        x.kind === 'goods' ? x : { ...x, swap: { ...x.swap, [own]: pick } },
                      ),
                      `${others.length} ta mebelda ham almashtirildi`,
                    )
                  }
                  data-testid="b2b-fit-all"
                >
                  Yana {others.length} ta mebelga qo&apos;llash
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
