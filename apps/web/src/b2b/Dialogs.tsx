import { B2B_MODELS, currentTemplate, type CostSettings } from '@dafna/engine';
import { Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { money } from '../manager/model';
import { offeredModels } from '../manager/sameBoard';
import { refreshCatalog } from '../state/catalogSource';
import { MODEL_PICTURES } from '../start/modelPictures';
import { Button } from '../ui/Button';
import { useCost, type CostAnswer } from './b2bApi';
import { Asked } from './Asked';
import { Dialog } from './Dialog';
import { ErpSearch } from './ErpSearch';
import { finds } from '../ui/find';
import { MAX_B2B_LINES } from './limits';
import { OUTSIDE_URL, outsideGoods } from './outsideGoods';
import { PieceDrawing } from './PieceDrawing';
import { Quantity } from './Quantity';
import type { B2bLine, ErpFound } from './request';
import { countOf } from './AllRequests';
import type { RequestsState } from './requests';
import {
  countIn,
  goingWith,
  lineTitle,
  mostOf,
  newGoods,
  newOutside,
  newOwn,
  newSite,
  newSiteGoods,
  resultOf,
  sameThing,
} from './requestState';
import { SiteGoodsList } from './SiteGoodsList';
import type { SiteGoodsState } from './siteGoods';
import { Thumb } from './Thumb';

const ALL = 'Hammasi';
const SETS = 'Kolleksiyalar';
const OWN = 'B2B mebeli';
const GOODS = 'Tayyor mahsulotlar';
const OUTSIDE = 'Tashqi tovarlar';
const ERP = '1C dan';
const TABS = [ALL, SETS, OWN, GOODS, OUTSIDE, ERP];

/** a thing of the request, as many as it comes from the list */
export function PutIn({
  thing,
  state,
  testId,
}: {
  thing: B2bLine;
  state: RequestsState;
  testId: string;
}) {
  const has = state.lines.find((l) => sameThing(l, thing));
  const n = has ? countIn(has) : 0;
  const title = lineTitle(thing);
  if (n > 0)
    return (
      <Quantity
        value={n}
        min={0}
        max={mostOf(thing)}
        label={title}
        onChange={(q) => state.put(thing, q)}
      />
    );
  return (
    <button
      type="button"
      className="b2b-put"
      aria-label={`${title}: qo'shish`}
      disabled={state.full}
      onClick={() => state.put(thing, 1)}
      data-testid={testId}
    >
      <Plus className="mgr-icon" aria-hidden />
      Qo&apos;shish
    </button>
  );
}

/**
 * What a request may hold: every model of the site, B2B's own furniture, the goods of dafna.uz,
 * what the office added on "Tashqi tovarlar", any item of 1C. Names and prices are never typed here. Everything goes in at once with its quantity, and the window stays open.
 */
export function AddDialog({
  state,
  cost,
  settings,
  siteGoods,
  to,
  onClose,
  fetchImpl,
}: {
  state: RequestsState;
  /** of the request, for the foot */
  cost: CostAnswer;
  settings: CostSettings;
  siteGoods: SiteGoodsState;
  /** the furniture the goods are to go with; null = things of their own */
  to: B2bLine | null;
  onClose: () => void;
  fetchImpl?: typeof fetch;
}) {
  const [tab, setTab] = useState(to ? GOODS : ALL);
  const [q, setQ] = useState('');
  const things = useMemo(
    () =>
      to
        ? []
        : [
            ...offeredModels().map((m) => newSite(m.templateId)),
            ...B2B_MODELS.map((m) => newOwn(m.id)),
          ],
    [to],
  );
  // what one of each costs, made alone
  const each = useCost(things, settings, fetchImpl);
  const { lines } = state;
  // a thing the office has added since the page was opened is here too
  const [added, setAdded] = useState(outsideGoods);
  useEffect(() => {
    let live = true;
    void refreshCatalog(fetchImpl).then(() => {
      if (live) setAdded(outsideGoods());
    });
    return () => {
      live = false;
    };
  }, [fetchImpl]);
  const outside = useMemo(
    () =>
      tab === ALL || tab === OUTSIDE
        ? added
            .filter((g) => finds(q, `${g.name} ${g.info ?? ''} ${g.collections.join(' ')}`))
            // as many as the server counts at once; the rest are found by name
            .slice(0, MAX_B2B_LINES)
            .map((g) => ({ goods: g, line: goingWith(newOutside(g), to) }))
        : [],
    [added, tab, q, to],
  );
  const outsideCost = useCost(
    useMemo(() => outside.map((o) => o.line), [outside]),
    settings,
    fetchImpl,
  );
  const inIt = (f: ErpFound) => {
    const has = lines.find((l) => sameThing(l, goingWith(newGoods(f), to)));
    return has ? countIn(has) : 0;
  };
  const shown = (kind: 'site' | 'own') =>
    things.filter((l) => {
      if (l.kind !== kind) return false;
      const family = l.kind === 'site' ? currentTemplate(l.templateId)?.bazis?.family : OWN;
      return finds(q, `${lineTitle(l)} ${family}`);
    });
  const groups = [
    [SETS, tab === ALL || tab === SETS ? shown('site') : []],
    [OWN, tab === ALL || tab === OWN ? shown('own') : []],
  ] as const;
  const found = groups.some(([, ls]) => ls.length > 0);
  return (
    <Dialog
      title={to ? `${lineTitle(to)}: har biriga nima biriktiriladi` : "So'rovga qo'shish"}
      wide
      onClose={onClose}
      footer={
        <>
          <p data-stale={cost.stale || undefined}>
            {lines.length > 0 ? (
              <>
                <strong data-testid="b2b-added">{countOf(lines)}</strong>
                <small>{cost.report ? `Tannarxi ${money(cost.report.total)} so'm` : ' '}</small>
              </>
            ) : (
              <small>Hali hech narsa qo&apos;shilmadi</small>
            )}
            {state.full && (
              <small className="b2b-hint">
                Bitta so&apos;rovga ko&apos;pi bilan {MAX_B2B_LINES} xil
              </small>
            )}
          </p>
          <Button variant="primary" onClick={onClose} data-testid="b2b-add-done">
            Tayyor
          </Button>
        </>
      }
    >
      {state.current && <Asked request={state.current} />}
      <div className="b2b-tabs" role="group" aria-label="Turi">
        {(to ? [GOODS, OUTSIDE, ERP] : TABS).map((f) => (
          <button key={f} type="button" aria-pressed={f === tab} onClick={() => setTab(f)}>
            {f}
          </button>
        ))}
      </div>
      {tab !== ERP && (
        <label className="b2b-find">
          <Search className="mgr-icon" aria-hidden />
          <input
            type="search"
            value={q}
            // on a phone the keyboard would cover the list
            autoFocus={window.innerWidth >= 700}
            placeholder="Nomi yoki kodi, masalan: stol, shkaf, kreslo"
            aria-label="Qidirish"
            onChange={(e) => setQ(e.target.value)}
            data-testid="b2b-q"
          />
        </label>
      )}
      <div className="b2b-scroll">
        {groups.map(
          ([title, ls]) =>
            ls.length > 0 && (
              <section key={title}>
                <h3>{title}</h3>
                <div className="b2b-goods">
                  {ls.map((l) => {
                    const c = each.report?.lines.find((x) => x.id === l.id)?.cost;
                    const id =
                      l.kind === 'site' ? l.templateId : l.kind === 'own' ? l.piece.model : '';
                    return (
                      <article key={l.id}>
                        <Picture line={l} />
                        <span>{lineTitle(l)}</span>
                        <small>Tannarxi</small>
                        <strong>{c ? `${money(c.alone)} so'm` : '…'}</strong>
                        <PutIn thing={l} state={state} testId={`b2b-model-${id}`} />
                      </article>
                    );
                  })}
                </div>
              </section>
            ),
        )}
        {outside.length > 0 && (
          <section>
            <h3>{OUTSIDE}</h3>
            <div className="b2b-goods">
              {outside.map(({ goods: g, line: l }) => {
                const c = outsideCost.report?.lines.find((x) => x.id === l.id)?.cost;
                return (
                  <article key={g.id}>
                    {g.photoUrl ? <Thumb line={l} /> : <i />}
                    <span>{g.name}</span>
                    <small title={g.info}>{g.info || g.collections.join(', ')}</small>
                    <small>Tannarxi</small>
                    <strong>
                      {!c ? '…' : c.unpriced > 0 ? "narxi yo'q" : `${money(c.total)} so'm`}
                    </strong>
                    <PutIn thing={l} state={state} testId={`b2b-outside-${g.id}`} />
                  </article>
                );
              })}
            </div>
          </section>
        )}
        {(tab === GOODS || tab === ALL) && (
          <section>
            <h3>{GOODS}</h3>
            <SiteGoodsList
              key={tab}
              state={siteGoods}
              q={q}
              onAll={tab === ALL ? () => setTab(GOODS) : undefined}
              put={(g) => (
                <PutIn
                  thing={goingWith(newSiteGoods(g), to)}
                  state={state}
                  testId="b2b-site-item"
                />
              )}
            />
          </section>
        )}
        {!found && (tab === SETS || tab === OWN) && (
          <p className="mgr-sub">
            Bunday nomli mebel yo&apos;q. Boshqa so&apos;z yozing yoki «{ALL}»ni tanlang.
          </p>
        )}
        {tab === ERP && (
          <ErpSearch
            what="goods"
            count={inIt}
            onPick={(f) => {
              state.put(goingWith(newGoods(f), to), inIt(f) + 1);
            }}
            fetchImpl={fetchImpl}
          />
        )}
        {tab === OUTSIDE && outside.length === 0 && (
          <p className="mgr-sub">
            {added.length === 0 ? "Hali tashqi tovar qo'shilmagan." : "Bunday nomli tovar yo'q."}
          </p>
        )}
        {(tab === GOODS || tab === OUTSIDE || tab === ERP) && (
          <p className="mgr-sub" data-testid="b2b-outside-hint">
            Kerakli tovar yo&apos;qmi? Nomi, rasmi va narxi boshqaruv sahifasida yoziladi:{' '}
            <a className="mgr-link" href={OUTSIDE_URL} target="_blank" rel="noreferrer">
              «Tashqi tovarlar»ni ochish
            </a>
          </p>
        )}
      </div>
    </Dialog>
  );
}

function Picture({ line }: { line: B2bLine }) {
  const drawing = useMemo(() => (line.kind === 'own' ? resultOf(line) : null), [line]);
  if (line.kind === 'site')
    return <img src={MODEL_PICTURES[line.templateId]} alt="" draggable={false} />;
  return drawing && <PieceDrawing result={drawing} />;
}
