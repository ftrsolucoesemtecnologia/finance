import React from 'react';
import { TabName } from '../types';
import { MONTH_NAMES_SHORT } from '../utils/finance';

interface HeaderProps {
  currentTab: TabName;
  selectedMonth: number;
  selectedYear: number;
  onChangeMonth: (month: number) => void;
  onChangeYear: (year: number) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onOpenMobileSidebar: () => void;
  onQuickAdd: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const TAB_TITLES: Record<TabName, string> = {
  dashboard: 'Visão Geral',
  transactions: 'Gastos do dia',
  'income-entries': 'Entradas do dia',
  payables: 'Contas a Pagar',
  accounts: 'Contas & Cartões',
  transfers: 'Transferências',
  categories: 'Categorias',
  reports: 'Relatórios',
  backup: 'Exportar & Backup',
  companies: 'Empresas & Acessos',
};

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  selectedMonth,
  selectedYear,
  onChangeMonth,
  onChangeYear,
  onPrevMonth,
  onNextMonth,
  onOpenMobileSidebar,
  onQuickAdd,
  isDark,
  onToggleTheme,
}) => {
  const currentY = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentY - 3; y <= currentY + 3; y++) {
    years.push(y);
  }
  if (!years.includes(selectedYear)) {
    years.push(selectedYear);
    years.sort((a, b) => a - b);
  }

  const showQuickAdd =
    currentTab === 'transactions' || currentTab === 'income-entries' || currentTab === 'transfers';
  const isIncomeTab = currentTab === 'income-entries';
  const isTransferTab = currentTab === 'transfers';

  return (
    <header className="sticky top-0 z-20 h-16 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <button
          id="openSidebarBtn"
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <i className="fa-solid fa-bars text-lg"></i>
        </button>
        <h1 id="pageTitle" className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
          {TAB_TITLES[currentTab] || 'FTR Finance'}
        </h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {currentTab !== 'companies' && (
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-xl p-1 border border-slate-200/70 dark:border-slate-700/70">
            <button
              id="prevMonthBtn"
              type="button"
              title="Mês Anterior"
              onClick={onPrevMonth}
              className="p-1.5 sm:px-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 transition-colors"
            >
              <i className="fa-solid fa-chevron-left text-xs"></i>
            </button>
            <select
              id="globalMonthSelect"
              aria-label="Mês"
              value={selectedMonth}
              onChange={(e) => onChangeMonth(parseInt(e.target.value, 10))}
              className="bg-transparent text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 px-1.5 py-1 focus:outline-none cursor-pointer"
            >
              {MONTH_NAMES_SHORT.map((label, idx) => (
                <option key={label} value={idx} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
                  {label}
                </option>
              ))}
            </select>
            <select
              id="globalYearSelect"
              aria-label="Ano"
              value={selectedYear}
              onChange={(e) => onChangeYear(parseInt(e.target.value, 10))}
              className="bg-transparent text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 pr-1.5 py-1 focus:outline-none cursor-pointer"
            >
              {years.map((y) => (
                <option key={y} value={y} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
                  {y}
                </option>
              ))}
            </select>
            <button
              id="nextMonthBtn"
              type="button"
              title="Próximo Mês"
              onClick={onNextMonth}
              className="p-1.5 sm:px-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 transition-colors"
            >
              <i className="fa-solid fa-chevron-right text-xs"></i>
            </button>
          </div>
        )}

        {showQuickAdd && (
          <button
            id="quickAddTxBtn"
            type="button"
            onClick={onQuickAdd}
            className={`flex items-center gap-2 ${
              isTransferTab
                ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/25'
                : isIncomeTab
                ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25'
                : 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/25'
            } active:scale-[0.99] text-white text-xs sm:text-sm font-semibold px-3 sm:px-4 py-2.5 rounded-xl shadow-sm transition-all`}
          >
            <i className="fa-solid fa-plus"></i>
            <span id="quickAddTxBtnText" className="hidden sm:inline">
              {isTransferTab ? 'Nova Transferência' : isIncomeTab ? 'Nova Entrada' : 'Novo Gasto'}
            </span>
          </button>
        )}

        <button
          id="themeToggleBtn"
          type="button"
          title="Alternar Tema"
          onClick={onToggleTheme}
          className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-amber-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
        >
          <i id="themeIcon" className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`}></i>
        </button>
      </div>
    </header>
  );
};
