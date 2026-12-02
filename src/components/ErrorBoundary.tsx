import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { DsButton } from './ds';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Última linha de defesa: evita ecrã branco e dá ao gestor uma saída. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Kima RH] erro não tratado', error, info.componentStack);
  }

  private reload = () => {
    window.location.reload();
  };

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="w-full max-w-md rounded-ds border border-ds-line bg-ds-surface px-6 py-8 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-ds-danger-soft text-ds-danger-ink">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-ds-title text-ds-ink">Algo correu mal</h1>
          <p className="mt-1 text-ds-body text-ds-muted">
            O ecrã encontrou um erro inesperado. Os dados guardados não foram alterados.
          </p>
          <p className="mt-3 rounded-ds-sm bg-ds-surface-muted px-3 py-2 text-left text-ds-xs text-ds-subtle">
            {this.state.error.message || 'Erro desconhecido'}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <DsButton variant="secondary" size="md" onClick={this.reset}>
              Tentar novamente
            </DsButton>
            <DsButton variant="primary" size="md" onClick={this.reload}>
              <RotateCcw className="h-3.5 w-3.5" />
              Recarregar aplicação
            </DsButton>
          </div>
        </div>
      </div>
    );
  }
}
