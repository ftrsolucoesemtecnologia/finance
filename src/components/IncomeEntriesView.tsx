import React, { useState } from 'react';
import { AppState } from '../types';
import { formatBRL, formatDateBR, getTargetName, getTransactionsForMonth } from '../utils/finance';

interface IncomeEntriesViewProps {
  appState: AppState;
  selectedMonth: number;
  selectedYear: number;
  onAddIncome: () => void;
  onEditTransaction: (txId: string) => void;
  onDeleteTransaction: (txId: string) => void;
  onToggleStatus: (txId: string) => void;
}

export const IncomeEntriesView: React.FC<IncomeEntriesViewProps> = ({
  appState,
  selectedMonth,
  selectedYear,
  onAddIncome,
  onEditTransaction,
  onDeleteTransaction,
  onToggleStatus,
}) => {
  const [allPeriods, setAllPeriods] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [account, setAccount] = useState('all');
  const [status, setStatus] = useState('all');

  const baseList = allPeriods
    ? [...appState.transactions]
    : getTransactionsForMonth(appState.transactions, selectedMonth, selectedYear);

  const list = baseList
    .filter((tx) => {
      if (tx.isInstallmentChild || tx.isTransfer) return false;
      if (tx.type !== 'income') return false;
      if (search.trim() && !tx.description.toLowerCase().includes(search.trim().toLowerCase())) return false;
      if (category !== 'all' && tx.categoryId !== category) return false;
      if (status !== 'all' && tx.status !== status) return false;
      if (account !== 'all') {
        const [tType, tId] = account.split(':');
        if (tx.targetType !== tType || tx.targetId !== tId) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const sumIn = list.reduce((s, t) => s + Number(t.amount), 0);

  const handleReset = () => {
    setAllPeriods(false);
    setSearch('');
    setCategory('all');
    setAccount('all');
    setStatus('all');
  };

  return (
    <section id="tab-income-entries" className="tab-content space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <i className="fa-solid fa-filter text-emerald-500"></i> Filtros de Entradas (Receitas)
          </h2>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
              <input
                type="checkbox"
                id="incomeFilterAllPeriods"
                checked={allPeriods}
                onChange={(e) => setAllPeriods(e.target.checked)}
                className="rounded text-emerald-600 focus:ring-emerald-500"
              />
              <span>Mostrar todos os meses</span>
            </label>
            <button
              id="resetIncomeFiltersBtn"
              type="button"
              onClick={handleReset}
              className="text-xs font-semibold text-slate-500 hover:text-emerald-600 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Limpar filtros
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative lg:col-span-2">
            <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input
              type="text"
              id="incomeFilterSearch"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar entrada/receita por descrição..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <select
            id="incomeFilterCategory"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">Todas Categorias de Receita</option>
            {appState.categories
              .filter((c) => c.type === 'income')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>

          <select
            id="incomeFilterAccount"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">Todas as Contas</option>
            {appState.accounts.map((a) => (
              <option key={`account:${a.id}`} value={`account:${a.id}`}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Status:</span>
            <select
              id="incomeFilterStatus"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none"
            >
              <option value="all">Todos</option>
              <option value="paid">Recebido</option>
              <option value="pending">Pendente</option>
            </select>
          </div>
          <div id="incomeFilteredSummaryBadge" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            {list.length} entrada(s) •{' '}
            <span className="text-emerald-600 dark:text-emerald-400">+{formatBRL(sumIn)}</span>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Data</th>
                <th className="py-3.5 px-4">Descrição</th>
                <th className="py-3.5 px-4">Categoria</th>
                <th className="py-3.5 px-4">Conta de Destino</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Valor</th>
                <th className="py-3.5 px-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody id="incomeEntriesTableBody" className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {list.map((tx) => {
                const cat = appState.categories.find((c) => c.id === tx.categoryId) || {
                  name: 'Sem Categoria',
                  icon: 'fa-tag',
                  color: '#10b981',
                };
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-300">
                      {formatDateBR(tx.date)}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{tx.description}</div>
                      {tx.recurrenceTag && (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                          <i className="fa-solid fa-repeat mr-1"></i>
                          {tx.recurrenceTag}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium"
                        style={{ backgroundColor: `${cat.color}18`, color: cat.color }}
                      >
                        <i className={`fa-solid ${cat.icon} text-[10px]`}></i> {cat.name}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                      {getTargetName(tx, appState.accounts, appState.cards)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleStatus(tx.id)}
                        title="Clique para alternar status"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                          tx.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                        }`}
                      >
                        <i className={`fa-solid ${tx.status === 'paid' ? 'fa-check-circle' : 'fa-clock'}`}></i>
                        {tx.status === 'paid' ? 'Recebido' : 'Pendente'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-right font-bold text-emerald-600 dark:text-emerald-400">
                      + {formatBRL(tx.amount)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx.id)}
                          title="Editar Receita"
                          className="p-2 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-500/10 transition-colors"
                        >
                          <i className="fa-solid fa-pen text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx.id)}
                          title="Excluir Receita"
                          className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                        >
                          <i className="fa-solid fa-trash text-xs"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {list.length === 0 && (
          <div id="emptyIncomeEntriesState" className="py-12 text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-3 text-xl">
              <i className="fa-solid fa-money-bill-trend-up"></i>
            </div>
            <h3 className="font-semibold text-slate-800 dark:text-slate-200">Nenhuma entrada encontrada</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">Tente ajustar os filtros ou adicione uma nova receita.</p>
            <button
              type="button"
              onClick={onAddIncome}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              + Adicionar Receita
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
