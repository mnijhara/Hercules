import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

// A tab left open across a deploy can hold an index that references
// hashed chunks which no longer exist. Vite surfaces that as
// vite:preloadError; reload once to pick up the fresh index instead of
// leaving the visitor on a broken page. The timestamp guard prevents a
// reload loop if the failure is not deploy-related.
window.addEventListener('vite:preloadError', (event) => {
  const lastReload = Number(sessionStorage.getItem('hercules-preload-reload') || 0);
  if (Date.now() - lastReload < 60_000) return; // let ErrorBoundary show
  event.preventDefault();
  sessionStorage.setItem('hercules-preload-reload', String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
