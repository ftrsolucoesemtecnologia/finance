import React, { useState } from 'react';
import { AppState, Transaction } from '../types';
import { formatBRL, formatDateBR, getTransactionsForMonth } from '../utils/finance';

interface TransfersViewProps {
  appState: AppState;
  selectedMonth: number;
  selectedYear: number;
  onAddTransfer: () => void;
  onEditTransaction: (txId: string) => void;
  onDeleteTransaction: (txId: string) => void;
}

export const TransfersView: React.FC<TransfersViewProps> = ({
  appState,
  selectedMonth,
  selectedYear,
  onAddTransfer,
  onEditTransaction,
  onDeleteTransaction,
}) => {
  const [allPeriods, setAllPeriods] = useState(true);
  const [search, setSearch] = useState('');
  const [fromFilter, setFromFilter] = useState('all');
  const [toFilter, setToFilter] = useState('all');

  const baseList = allPeriods
    ? [...appState.transactions]
    : getTransactionsForMonth(appState.transactions, selectedMonth, selectedYear);

  const seenGroups = new Set<string>();
  const transfers: Transaction[] = [];
  const searchLower = search.trim().toLowerCase();

  baseList.forEach((tx) => {
    if (!tx.isTransfer) return;

    if (tx.transferGroupId) {
      if (tx.transferRole === 'destination') return;
      if (seenGroups.has(tx.transferGroupId)) return;
      seenGroups.add(tx.transferGroupId);
    }

    const fromId = tx.targetId;
    const toId = tx.transferPeerAccountId || '';

    if (fromFilter !== 'all' && fromId !== fromFilter) return;
    if (toFilter !== 'all' && toId !== toFilter) return;

    if (searchLower) {
      const fromName = (appState.accounts.find((a) => a.id === fromId)?.name || '').toLowerCase();
      const toName = (appState.accounts.find((a) => a.id === toId)?.name || '').toLowerCase();
      const desc = (tx.description || '').toLowerCase();
      if (!desc.includes(searchLower) && !fromName.includes(searchLower) && !toName.includes(searchLower)) {
        return;
      }
    }

    transfers.push(tx);
  });

  const list = transfers.sort((a, b) => b.date.localeCompare(a.date));

  const totalMoved = list.reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const avgMoved = list.length > 0 ? totalMoved / list.length : 0;
  const maxTx = list.reduce<Transaction | null>(
    (best, t) => (!best || Number(t.amount) > Number(best.amount) ? t : best),
    null
  );

  const maxFromName = maxTx ? appState.accounts.find((a) => a.id === maxTx.targetId)?.name || 'Origem' : '';
  const maxToName = maxTx ? appState.accounts.find((a) => a.id === maxTx.transferPeerAccountId)?.name || 'Destino' : '';

  const handleReset = () => {
    setAllPeriods(true);
    setSearch('');
    setFromFilter('all');
    setToFilter('all');
  };

  return (
    <section id="tab-transfers" className="tab-content space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Transferências Bancárias</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Histórico completo de movimentações entre suas contas cadastradas
          </p>
        </div>
        <button
          type="button"
          onClick={onAddTransfer}
          className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 self-start sm:self-auto shadow-xs transition-colors"
        >
          <i className="fa-solid fa-right-left"></i> Nova Transferência
        </button>
      </div>

      {/* Cards de Resumo (KPIs) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Total Movimentado</span>
          <p id="kpiTransfersTotal" className="text-xl font-extrabold text-sky-600 dark:text-sky-400 mt-1">
            {formatBRL(totalMoved)}
          </p>
          <p id="kpiTransfersCount" className="text-[11px] text-slate-500 mt-1">
            {list.length} transferência(s) encontrada(s)
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Ticket Médio</span>
          <p id="kpiTransfersAvg" className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
            {formatBRL(avgMoved)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Valor médio por transferência</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Maior Transferência</span>
          <p id="kpiTransfersMax" className="text-xl font-extrabold text-brand-600 dark:text-brand-400 mt-1">
            {maxTx ? formatBRL(maxTx.amount) : 'R$ 0,00'}
          </p>
          <p id="kpiTransfersMaxSub" className="text-[11px] text-slate-500 mt-1 truncate">
            {maxTx ? `${formatDateBR(maxTx.date)} • ${maxFromName} → ${maxToName}` : '—'}
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <i className="fa-solid fa-filter text-sky-500"></i> Filtros de Transferências
          </h3>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
              <input
                type="checkbox"
                id="transfersAllPeriods"
                checked={allPeriods}
                onChange={(e) => setAllPeriods(e.target.checked)}
                className="rounded text-sky-600 focus:ring-sky-500"
              />
              <span>Mostrar todos os meses</span>
            </label>
            <button
              id="resetTransfersFiltersBtn"
              type="button"
              onClick={handleReset}
              className="text-xs font-semibold text-slate-500 hover:text-sky-600 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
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
              id="transfersSearch"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por descrição..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <select
            id="transfersFromAccountFilter"
            value={fromFilter}
            onChange={(e) => setFromFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <option value="all">Origem: Todas as Contas</option>
            {appState.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            id="transfersToAccountFilter"
            value={toFilter}
            onChange={(e) => setToFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <option value="all">Destino: Todas as Contas</option>
            {appState.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabela de Transferências */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Data</th>
                <th className="py-3.5 px-4">Conta de Origem (Saiu)</th>
                <th className="py-3.5 px-4">Conta de Destino (Entrou)</th>
                <th className="py-3.5 px-4">Descrição</th>
                <th className="py-3.5 px-4 text-right">Valor</th>
                <th className="py-3.5 px-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody id="transfersTableBody" className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {list.map((tx) => {
                const fromAcc = appState.accounts.find((a) => a.id === tx.targetId);
                const toAcc = appState.accounts.find((a) => a.id === tx.transferPeerAccountId);

                return (
                  <tr key={tx.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-300">
                      {formatDateBR(tx.date)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {fromAcc ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: fromAcc.color }}></span>
                          {fromAcc.name}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Conta removida</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <i className="fa-solid fa-arrow-right text-[10px] text-slate-400"></i>
                        {toAcc ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: toAcc.color }}></span>
                            {toAcc.name}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Conta removida</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{tx.description}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-right font-bold text-sky-600 dark:text-sky-400">
                      ⇄ {formatBRL(tx.amount)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx.id)}
                          title="Editar Transferência"
                          className="p-2 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-500/10 transition-colors"
                        >
                          <i className="fa-solid fa-pen text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx.id)}
                          title="Excluir Transferência"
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
          <div id="emptyTransfersState" className="py-12 text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-sky-50 dark:bg-sky-500/10 text-sky-500 flex items-center justify-center mx-auto mb-3 text-xl">
              <i className="fa-solid fa-right-left"></i>
            </div>
            <h3 className="font-semibold text-slate-800 dark:text-slate-200">Nenhuma transferência encontrada</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Ajuste os filtros ou registre uma nova transferência entre suas contas.
            </p>
            <button
              type="button"
              onClick={onAddTransfer}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
            >
              + Nova Transferência
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
