import { allMaterials, currentTemplate, getMaterial, type CostSettings } from '@dafna/engine';
import { Camera, ExternalLink, LogOut } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import type { StaffUser } from '../auth/staffSession';
import { useI18n } from '../i18n/I18n';
import { useTheme } from '../theme/ThemeProvider';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { liftRangeOf } from '../viewer/liftMotion';
import { Viewer } from '../viewer/Viewer';
import { CostItems } from './CostItems';
import { CostPanel, NumberField, type Wanted } from './CostPanel';
import { Dialog } from './Dialog';
import { AddDialog } from './Dialogs';
import { ErpSearch } from './ErpSearch';
import { FurnitureForm } from './FurnitureForm';
import { OwnForm } from './OwnForm';
import { RequestStrip } from './RequestStrip';
import { saveCostSettings, useCost, type CostState } from './b2bApi';
import { MAX_GOODS_PRICE, type B2bLine, type ErpFound, type GoodsLine } from './request';
import { pickOf, useLineView, useRequest } from './requestState';
import { studioLink } from './studioLink';
import { atSitePrice, sitePicture, siteUrl, useSiteGoods } from './siteGoods';

/**
 * Top: the customer's request, line by line. Under it the chosen line - left: how it is built,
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
  const { t } = useI18n();
  const { logoUrl } = useTheme();
  const request = useRequest();
  const { lines, line } = request;
  const view = useLineView(line);
  const [adding, setAdding] = useState(false);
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
  );
  const template = line?.kind === 'site' ? currentTemplate(line.templateId) : undefined;

  const picture = line && studioLink(line);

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

  const save = async () => {
    if (!draft) return;
    if (draft.extra.some((e) => !e.name.trim())) return setNote('Har bir bandga nom yozing');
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
      <div className="mgr-shell b2b" data-testid="b2b">
        <header className="b2b-head">
          <img src={logoUrl} alt="Dafna" draggable={false} />
          <span className="b2b-title">B2B</span>
          <h1>Tannarx kalkulatori</h1>
          <a className="b2b-head-link" href="/manager" target="_blank" rel="noreferrer">
            <ExternalLink className="mgr-icon" aria-hidden />
            Narxlarni tahrirlash
          </a>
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
        <RequestStrip
          lines={lines}
          selected={line?.id ?? null}
          cost={cost}
          onSelect={request.select}
          onAdd={() => setAdding(true)}
        />
        {line === null ? (
          <div className="b2b-empty">
            <h2>So&apos;rov bo&apos;sh</h2>
            <p>
              Mijoz so&apos;ragan mebellarni qo&apos;shing. O&apos;lchami, ichi, plitasi va
              furniturasini o&apos;zgartirasiz, tannarx darrov chiqadi.
            </p>
            <Button variant="primary" onClick={() => setAdding(true)} data-testid="b2b-add-first">
              Mebel qo&apos;shish
            </Button>
          </div>
        ) : (
          <div className="b2b-body">
            <section className="b2b-form" aria-label="Mebel">
              {line.kind === 'own' ? (
                <OwnForm
                  id={line.id}
                  piece={line.piece}
                  onChange={(piece) => request.update({ ...line, piece })}
                />
              ) : line.kind === 'site' ? (
                <FurnitureForm line={line} onChange={request.update} />
              ) : (
                <GoodsForm key={line.id} line={line} onChange={request.update} />
              )}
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
              {view && picture && (
                <a
                  className="b2b-picture"
                  href={picture}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="b2b-picture"
                >
                  <Camera className="mgr-icon" aria-hidden />
                  Rasmini chiqarish
                </a>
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
                onRemove={() => request.remove(line.id)}
              />
            )}
          </div>
        )}
        {adding && (
          <AddDialog
            siteGoods={siteGoods}
            onAdd={(l) => {
              request.add(l);
              setAdding(false);
            }}
            onClose={() => setAdding(false)}
            fetchImpl={fetchImpl}
          />
        )}
        {wanted && (
          <Dialog title={wanted.title} onClose={() => setWanted(null)}>
            <ErpSearch what={wanted.what} onPick={take} fetchImpl={fetchImpl} />
          </Dialog>
        )}
      </div>
    </>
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
