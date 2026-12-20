import React from 'react';
import { BrandLogo } from './BrandLogo';
import { logoutUser } from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Ocorreu um erro inesperado ao sincronizar seus dados.';
    let detail: string | null = null;
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.operationType || parsed.path) {
          detail = [parsed.operationType, parsed.path].filter(Boolean).join(' · ');
        }
        if (parsed.error.includes('Quota exceeded')) {
          message =
            'O limite diário gratuito de operações do banco de dados foi atingido. A cota é renovada automaticamente no dia seguinte.';
        } else if (parsed.error.includes('permission') || parsed.error.includes('PERMISSION_DENIED')) {
          message = 'Sem permissão para acessar estes dados. Verifique se está conectado com sua conta Google autorizada.';
        } else {
          message = parsed.error;
        }
      }
    } catch {
      if (error.message.includes('Quota exceeded')) {
        message =
          'O limite diário gratuito de operações do banco de dados foi atingido. A cota é renovada automaticamente no dia seguinte.';
      }
    }
    return { hasError: true, message, detail };
  }

  private handleSignOutAndReload = async () => {
    try {
      await logoutUser();
    } catch {
      // ignore sign-out failures during recovery
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl text-center space-y-4">
            <div className="flex justify-center">
              <BrandLogo variant="icon" size="md" />
            </div>
            <div className="w-11 h-11 rounded-2xl bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto text-lg">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Erro de Sincronização</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{this.state.message}</p>
            {this.state.detail && (
              <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500 break-all">{this.state.detail}</p>
            )}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#081830] hover:bg-[#0f294a] dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-[#081830] text-white text-xs font-semibold transition-colors"
              >
                Recarregar Aplicativo
              </button>
              <button
                type="button"
                onClick={() => void this.handleSignOutAndReload()}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
              >
                Sair e Entrar Novamente
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
