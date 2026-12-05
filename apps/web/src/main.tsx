import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ManagerPage } from './manager/ManagerPage';
import { ThemeProvider } from './theme/ThemeProvider';
import { ErrorBoundary, PageFailed } from './ui/ErrorBoundary';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
// D-19: the manager's price page (own PIN); everything else is the kiosk. D-42: the office panel
// is light by default, as the website; its light / dark switch keeps the device's choice
const manager = window.location.pathname.replace(/\/+$/, '') === '/manager';
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary fallback={<PageFailed />}>
      {manager ? (
        <ThemeProvider fallback="light">
          <ManagerPage />
        </ThemeProvider>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>,
);
