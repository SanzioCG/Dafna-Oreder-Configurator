import { B2B_MODELS } from '@dafna/engine';
import { PencilLine, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { offeredModels } from '../manager/sameBoard';
import { MODEL_PICTURES } from '../start/modelPictures';
import { modelName } from '../state/models';
import { Button } from '../ui/Button';
import { ErpSearch } from './ErpSearch';
import { PieceDrawing } from './PieceDrawing';
import { newGoods, newOwn, newSite, resultOf } from './requestState';
import type { B2bLine } from './request';

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div
      className="mgr-modal b2b-modal"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="mgr-card mgr-modal-card">
        <header className="mgr-modal-head">
          <h2>{title}</h2>
          <button type="button" className="b2b-icon-btn" aria-label="Yopish" onClick={onClose}>
            <X className="mgr-icon" aria-hidden />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

const OWN = 'Erkin mebel';
const GOODS = 'Tayyor mahsulot';

/** What a request may hold: B2B's own furniture, every model of the site, any item of 1C. */
export function AddDialog({
  onAdd,
  onClose,
  fetchImpl,
}: {
  onAdd: (l: B2bLine) => void;
  onClose: () => void;
  fetchImpl?: typeof fetch;
}) {
  const [tab, setTab] = useState(OWN);
  const models = offeredModels();
  const families = [...new Set(models.map((m) => m.bazis!.family))];
  const own = useMemo(() => B2B_MODELS.map((m) => ({ ...m, result: resultOf(newOwn(m.id))! })), []);
  return (
    <Dialog title="So'rovga qo'shish" onClose={onClose}>
      <div className="b2b-tabs" role="group" aria-label="Turi">
        {[OWN, ...families, GOODS].map((f) => (
          <button key={f} type="button" aria-pressed={f === tab} onClick={() => setTab(f)}>
            {f}
          </button>
        ))}
      </div>
      {tab === GOODS ? (
        <>
          <p className="mgr-sub">Kreslo, divan va boshqa sotib olinadigan mahsulotlar.</p>
          <ErpSearch what="goods" onPick={(f) => onAdd(newGoods(f))} fetchImpl={fetchImpl} />
          <Button
            icon={<PencilLine className="mgr-icon" aria-hidden />}
            onClick={() => onAdd(newGoods(null))}
            data-testid="b2b-goods-typed"
          >
            Nomi va narxini qo&apos;lda yozish
          </Button>
        </>
      ) : (
        <div className="b2b-models">
          {tab === OWN
            ? own.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onAdd(newOwn(m.id))}
                  data-testid={`b2b-model-${m.id}`}
                >
                  <PieceDrawing result={m.result} />
                  <span>{m.name}</span>
                </button>
              ))
            : models
                .filter((m) => m.bazis!.family === tab)
                .map((m) => (
                  <button
                    key={m.templateId}
                    type="button"
                    onClick={() => onAdd(newSite(m.templateId))}
                    data-testid={`b2b-model-${m.templateId}`}
                  >
                    <img src={MODEL_PICTURES[m.templateId]} alt="" draggable={false} />
                    <span>{modelName(m, 'uz')}</span>
                  </button>
                ))}
        </div>
      )}
    </Dialog>
  );
}
