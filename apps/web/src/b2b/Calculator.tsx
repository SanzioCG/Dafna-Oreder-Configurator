import type { CostSettings } from '@dafna/engine';
import { ExternalLink, LogOut } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { StaffUser } from '../auth/staffSession';
import { useI18n } from '../i18n/I18n';
import { TemplateContext } from '../state/templateContext';
import { useConfigurator } from '../state/useConfigurator';
import { useTheme } from '../theme/ThemeProvider';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { liftRangeOf } from '../viewer/liftMotion';
import { Viewer } from '../viewer/Viewer';
import { CostItems } from './CostItems';
import { CostPanel } from './CostPanel';
import { FurnitureForm } from './FurnitureForm';
import { saveCostSettings, useCost, type CostState } from './b2bApi';

/** Left: the furniture; middle: its 3D; right: its cost, or the list of what the cost counts. */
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
  const config = useConfigurator('staff');
  const [quantity, setQuantity] = useState(1);
  const [saved, setSaved] = useState(initial);
  /** the settings being edited (null = the cost is shown); they count at once, before saving */
  const [draft, setDraft] = useState<CostSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const settings = draft ?? saved.settings;

  const { template, params, hasErrors } = config;
  const question = useMemo(
    () => (hasErrors ? null : { template, params, quantity, settings: countable(settings) }),
    [hasErrors, template, params, quantity, settings],
  );
  const cost = useCost(question, fetchImpl);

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
    <TemplateContext.Provider value={template}>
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
        <div className="b2b-body">
          <FurnitureForm config={config} />
          <div className="b2b-stage">
            <ErrorBoundary
              key={template.templateId}
              fallback={<p className="b2b-no3d">{t('viewer.failed')}</p>}
            >
              <Viewer
                view={config.view}
                mode="staff"
                invalid={hasErrors}
                mechanism={{
                  hingeBrand: 'strax',
                  slideBrand: 'strax',
                  demo: null,
                  liftRange: liftRangeOf(template),
                }}
              />
            </ErrorBoundary>
          </div>
          {draft ? (
            <CostItems
              settings={draft}
              services={saved.services}
              total={cost.report?.total ?? null}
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
              config={config}
              cost={cost}
              quantity={quantity}
              onQuantity={setQuantity}
              onItems={() => setDraft(saved.settings)}
            />
          )}
        </div>
      </div>
    </TemplateContext.Provider>
  );
}

/** an item still without a name is not refused by the server while it is being typed */
const countable = (s: CostSettings): CostSettings => ({
  ...s,
  extra: s.extra.map((e) => ({ ...e, name: e.name.trim() || '—' })),
});
