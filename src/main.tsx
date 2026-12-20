import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@heroui/react';
import { CloudStatusProvider } from './lib/cloud/useCloudStatus';
import App from './App';
import './styles/index.css';
import './styles/app.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto my-12 max-w-lg rounded-3xl border border-border bg-surface p-8 shadow-md">
          <h1 className="mb-2 text-xl font-semibold text-foreground">
            Algo saiu do esperado ao atualizar a tela
          </h1>
          <p className="mb-6 text-sm text-muted">
            {this.state.error.message}
          </p>
          <Button variant="primary" onPress={() => window.location.reload()}>
            Recarregar Impluvium
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <CloudStatusProvider>
        <App />
      </CloudStatusProvider>
    </ErrorBoundary>
  </StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
