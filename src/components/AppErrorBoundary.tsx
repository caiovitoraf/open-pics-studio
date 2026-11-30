import { Component, type ErrorInfo, type ReactNode } from 'react';
import { encodeRecipeToToken } from '../store/recipeCodec';
import { useEditorStore } from '../store/useEditorStore';
import { BrandMark } from './ui/BrandMark';

const RECOVERY_RECIPE_KEY = 'openpics_recovery_recipe_v1';

export function readAndClearRecoveryRecipeToken(): string | null {
  try {
    const tok = sessionStorage.getItem(RECOVERY_RECIPE_KEY);
    if (tok) sessionStorage.removeItem(RECOVERY_RECIPE_KEY);
    return tok;
  } catch {
    return null;
  }
}

interface Props {
  children: ReactNode;
  compact?: boolean;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Erro inesperado ao renderizar o estúdio.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    try {
      const recipe = useEditorStore.getState().recipe;
      const token = encodeRecipeToToken(recipe);
      sessionStorage.setItem(RECOVERY_RECIPE_KEY, token);
    } catch {
      // ignore storage errors
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] p-4 shadow-2xl"
        >
          <p className="text-sm font-semibold text-[var(--ink-1)]">
            Não foi possível abrir este painel
          </p>
          <p className="mt-1 text-xs text-[var(--ink-2)]">
            {this.state.message} Sua receita atual foi preservada.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-[44px] flex-1 rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] px-4 text-xs font-semibold text-[var(--ink-1)] transition-transform active:scale-[0.96]"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[44px] flex-1 rounded-full bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-ink)]"
            >
              Recarregar estúdio
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="kino-stage-aura flex h-[100dvh] w-full items-center justify-center p-6 text-[var(--ink-1)]"
      >
        <div className="w-full max-w-md rounded-3xl border border-[var(--border-strong)] bg-[var(--surface-1)] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-2)]">
            <BrandMark size={34} />
          </div>
          <h1 className="mt-4 text-lg font-bold">Algo interrompeu o laboratório</h1>
          <p className="mt-2 text-sm text-[var(--ink-2)]">{this.state.message}</p>
          <p className="mt-1 text-xs text-[var(--ink-3)]">
            Salvamos sua receita atual automaticamente para restaurar ao recarregar.
          </p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-[44px] flex-1 rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] px-4 text-sm font-semibold text-[var(--ink-1)] transition-transform active:scale-[0.96]"
            >
              Tentar recuperar
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[44px] flex-1 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)]"
            >
              Recarregar página
            </button>
          </div>
        </div>
      </div>
    );
  }
}
