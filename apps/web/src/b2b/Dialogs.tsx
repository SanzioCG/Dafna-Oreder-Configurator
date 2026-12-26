import { B2B_MODELS } from '@dafna/engine';
import { PencilLine } from 'lucide-react';
import { useMemo, useState } from 'react';
import { offeredModels } from '../manager/sameBoard';
import { MODEL_PICTURES } from '../start/modelPictures';
import { modelName } from '../state/models';
import { Button } from '../ui/Button';
import { Dialog } from './Dialog';
import { ErpSearch } from './ErpSearch';
import { PieceDrawing } from './PieceDrawing';
import { newGoods, newOwn, newSite, newSiteGoods, resultOf } from './requestState';
import { SiteGoodsList } from './SiteGoodsList';
import type { SiteGoodsState } from './siteGoods';
import type { B2bLine } from './request';

const OWN = 'Erkin mebel';
const GOODS = 'Tayyor mahsulot';
/** where a ready thing is taken from */
const FROM = [
  ['site', 'dafna.uz saytidan'],
  ['erp', '1C dan'],
] as const;

/** What a request may hold: B2B's own furniture, every model of the site, the goods of
 * dafna.uz, any item of 1C. */
export function AddDialog({
  siteGoods,
  onAdd,
  onClose,
  fetchImpl,
}: {
  siteGoods: SiteGoodsState;
  onAdd: (l: B2bLine) => void;
  onClose: () => void;
  fetchImpl?: typeof fetch;
}) {
  const [tab, setTab] = useState(OWN);
  const [from, setFrom] = useState<'site' | 'erp'>('site');
  const models = offeredModels();
  const families = [...new Set(models.map((m) => m.bazis!.family))];
  const own = useMemo(() => B2B_MODELS.map((m) => ({ ...m, result: resultOf(newOwn(m.id))! })), []);
  return (
    <Dialog title="So'rovga qo'shish" wide={tab === GOODS} onClose={onClose}>
      <div className="b2b-tabs" role="group" aria-label="Turi">
        {[OWN, ...families, GOODS].map((f) => (
          <button key={f} type="button" aria-pressed={f === tab} onClick={() => setTab(f)}>
            {f}
          </button>
        ))}
      </div>
      {tab === GOODS ? (
        <>
          <div className="b2b-chips" role="group" aria-label="Qayerdan">
            {FROM.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === from}
                onClick={() => setFrom(id)}
                data-testid={`b2b-from-${id}`}
              >
                {label}
              </button>
            ))}
          </div>
          {from === 'site' ? (
            <SiteGoodsList state={siteGoods} onPick={(g) => onAdd(newSiteGoods(g))} />
          ) : (
            <ErpSearch what="goods" onPick={(f) => onAdd(newGoods(f))} fetchImpl={fetchImpl} />
          )}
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
