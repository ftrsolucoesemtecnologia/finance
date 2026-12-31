import React from 'react';
import { TabName } from '../types';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  currentTab: TabName;
  onSelectTab: (tab: TabName) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  pendingPayablesCount: number;
  isSeedData: boolean;
  isEmptyData: boolean;
  onClearSeed: () => void;
  onRestoreSeed: () => void;
  userEmail?: string | null;
  userDisplayName?: string | null;
  userPhotoURL?: string | null;
  isMaster?: boolean;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
  pendingPayablesCount,
  isSeedData,
  isEmptyData,
  onClearSeed,
  onRestoreSeed,
  userEmail,
  userDisplayName,
  userPhotoURL,
  isMaster = false,
  onLogout,
}) => {
  const navBtnClass = (tab: TabName, isPayables = false) => {
    const baseLayout = isPayables ? 'justify-between' : 'gap-3';
    if (currentTab === tab) {
      return `nav-btn w-full flex items-center ${baseLayout} px-4 py-3 rounded-xl text-sm font-semibold transition-all bg-sky-50 text-[#081830] dark:bg-cyan-500/15 dark:text-cyan-300`;
    }
    return `nav-btn w-full flex items-center ${baseLayout} px-4 py-3 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-all`;
  };

  return (
    <>
      <aside
        id="sidebar"
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transform ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 transition-transform duration-200 ease-in-out flex flex-col justify-between`}
      >
        <div>
          {/* Logo FTR Finance */}
          <div className="h-16 flex items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
            <BrandLogo variant="compact" size="md" />
            <button
              id="closeSidebarBtn"
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>

          {/* Menu de Navegação */}
          <nav className="p-4 space-y-1.5" id="mainNav">
            <button type="button" onClick={() => onSelectTab('dashboard')} className={navBtnClass('dashboard')}>
              <i className="fa-solid fa-chart-pie w-5 text-center"></i>
              <span>Visão Geral</span>
            </button>
            <button type="button" onClick={() => onSelectTab('transactions')} className={navBtnClass('transactions')}>
              <i className="fa-solid fa-arrow-trend-down w-5 text-center"></i>
              <span>Gastos do dia</span>
            </button>
            <button type="button" onClick={() => onSelectTab('income-entries')} className={navBtnClass('income-entries')}>
              <i className="fa-solid fa-arrow-trend-up w-5 text-center"></i>
              <span>Entradas do dia</span>
            </button>
            <button type="button" onClick={() => onSelectTab('payables')} className={navBtnClass('payables', true)}>
              <span className="flex items-center gap-3">
                <i className="fa-solid fa-file-invoice-dollar w-5 text-center"></i>
                <span>Contas a Pagar</span>
              </span>
              {pendingPayablesCount > 0 && (
                <span
                  id="sidebarPayablesBadge"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                >
                  {pendingPayablesCount}
                </span>
              )}
            </button>
            <button type="button" onClick={() => onSelectTab('accounts')} className={navBtnClass('accounts')}>
              <i className="fa-solid fa-building-columns w-5 text-center"></i>
              <span>Contas & Cartões</span>
            </button>
            <button type="button" onClick={() => onSelectTab('transfers')} className={navBtnClass('transfers')}>
              <i className="fa-solid fa-right-left w-5 text-center"></i>
              <span>Transferências</span>
            </button>
            <button type="button" onClick={() => onSelectTab('categories')} className={navBtnClass('categories')}>
              <i className="fa-solid fa-tags w-5 text-center"></i>
              <span>Categorias</span>
            </button>
            <button type="button" onClick={() => onSelectTab('reports')} className={navBtnClass('reports')}>
              <i className="fa-solid fa-chart-column w-5 text-center"></i>
              <span>Relatórios</span>
            </button>
            <button type="button" onClick={() => onSelectTab('backup')} className={navBtnClass('backup')}>
              <i className="fa-solid fa-file-export w-5 text-center"></i>
              <span>Exportar & Backup</span>
            </button>
            {isMaster && (
              <button
                type="button"
                onClick={() => onSelectTab('companies')}
                className={
                  currentTab === 'companies'
                    ? 'nav-btn w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'nav-btn w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-indigo-600/90 dark:text-indigo-300/90 hover:bg-indigo-50/70 dark:hover:bg-indigo-500/10 transition-all'
                }
              >
                <i className="fa-solid fa-building-shield w-5 text-center"></i>
                <span>Empresas &amp; Acessos</span>
              </button>
            )}
          </nav>
        </div>

        {/* Rodapé Sidebar */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {isSeedData && (
            <div
              id="seedBanner"
              className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 text-xs"
            >
              <p className="font-semibold text-amber-800 dark:text-amber-300 mb-1 flex items-center gap-1.5">
                <i className="fa-solid fa-flask"></i> Modo Demonstração
              </p>
              <p className="text-amber-700/90 dark:text-amber-400/80 mb-2 leading-relaxed">
                Dados fictícios carregados para teste.
              </p>
              <button
                id="clearSeedBtn"
                type="button"
                onClick={onClearSeed}
                className="w-full py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium transition-colors text-center shadow-sm"
              >
                Limpar Dados de Exemplo
              </button>
            </div>
          )}

          {!isSeedData && isEmptyData && (
            <div id="restoreSeedBanner" className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-xs">
              <p className="text-slate-600 dark:text-slate-400 mb-2">Deseja popular novamente com dados fictícios?</p>
              <button
                id="restoreSeedBtn"
                type="button"
                onClick={onRestoreSeed}
                className="w-full py-1.5 px-2.5 rounded-lg bg-[#081830] hover:bg-[#0f294a] dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-[#081830] text-white font-medium transition-colors"
              >
                Carregar Dados de Exemplo
              </button>
            </div>
          )}

          {userEmail && (
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {userPhotoURL ? (
                  <img
                    src={userPhotoURL}
                    alt={userDisplayName || 'Usuário'}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-sky-100 dark:bg-cyan-500/20 text-[#081830] dark:text-cyan-300 flex items-center justify-center text-xs font-bold shrink-0">
                    {(userDisplayName || userEmail || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {userDisplayName || 'Conta Google'}
                    </p>
                    {isMaster && (
                      <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-cyan-100 text-[#081830] dark:bg-cyan-500/20 dark:text-cyan-300">
                        Master
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{userEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sair da conta"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors shrink-0"
              >
                <i className="fa-solid fa-right-from-bracket text-xs"></i>
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Nuvem Sincronizada
            </span>
            <span>v3.0</span>
          </div>
        </div>
      </aside>

      {isOpenMobile && (
        <div
          id="sidebarBackdrop"
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-30 lg:hidden"
        />
      )}
    </>
  );
};
