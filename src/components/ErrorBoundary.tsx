import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { recordError } from '../lib/observability';

interface ErrorBoundaryProps {
  children: ReactNode;
  scope?: string;
  resetKey?: string | number;
  title?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    recordError(this.props.scope ?? 'app', error, {
      componentStack: info.componentStack?.trim().split('\n')[0] ?? '',
    });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private handleRecover = () => {
    this.setState({ error: null });
    if (this.props.onReset) {
      this.props.onReset();
    } else if (!this.props.scope || this.props.scope === 'app') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="mx-auto my-8 max-w-lg rounded-xl bg-surface p-6 shadow-md"
        >
          <h2 className="mb-2 text-base font-semibold text-foreground">
            {this.props.title ?? 'Algo saiu do esperado ao carregar esta tela'}
          </h2>
          <p className="mb-5 text-sm text-muted">
            {this.state.error.message || 'Erro inesperado na interface.'}
          </p>
          <Button variant="primary" size="sm" onPress={this.handleRecover} className="rounded-lg">
            {this.props.scope && this.props.scope !== 'app'
              ? 'Tentar novamente'
              : 'Recarregar Impluvium'}
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
