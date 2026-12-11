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
const manager = window.location.pathname.replace(/\/+$/, '') === '/manager';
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
      {manager ? (
        <ThemeProvider fallback="light">
          <Suspense fallback={null}>
            <ManagerPage />
          </Suspense>
        </ThemeProvider>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>,
);
