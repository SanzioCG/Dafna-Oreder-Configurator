import { ArrowLeft, ArrowRight, Camera, Check } from 'lucide-react';
import { Button } from '../ui/Button';
import type { CostAnswer } from './b2bApi';
import { Asked } from './Asked';
import { CustomerStage } from './CustomerStage';
import { Foot } from './Foot';
import { OfferStage } from './OfferStage';
import type { Pictures } from './pictures';
import { PicturesStage } from './PicturesStage';
import type { B2bLine } from './request';
import type { StudioState } from './studio';
import { RequestList } from './RequestList';
import { NO_NAME, STAGES, type CustomerRequest, type RequestsState, type Stage } from './requests';

const NAMES: Record<Stage, string> = {
  customer: 'Mijoz',
  furniture: 'Mebel',
  pictures: 'Rasmlar',
  offer: 'Taklif',
};

/** what a stage still lacks; null = nothing. None of it keeps the staff from going on. */
function lacks(r: CustomerRequest, stage: Stage, cost: CostAnswer, pictures: Pictures) {
  if (stage === 'customer') {
    const no = [!r.name.trim() && 'mijoz nomi', !r.tel.trim() && 'telefon'].filter(Boolean);
    return no.length > 0 ? `Yetishmayapti: ${no.join(', ')}` : null;
  }
  if (stage === 'furniture') {
    if (r.lines.length === 0) return "Yetishmayapti: mebel yoki mahsulot qo'shing";
    const bad = cost.report?.lines.filter((l) => l.problems.length > 0 || l.cost.unpriced > 0);
    return bad?.length ? `${bad.length} ta qatorning hisobi to'liq emas` : null;
  }
  if (stage === 'pictures') {
    const furniture = r.lines.filter((l) => l.kind !== 'goods');
    if (r.lines.length === 0) return "Avval mebel qo'shing";
    const no = furniture.filter((l) => pictures.of(l)?.old !== false).length;
    return no > 0 ? `${no} ta mebelning rasmi tayyor emas. Taklif rasmsiz ham chiqadi` : null;
  }
  return r.offers.some((o) => o.state === 'agreed') ? null : 'Hali kelishilmagan';
}

/** One customer's request, from who they are to what they agreed to. */
export function RequestPage({
  state,
  cost,
  pictures,
  studio,
  onAdd,
  fetchImpl,
}: {
  state: RequestsState;
  cost: CostAnswer;
  pictures: Pictures;
  studio: StudioState;
  /** null = a thing of its own; a line = goods that go with it */
  onAdd: (to: B2bLine | null) => void;
  fetchImpl?: typeof fetch;
}) {
  const request = state.current!;
  const { stage } = state;
  const missing = lacks(request, stage, cost, pictures);
  const drawable =
    stage === 'pictures'
      ? request.lines.filter((l) => {
          if (l.kind === 'goods' || pictures.of(l)?.old === false) return false;
          const job = studio.of(l);
          return !job || job.state === 'failed';
        })
      : [];
  const next = STAGES[STAGES.indexOf(stage) + 1];
  return (
    <main className="b2b-page" data-foot>
      <div className="b2b-page-head">
        <button
          type="button"
          className="b2b-icon-btn"
          aria-label="Hamma so'rovlar"
          title="Hamma so'rovlar"
          onClick={() => state.open(null)}
          data-testid="b2b-home"
        >
          <ArrowLeft className="mgr-icon" aria-hidden />
        </button>
        <h2>{request.name || NO_NAME}</h2>
      </div>
      <nav className="b2b-stages" aria-label="Qadamlar">
        {STAGES.map((s, i) => {
          const done = lacks(request, s, cost, pictures) === null;
          return (
            <button
              key={s}
              type="button"
              aria-current={s === stage ? 'step' : undefined}
              data-done={done || undefined}
              onClick={() => state.go(s)}
              data-testid={`b2b-stage-${s}`}
            >
              <i>{done ? <Check className="mgr-icon" aria-label="tayyor" /> : i + 1}</i>
              {NAMES[s]}
            </button>
          );
        })}
      </nav>
      {stage === 'customer' && <CustomerStage request={request} onNote={state.note} />}
      {(stage === 'furniture' || stage === 'pictures') && <Asked request={request} />}
      {stage === 'furniture' && <RequestList state={state} cost={cost} onAdd={onAdd} />}
      {stage === 'pictures' && (
        <PicturesStage lines={state.lines} pictures={pictures} studio={studio} />
      )}
      {stage === 'offer' && (
        <OfferStage
          key={request.id}
          state={state}
          request={request}
          cost={cost}
          pictures={pictures}
          fetchImpl={fetchImpl}
        />
      )}
      {next && (
        <Foot says={missing}>
          {drawable.length > 0 && (
            <Button
              variant="primary"
              icon={<Camera className="mgr-icon" aria-hidden />}
              onClick={() => studio.add(drawable)}
              data-testid="b2b-draw-all"
            >
              {drawable.length} ta rasmni chiqarish
            </Button>
          )}
          <Button
            variant={drawable.length > 0 ? 'secondary' : 'primary'}
            iconAfter={<ArrowRight className="mgr-icon" aria-hidden />}
            onClick={() => {
              state.go(next);
              // nothing chosen yet: the choice is what comes next
              if (next === 'furniture' && request.lines.length === 0) onAdd(null);
            }}
            data-testid="b2b-next"
          >
            Keyingi: {NAMES[next]}
          </Button>
        </Foot>
      )}
    </main>
  );
}
