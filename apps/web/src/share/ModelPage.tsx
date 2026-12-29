import { useEffect, useState } from 'react';
import { I18nProvider, useI18n } from '../i18n/I18n';
import { useCatalogExtension } from '../state/catalogSource';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { Viewer } from '../viewer/Viewer';
import { loadSharedModel, type SharedModel } from './sharedModel';

/**
 * ADR-051: the page behind the QR code and the link of the order's drawing. Founder 2026-12-29:
 * very simple - the name, the size, the model to turn, and two buttons (doors, dimensions).
 */
export function ModelPage() {
  useCatalogExtension();
  const [model, setModel] = useState<SharedModel | null>(null);
  const [problem, setProblem] = useState<'link' | 'offline' | null>(null);
  useEffect(() => {
    let alive = true;
    loadSharedModel(window.location.search).then(
      (m) => alive && (m ? setModel(m) : setProblem('link')),
      () => alive && setProblem('offline'),
    );
    return () => {
      alive = false;
    };
  }, []);
  return (
    <I18nProvider key={model?.lang ?? 'uz'} initial={model?.lang ?? 'uz'}>
      <Model model={model} problem={problem} />
    </I18nProvider>
  );
}

function Model({
  model,
  problem,
}: {
  model: SharedModel | null;
  problem: 'link' | 'offline' | null;
}) {
  const { t } = useI18n();
  if (!model)
    return (
      <main className="model-page">
        <p className="model-note" role="status">
          {t(problem ? `model.${problem}` : 'model.loading')}
        </p>
      </main>
    );
  return (
    <main className="model-page">
      <header className="model-head">
        <h1>{model.name}</h1>
        <p>
          {model.sizeMm} {t('unit.mm')}
        </p>
      </header>
      <ErrorBoundary fallback={<p className="model-note">{t('viewer.failed')}</p>}>
        <Viewer view={model.view} invalid={false} simple />
      </ErrorBoundary>
    </main>
  );
}
