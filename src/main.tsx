import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { CloudStatusProvider } from './lib/cloud/useCloudStatus';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initWebVitalsObserver } from './lib/observability';
import App from './App';
import './styles/index.css';
import './styles/app.css';

initWebVitalsObserver();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="app" title="Algo saiu do esperado ao atualizar a tela">
      <CloudStatusProvider>
        <App />
      </CloudStatusProvider>
    </ErrorBoundary>
    <Analytics debug={false} />
    <SpeedInsights debug={false} />
  </StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
