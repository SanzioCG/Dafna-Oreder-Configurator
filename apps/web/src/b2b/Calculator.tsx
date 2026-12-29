import { allMaterials, currentTemplate, getMaterial, type CostSettings } from '@dafna/engine';
import { Camera, ExternalLink, LogOut, Presentation } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { money } from '../manager/model';
import { usedBoards } from '../manager/sameBoard';
import type { StaffUser } from '../auth/staffSession';
import { useI18n } from '../i18n/I18n';
import { decorName } from '../manager/ColourField';
import { useTheme } from '../theme/ThemeProvider';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { liftRangeOf } from '../viewer/liftMotion';
import { Viewer } from '../viewer/Viewer';
import { Asked } from './Asked';
import { CostItems } from './CostItems';
import { CostPanel, NumberField, type Wanted } from './CostPanel';
import { DEMO_URL, isDemo } from './demo';
import { Dialog } from './Dialog';
import { AddDialog } from './Dialogs';
import { ErpSearch } from './ErpSearch';
import { Fittings } from './Fittings';
import { FurnitureForm } from './FurnitureForm';
import type { InsideState } from './inside';
import { OwnForm } from './OwnForm';
import { RequestPage } from './RequestPage';
import { Requests } from './AllRequests';
import { RequestStrip } from './RequestStrip';
import { painted, paintedSays, preferBoards } from './colours';
import { usePictures } from './pictures';
import { useRequests } from './requests';
import { saveCostSettings, useCost, type CostState } from './b2bApi';
import { MAX_GOODS_PRICE, type B2bLine, type ErpFound, type GoodsLine } from './request';
import { pickOf, useLineView } from './requestState';
import { useStudio } from './studio';
import { atSitePrice, sitePicture, siteUrl, useSiteGoods } from './siteGoods';

/**
 * The customers' requests; one of them as a list; one line of it - left: how it is built,
 * middle: its 3D, right: its cost, or the list of what the cost counts.
 */
