import React, { useState } from 'react';
import financeHeroImg from '../assets/images/ftr_finance_login_hero_1798475078064.jpg';
import financeBadgeImg from '../assets/images/ftr_finance_logo_badge_1798475078066.jpg';

interface AuthScreenProps {
  onSignIn: () => void;
  onSignInRedirect: () => void;
  isSigningIn: boolean;
  errorMsg: string | null;
  errorCode: string | null;
  firebaseProjectId: string;
  hasLocalDataToMigrate: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/web-storage-unsupported',
]);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onSignIn,
  onSignInRedirect,
  isSigningIn,
  errorMsg,
  errorCode,
  firebaseProjectId,
  hasLocalDataToMigrate,
  isDark,
  onToggleTheme,
}) => {
  const [copiedDomain, setCopiedDomain] = useState(false);
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const showUnauthorizedDomainHelp = errorCode === 'auth/unauthorized-domain' && !!currentHost;
  const showRedirectFallback = !!errorCode && POPUP_FALLBACK_CODES.has(errorCode);
  const authSettingsUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`;

  const handleCopyDomain = async () => {
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6 relative">
      <button
        type="button"
        title="Alternar Tema"
        aria-label="Alternar Tema"
        onClick={onToggleTheme}
        className="absolute top-4 right-4 sm:top-5 sm:right-5 z-20 p-2.5 rounded-xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-xs transition-colors cursor-pointer"
      >
        <i className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`}></i>
      </button>

      <div className="max-w-4xl w-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Left Hero Panel */}
        <div className="md:col-span-6 relative min-h-[260px] md:min-h-[600px] overflow-hidden bg-gradient-to-br from-[#081830] via-[#0b3158] to-[#064e3b]">
          <img
            src={financeHeroImg}
            alt="FTR Finance — Controle Inteligente de Finanças Pessoais"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-top"
          />

          <div className="absolute inset-0 flex flex-col justify-end p-7 sm:p-8 bg-gradient-to-t from-[#050f1f]/95 via-[#050f1f]/35 to-transparent">
            <div className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-300/40 backdrop-blur-sm text-emerald-50 text-xs font-medium mb-3">
              <i className="fa-solid fa-cloud text-emerald-300 text-[11px]"></i>
              <span>Sincronização em Tempo Real na Nuvem</span>
            </div>

            <h2 className="text-3xl sm:text-[34px] font-extrabold tracking-tight leading-tight text-white">
              FTR <span className="text-emerald-400">Finance</span>
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-200/95 font-medium mt-1">
              Controle Inteligente de Finanças Pessoais
            </p>
          </div>
        </div>

        {/* Right Login Panel */}
        <div className="md:col-span-6 p-8 sm:p-10 md:p-12 flex flex-col justify-center bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3.5 mb-6">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-white border border-slate-200/90 dark:border-slate-700 shadow-xs shrink-0 flex items-center justify-center">
              <img
                src={financeBadgeImg}
                alt="Logo Finance"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.55]"
              />
            </div>
            <div>
              <h1 className="text-xl sm:text-[1.35rem] font-extrabold tracking-tight text-[#081830] dark:text-white leading-tight">
                Acesso na Nuvem
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                Entre com sua conta Google para sincronizar todas as suas finanças
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <div className="p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
              <div className="flex items-center gap-2.5 text-sm font-bold text-[#081830] dark:text-white">
                <i className="fa-solid fa-shield-halved text-emerald-600 dark:text-emerald-400 text-base"></i>
                <span>Contas, Cartões e Relatórios na Nuvem</span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Ao entrar com a mesma conta Google no celular ou computador, todos os seus lançamentos, contas a pagar e relatórios atualizam ao vivo.
              </p>
            </div>

            {hasLocalDataToMigrate && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                <i className="fa-solid fa-database mt-0.5 text-amber-600 dark:text-amber-400"></i>
                <span>
                  Encontramos lançamentos locais neste navegador. Ao entrar pela primeira vez, eles serão importados para sua
                  nuvem automaticamente.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 space-y-2.5">
                <p className="leading-relaxed">{errorMsg}</p>

                {showUnauthorizedDomainHelp && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-rose-200/80 dark:border-rose-800/60">
                      <code className="text-[11px] font-mono text-slate-800 dark:text-slate-100 truncate">
                        {currentHost}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyDomain()}
                        className="px-2.5 py-1 rounded-md bg-[#081830] dark:bg-cyan-500 text-white dark:text-[#081830] text-[11px] font-semibold shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        {copiedDomain ? 'Copiado!' : 'Copiar'}
                      </button>
                    </div>
                    <a
                      href={authSettingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-800 dark:text-rose-200 underline hover:opacity-80"
                    >
                      <span>Abrir Domínios autorizados no Firebase Console</span>
                      <i className="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                    </a>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignIn}
                className="w-full py-4 px-5 rounded-xl bg-gradient-to-r from-[#0b4fd8] via-[#0284c7] to-[#059669] hover:from-[#0841b8] hover:via-[#0369a1] hover:to-[#047857] disabled:opacity-60 text-white text-base font-bold shadow-lg shadow-sky-600/20 flex items-center justify-center gap-3 transition-all cursor-pointer active:scale-[0.99]"
              >
                {isSigningIn ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin"></i>
                    <span>Conectando...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-brands fa-google text-lg"></i>
                    <span>Entrar com Google</span>
                  </>
                )}
              </button>

              {showRedirectFallback && (
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={onSignInRedirect}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <i className="fa-solid fa-arrow-right-to-bracket text-[11px]"></i>
                  <span>Tentar login por redirecionamento</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
