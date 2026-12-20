import React from 'react';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  errorMsg: string | null;
  hasLocalDataToMigrate: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onSignIn,
  isSigningIn,
  errorMsg,
  hasLocalDataToMigrate,
  isDark,
  onToggleTheme,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 relative">
      <button
        type="button"
        title="Alternar Tema"
        onClick={onToggleTheme}
        className="absolute top-5 right-5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-xs transition-colors"
      >
        <i className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`}></i>
      </button>

      <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xl p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandLogo variant="icon" size="lg" />
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#081830] dark:text-white">
              FTR <span className="text-brand-600 dark:text-brand-400 font-bold">FINANCE</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Controle Financeiro Pessoal na Nuvem
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-start gap-2.5">
            <i className="fa-solid fa-cloud text-sky-500 mt-0.5"></i>
            <span>Sincronização automática em tempo real entre computador e celular.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <i className="fa-solid fa-shield-halved text-emerald-500 mt-0.5"></i>
            <span>Seus lançamentos ficam salvos com segurança vinculados à sua conta Google.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <i className="fa-solid fa-lock text-amber-500 mt-0.5"></i>
            <span>Acesso restrito exclusivamente à conta autorizada do proprietário.</span>
          </div>
        </div>

        {hasLocalDataToMigrate && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
            <i className="fa-solid fa-database mt-0.5 text-amber-600 dark:text-amber-400"></i>
            <span>
              Encontramos lançamentos locais neste navegador. Ao entrar pela primeira vez, eles serão importados para sua
              nuvem automaticamente.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          disabled={isSigningIn}
          onClick={onSignIn}
          className="w-full py-3.5 px-4 rounded-xl bg-[#081830] hover:bg-[#0f294a] dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-[#081830] disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-sky-900/20 flex items-center justify-center gap-3 transition-all cursor-pointer"
        >
          {isSigningIn ? (
            <>
              <i className="fa-solid fa-spinner fa-spin"></i>
              <span>Conectando...</span>
            </>
          ) : (
            <>
              <i className="fa-brands fa-google text-base"></i>
              <span>Entrar com Google</span>
            </>
          )}
        </button>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-center">
          <BrandLogo variant="full" size="sm" className="opacity-85" />
        </div>
      </div>
    </div>
  );
};