export function Calculator({
  user,
  initial,
  onLeave,
  fetchImpl,
}: {
  user: StaffUser;
  initial: CostState;
  onLeave: () => void;
  fetchImpl?: typeof fetch;
}) {
  const demo = isDemo();
  const { t } = useI18n();
  const { logoUrl } = useTheme();
  const request = useRequests();
  const { lines, line } = request;
  const view = useLineView(line);
  /** the window to add things is open; `to` = the furniture they are to go with */
  const [adding, setAdding] = useState<{ to: B2bLine | null } | null>(null);
  const pictures = usePictures(
    () =>
      new Set(
        request.requests.flatMap((r) => [
          ...r.lines.map((l) => l.id),
          ...r.offers.flatMap((o) => o.rows).flatMap((x) => [x.id, x.photo ?? x.id]),
        ]),
      ),
  );
  const studio = useStudio(pictures, fetchImpl);
  // the office may have changed the collections' boards since the last visit
  useEffect(() => preferBoards(usedBoards()), []);
  // on a phone the whole page scrolls: another view starts at its top
  const shell = useRef<HTMLDivElement>(null);
  const where = line ? 'line' : `${request.current?.id} ${request.stage}`;
  useEffect(() => {
    if (shell.current) shell.current.scrollTop = 0;
  }, [where]);
  const siteGoods = useSiteGoods(fetchImpl);
  const { each } = request;
  const { goods } = siteGoods;
  useEffect(() => {
    // a request kept for days: the shop's prices may have changed
    if (goods) each((l) => atSitePrice(l, goods));
    // `each` only sets state; it is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goods]);
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const [saved, setSaved] = useState(initial);
  /** the settings being edited (null = the cost is shown); they count at once, before saving */
  const [draft, setDraft] = useState<CostSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const settings = draft ?? saved.settings;

  const cost = useCost(
    lines,
    useMemo(() => countable(settings), [settings]),
    fetchImpl,
    request.current?.markup,
  );
  const whole = cost.stale ? null : (cost.report?.total ?? null);
  const { note: keep } = request;
  useEffect(() => {
    if (whole !== null) keep({ total: whole });
    // `keep` only sets state; it is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whole]);
  const template = line?.kind === 'site' ? currentTemplate(line.templateId) : undefined;
  /** the compartment being filled, of this line only: another one starts with its doors shut */
  const [filling, setFilling] = useState<{ line: string; part: number; open: boolean } | null>(
    null,
  );
  const filled = filling?.line === line?.id ? filling : null;
  const inside: InsideState = {
    part: filled?.part ?? 0,
    pick: (part) =>
      line && setFilling({ line: line.id, part: part ?? filled?.part ?? 0, open: part !== null }),
  };

  /** the 1C item found goes where it was looked for */
  const take = (f: ErpFound) => {
    if (!line || line.kind === 'goods' || !wanted) return;
    const pick = pickOf(f);
    request.update(
      wanted.own === null
        ? { ...line, added: [...line.added, { pick, qty: 1 }] }
        : { ...line, swap: { ...line.swap, [wanted.own]: pick } },
    );
    setWanted(null);
  };

  /** a board's colour for the furniture that is not on screen */
  const rest = lines.filter((l) => l.kind !== 'goods' && l.id !== line?.id);
  const inColourOf = (id: string) => {
    const colour = getMaterial(allMaterials, id)?.decorName;
    if (!colour) return [];
    return rest.flatMap((l) => {
      const p = painted(l, colour);
      // what has it already is not one more to do
      return p && JSON.stringify(p.line) !== JSON.stringify(l) ? [p] : [];
    });
  };
  const others = rest.length > 0 && {
    count: (id: string) => inColourOf(id).length,
    apply: (id: string) => {
      const done = inColourOf(id);
      request.updateAll(
        done.map((p) => p.line),
        paintedSays(done, decorName(id)),
      );
    },
  };

  const save = async () => {
    if (!draft) return;
    if (draft.extra.some((e) => !e.name.trim())) return setNote('Har bir bandga nom yozing');
    if (demo) {
      // for this page only: what the office has saved stays as it is
      setSaved({ ...saved, settings: draft });
      return setDraft(null);
    }
    setBusy(true);
    setNote(null);
    const r = await saveCostSettings(draft, saved.version, fetchImpl);
    setBusy(false);
    if (r.ok) {
      setSaved(r.value);
      return setDraft(null);
    }
    if (r.current) {
      // a colleague saved first: theirs is shown, mine is not written over it
      setSaved(r.current);
      setDraft(r.current.settings);
      return setNote(
        "Boshqa xodim ro'yxatni hozirgina o'zgartirgan. Endi uniki ko'rinib turibdi, o'zgarishingizni qayta kiriting",
      );
    }
    setNote("Saqlanmadi. Internetni tekshirib, qayta urinib ko'ring");
  };

  return (
    <>
      <div className="mgr-shell b2b" data-testid="b2b" ref={shell}>
        {demo && (
          <p className="b2b-demo" role="status" data-testid="b2b-demo">
            <span>
              <strong>Namoyish:</strong> yetishmagan narxlar o&apos;ylab topilgan, haqiqiy
              so&apos;rov va narxlarga hech narsa yozilmaydi
            </span>
            <a href="/b2b">Chiqish</a>
          </p>
        )}
        <header className="b2b-head">
          <img src={logoUrl} alt="Dafna" draggable={false} />
          <span className="b2b-title">B2B</span>
          <h1>So&apos;rov va takliflar</h1>
          {!demo && (
            <>
              <a className="b2b-head-link" href={DEMO_URL} target="_blank" rel="noreferrer">
                <Presentation className="mgr-icon" aria-hidden />
                Namoyish
              </a>
              <a className="b2b-head-link" href="/manager#narxlar" target="_blank" rel="noreferrer">
                <ExternalLink className="mgr-icon" aria-hidden />
                Narxlarni tahrirlash
              </a>
            </>
          )}
          <span className="b2b-user">{user.name}</span>
          <button
            type="button"
            className="b2b-icon-btn"
            onClick={onLeave}
            aria-label="Chiqish"
            title="Chiqish"
          >
            <LogOut className="mgr-icon" aria-hidden />
          </button>
        </header>
        {request.unkept && (
          <p className="b2b-unkept" role="alert">
            Brauzer so&apos;rovlarni saqlay olmayapti. Sahifani yopsangiz, ular yo&apos;qoladi:
            taklifni PDF qilib oling va brauzer xotirasini bo&apos;shating.
          </p>
        )}
        {request.current && line && (
          <RequestStrip
            lines={lines}
            selected={line.id}
            cost={cost}
            onSelect={request.select}
            back={request.stage === 'offer' ? 'Taklifga qaytish' : undefined}
            onAdd={() => setAdding({ to: null })}
          />
        )}
        {request.current && line && <Asked request={request.current} />}
        {request.current === null ? (
          <Requests state={request} onNew={request.create} />
        ) : line === null ? (
          <RequestPage
            key={request.current.id}
            state={request}
            cost={cost}
            pictures={pictures}
            studio={studio}
            onAdd={(to) => setAdding({ to })}
            fetchImpl={fetchImpl}
          />
        ) : (
          <main className="b2b-body">
            <section className="b2b-form" aria-label="Mebel">
              {line.kind === 'own' ? (
                <OwnForm
                  id={line.id}
                  piece={line.piece}
                  others={others || undefined}
                  inside={inside}
                  onChange={(piece) => request.update({ ...line, piece })}
                />
              ) : line.kind === 'site' ? (
                <FurnitureForm
                  line={line}
                  others={others || undefined}
                  inside={inside}
                  onChange={request.update}
                />
              ) : (
                <GoodsForm key={line.id} line={line} onChange={request.update} />
              )}
              <Fittings line={line} cost={cost} state={request} onWant={setWanted} />
            </section>
            <div className="b2b-stage">
              {view ? (
                <ErrorBoundary
                  key={line.kind === 'own' ? line.piece.model : template?.templateId}
                  fallback={<p className="b2b-no3d">{t('viewer.failed')}</p>}
                >
                  <Viewer
                    view={view}
                    mode="staff"
                    invalid={false}
                    activeStep={filled?.open ? 'interior' : 'size'}
                    selectedSection={inside.part}
                    onSelectSection={inside.pick}
                    mechanism={{
                      hingeBrand: 'strax',
                      slideBrand: 'strax',
                      demo: null,
                      liftRange: template ? liftRangeOf(template) : null,
                    }}
                  />
                </ErrorBoundary>
              ) : line.kind === 'goods' && line.site?.image ? (
                <img
                  className="b2b-photo"
                  src={sitePicture(line.site.image, 828)}
                  alt={line.name}
                  draggable={false}
                />
              ) : (
                <p className="b2b-no3d">
                  {line.kind === 'goods'
                    ? "Tayyor mahsulotning 3D modeli yo'q"
                    : "Bu o'lchamda mebel yig'ilmaydi"}
                </p>
              )}
              {view && line.kind !== 'goods' && (
                <button
                  type="button"
                  className="b2b-picture"
                  onClick={() => {
                    // one that is ready or on its way is not drawn twice
                    if (pictures.of(line)?.old !== false && !studio.of(line)) studio.add([line]);
                    request.go('pictures');
                  }}
                  data-testid="b2b-picture"
                >
                  <Camera className="mgr-icon" aria-hidden />
                  {pictures.of(line)?.old === false ? "Rasmini ko'rish" : 'Rasmini chiqarish'}
                </button>
              )}
              {boardSwapped(line) && (
                <p className="b2b-stage-note">
                  3D da rang o&apos;zgarmaydi: 1C plitasining rasmi yo&apos;q
                </p>
              )}
            </div>
            {draft ? (
              <CostItems
                settings={draft}
                services={saved.services}
                total={cost.report?.lines.find((l) => l.id === line.id)?.cost.total ?? null}
                stale={cost.stale}
                busy={busy}
                note={note}
                onChange={setDraft}
                onSave={() => void save()}
                onCancel={() => {
                  setDraft(null);
                  setNote(null);
                }}
              />
            ) : (
              <CostPanel
                key={line.id}
                line={line}
                size={view && `${view.widthMm} × ${view.depthMm} × ${view.heightMm}`}
                cost={cost}
                onChange={request.update}
                onWant={setWanted}
                onItems={() => setDraft(saved.settings)}
                onCopy={() => request.copy(line)}
                onRemove={() => request.remove([line.id])}
              />
            )}
          </main>
        )}
        {adding && (
          <AddDialog
            state={request}
            cost={cost}
            settings={saved.settings}
            siteGoods={siteGoods}
            to={adding.to}
            onClose={() => setAdding(null)}
            fetchImpl={fetchImpl}
          />
        )}
        {request.undo && !adding && <Undo key={request.undo.text} {...request.undo} />}
        {wanted && (
          <Dialog title={wanted.title} onClose={() => setWanted(null)}>
            <ErpSearch what={wanted.what} onPick={take} fetchImpl={fetchImpl} />
          </Dialog>
        )}
      </div>
    </>
  );
}

const UNDO_MS = 8000;
/** what was just done to several things, and the way back */
function Undo({ text, back, close }: { text: string; back: () => void; close: () => void }) {
  useEffect(() => {
    const id = setTimeout(close, UNDO_MS);
    return () => clearTimeout(id);
    // `close` only sets state; it is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="b2b-undo" role="status">
      <span>{text}</span>
      <button type="button" onClick={back} data-testid="b2b-undo">
        Qaytarish
      </button>
    </div>
  );
}

const boardSwapped = (l: B2bLine) =>
  l.kind !== 'goods' && Object.keys(l.swap).some((id) => getMaterial(allMaterials, id));

/** A bought-in thing: its name, and its price when it is not 1C's. */
function GoodsForm({ line, onChange }: { line: GoodsLine; onChange: (l: GoodsLine) => void }) {
  return (
    <>
      <label className="mgr-field">
        <span>Nomi</span>
        <input
          type="text"
          value={line.name}
          maxLength={200}
          placeholder="Masalan: Ofis kreslosi"
          onChange={(e) => onChange({ ...line, name: e.target.value })}
          data-testid="b2b-goods-name"
        />
      </label>
      {line.pick ? (
        <p className="mgr-sub">
          Narxi 1C dan olinadi: {money(line.price)} so&apos;m, 1 {line.pick.unit || 'dona'}.
        </p>
      ) : (
        <label className="mgr-field">
          <span>{line.site ? 'Narxi' : 'Olish narxi'}, so&apos;m</span>
          <NumberField
            value={line.price}
            min={0}
            max={MAX_GOODS_PRICE}
            onChange={(price) => onChange({ ...line, price: Math.round(price) })}
            testId="b2b-goods-price"
          />
        </label>
      )}
      {line.site && (
        <>
          <p className="mgr-sub" data-testid="b2b-site-note">
            {line.price === line.site.price
              ? 'Bu saytdagi sotuv narxi, tannarx emas. Olish narxini bilsangiz, shu yerga yozing.'
              : `Saytda ${money(line.site.price)} so'mga sotiladi.`}
          </p>
          <a
            className="b2b-head-link"
            href={siteUrl(line.site.url)}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink className="mgr-icon" aria-hidden />
            Saytda ochish, kodi {line.site.article}
          </a>
        </>
      )}
    </>
  );
}

/** an item still without a name is not refused by the server while it is being typed */
const countable = (s: CostSettings): CostSettings => ({
  ...s,
  extra: s.extra.map((e) => ({ ...e, name: e.name.trim() || '—' })),
});
