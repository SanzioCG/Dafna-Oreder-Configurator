import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ThemeProvider } from './theme/ThemeProvider';
import { ErrorBoundary, PageFailed } from './ui/ErrorBoundary';
import { isWebGLError } from './viewer/webgl';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
// D-19: the manager's price page (own PIN); everything else is the kiosk. D-42: the office panel
// is light by default, as the website; its light / dark switch keeps the device's choice
// the website (2026-12-05): a phone visitor never downloads the office panel
const ManagerPage = lazy(() =>
  import('./manager/ManagerPage').then((m) => ({ default: m.ManagerPage })),
);
// ADR-048: the B2B staff's cost calculator, apart from the configurator's screens
const B2bPage = lazy(() => import('./b2b/B2bPage').then((m) => ({ default: m.B2bPage })));
// ADR-051: the ordered product to turn by hand (the drawing's QR code)
const ModelPage = lazy(() => import('./share/ModelPage').then((m) => ({ default: m.ModelPage })));
const page = window.location.pathname.replace(/\/+$/, '');
// 2026-12-11: a browser without WebGL is handled by the 3D's ErrorBoundary (friendly note);
// React's default "caught error" console dump is skipped for it, everything else is logged
createRoot(root, {
  onCaughtError: (error, info) => {
    if (isWebGLError(error)) return;
    console.error(error, info.componentStack);
  },
}).render(
  <StrictMode>
    <ErrorBoundary fallback={<PageFailed />}>
      {page === '/manager' || page === '/b2b' || page === '/3d' ? (
        <ThemeProvider fallback="light" only={page === '/3d' ? 'light' : undefined}>
          <Suspense fallback={null}>
            {page === '/b2b' ? <B2bPage /> : page === '/3d' ? <ModelPage /> : <ManagerPage />}
          </Suspense>
        </ThemeProvider>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>,
);
