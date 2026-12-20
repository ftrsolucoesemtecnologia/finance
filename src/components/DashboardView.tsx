import React, { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
import { AppState, TabName } from '../types';
import {
  formatBRL,
  formatDateBR,
  getAccountCurrentBalance,
  getCardInvoiceSummaries,
  getCardStats,
  getTargetName,
  getTransactionsForMonth,
  isCardInvoiceSettlementTx,
  MONTH_NAMES_SHORT,
  toISODate,
} from '../utils/finance';

Chart.register(...registerables);

interface DashboardViewProps {
  appState: AppState;
  selectedMonth: number;
  selectedYear: number;
  isDark: boolean;
  onSwitchTab: (tab: TabName) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  appState,
  selectedMonth,
  selectedYear,
  isDark,
  onSwitchTab,
}) => {
  const evolutionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const categoryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const evolutionChartRef = useRef<Chart | null>(null);
  const categoryChartRef = useRef<Chart | null>(null);

  const monthTxs = getTransactionsForMonth(appState.transactions, selectedMonth, selectedYear);
  const totalAccountsBalance = appState.accounts.reduce(
    (sum, acc) => sum + getAccountCurrentBalance(acc.id, appState.accounts, appState.transactions),
    0
  );

  let incomePaid = 0;
  let incomePending = 0;
  let expensePaid = 0;
  let expensePending = 0;

  monthTxs.forEach((tx) => {
    if (tx.isInstallmentParent || tx.isTransfer) return;
    const amt = Number(tx.amount);
    if (tx.type === 'income') {
      if (tx.status === 'paid') incomePaid += amt;
      else incomePending += amt;
    } else {
      if (tx.status === 'paid') expensePaid += amt;
      else expensePending += amt;
    }
  });

  const totalIncome = incomePaid + incomePending;
  const totalExpense = expensePaid + expensePending;
  const monthBalance = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? Math.round((monthBalance / totalIncome) * 100) : 0;

  // Due alerts (within 5 days or overdue)
  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() + 5);
  const limitStr = toISODate(limitDate);
  const urgentAccountPending = appState.transactions
    .filter(
      (tx) =>
        tx.type === 'expense' &&
        !tx.isTransfer &&
        tx.targetType !== 'card' &&
        tx.status === 'pending' &&
        tx.date <= limitStr
    )
    .map((tx) => ({ id: tx.id, description: tx.description, date: tx.date, amount: Number(tx.amount) }));

  const urgentCardInvoices = getCardInvoiceSummaries(appState.cards, appState.transactions)
    .filter((inv) => !inv.isPaid && inv.remainingAmount > 0 && inv.dueDate <= limitStr)
    .map((inv) => ({
      id: inv.key,
      description: `Fatura Cartão ${inv.card.name} (${inv.monthLabel})`,
      date: inv.dueDate,
      amount: inv.remainingAmount,
    }));

  const urgentPending = [...urgentAccountPending, ...urgentCardInvoices].sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  // Recent transactions
  const sortedRecent = [...monthTxs]
    .filter(
      (t) =>
        !t.isInstallmentChild &&
        !t.isTransfer &&
        !isCardInvoiceSettlementTx(t) &&
        t.type === 'expense' &&
        t.status === 'paid'
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  // Category distribution for doughnut chart
  const expenseByCat: Record<string, number> = {};
  monthTxs
    .filter((t) => t.type === 'expense' && !t.isInstallmentParent && !t.isTransfer)
    .forEach((t) => {
      expenseByCat[t.categoryId] = (expenseByCat[t.categoryId] || 0) + Number(t.amount);
    });
  const catEntries = Object.entries(expenseByCat).sort((a, b) => b[1] - a[1]);

  useEffect(() => {
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(148, 163, 184, 0.15)';

    const labels6M: string[] = [];
    const incomes6M: number[] = [];
    const expenses6M: number[] = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(selectedYear, selectedMonth - i, 1);
      const m = d.getMonth();
      const y = d.getFullYear();
      labels6M.push(`${MONTH_NAMES_SHORT[m]}/${String(y).slice(-2)}`);

      const txs = getTransactionsForMonth(appState.transactions, m, y);
      let inc = 0;
      let exp = 0;
      txs.forEach((t) => {
        if (t.isInstallmentParent || t.isTransfer) return;
        if (t.type === 'income') inc += Number(t.amount);
        else exp += Number(t.amount);
      });
      incomes6M.push(inc);
      expenses6M.push(exp);
    }

    if (evolutionChartRef.current) {
      evolutionChartRef.current.destroy();
      evolutionChartRef.current = null;
    }

    if (evolutionCanvasRef.current) {
      const ctxEvo = evolutionCanvasRef.current.getContext('2d');
      if (ctxEvo) {
        evolutionChartRef.current = new Chart(ctxEvo, {
          type: 'bar',
          data: {
            labels: labels6M,
            datasets: [
              {
                label: 'Receitas',
                data: incomes6M,
                backgroundColor: '#10b981',
                borderRadius: 6,
                maxBarThickness: 28,
              },
              {
                label: 'Despesas',
                data: expenses6M,
                backgroundColor: '#f43f5e',
                borderRadius: 6,
                maxBarThickness: 28,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: {
                position: 'top',
                align: 'end',
                labels: { color: textColor, usePointStyle: true, boxWidth: 8, font: { family: 'Plus Jakarta Sans', size: 11 } },
              },
              tooltip: {
                callbacks: {
                  label: (ctx) => `${ctx.dataset.label}: ${formatBRL(Number(ctx.raw))}`,
                },
              },
            },
            scales: {
              x: { grid: { display: false }, ticks: { color: textColor, font: { family: 'Plus Jakarta Sans', size: 11 } } },
              y: {
                grid: { color: gridColor },
                ticks: {
                  color: textColor,
                  font: { family: 'Plus Jakarta Sans', size: 11 },
                  callback: (val) => 'R$ ' + Number(val).toLocaleString('pt-BR'),
                },
              },
            },
          },
        });
      }
    }

    if (categoryChartRef.current) {
      categoryChartRef.current.destroy();
      categoryChartRef.current = null;
    }

    if (catEntries.length > 0 && categoryCanvasRef.current) {
      const ctxCat = categoryCanvasRef.current.getContext('2d');
      if (ctxCat) {
        const labels: string[] = [];
        const data: number[] = [];
        const bgColors: string[] = [];

        catEntries.forEach(([catId, total]) => {
          const cat = appState.categories.find((c) => c.id === catId) || { name: 'Outros', color: '#94a3b8' };
          labels.push(cat.name);
          data.push(total);
          bgColors.push(cat.color);
        });

        categoryChartRef.current = new Chart(ctxCat, {
          type: 'doughnut',
          data: {
            labels,
            datasets: [
              {
                data,
                backgroundColor: bgColors,
                borderWidth: 2,
                borderColor: isDark ? '#0f172a' : '#ffffff',
                hoverOffset: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '66%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  color: textColor,
                  usePointStyle: true,
                  boxWidth: 8,
                  padding: 14,
                  font: { family: 'Plus Jakarta Sans', size: 11 },
                },
              },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    const total = (ctx.dataset.data as number[]).reduce((a, b) => a + b, 0);
                    const val = Number(ctx.raw);
                    const pct = total > 0 ? Math.round((val / total) * 100) : 0;
                    return `${ctx.label}: ${formatBRL(val)} (${pct}%)`;
                  },
                },
              },
            },
          },
        });
      }
    }

    return () => {
      if (evolutionChartRef.current) {
        evolutionChartRef.current.destroy();
        evolutionChartRef.current = null;
      }
      if (categoryChartRef.current) {
        categoryChartRef.current.destroy();
        categoryChartRef.current = null;
      }
    };
  }, [appState, selectedMonth, selectedYear, isDark]);

  return (
    <section id="tab-dashboard" className="tab-content space-y-6">
      {/* Alerta de Vencimentos Próximos */}
      {urgentPending.length > 0 && (
        <div id="dueAlertsContainer">
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <i className="fa-solid fa-bell"></i>
              </div>
              <div>
                <h3 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  Atenção: Você possui {urgentPending.length} conta(s) a pagar vencendo em breve ou atrasada(s)
                </h3>
                <p className="text-xs text-amber-800/90 dark:text-amber-300/80 mt-0.5">
                  {urgentPending
                    .slice(0, 3)
                    .map((t) => `${t.description} (${formatDateBR(t.date)} - ${formatBRL(t.amount)})`)
                    .join(' • ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSwitchTab('payables')}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 self-start sm:self-auto"
            >
              Ir para Contas a Pagar
            </button>
          </div>
        </div>
      )}

      {/* Cards de Resumo (KPIs) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Saldo Total Contas</span>
            <div className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center">
              <i className="fa-solid fa-landmark"></i>
            </div>
          </div>
          <p id="kpiTotalBalance" className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {formatBRL(totalAccountsBalance)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">Soma de todas as contas ativas</p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Receitas do Mês</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <i className="fa-solid fa-arrow-trend-up"></i>
            </div>
          </div>
          <p id="kpiMonthIncome" className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tracking-tight">
            {formatBRL(totalIncome)}
          </p>
          <p id="kpiMonthIncomeSub" className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {formatBRL(incomePending)} a receber
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Despesas do Mês</span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <i className="fa-solid fa-arrow-trend-down"></i>
            </div>
          </div>
          <p id="kpiMonthExpense" className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 tracking-tight">
            {formatBRL(totalExpense)}
          </p>
          <p id="kpiMonthExpenseSub" className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {formatBRL(expensePending)} pendentes
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Balanço Mensal</span>
            <div className="w-9 h-9 rounded-xl bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
              <i className="fa-solid fa-scale-balanced"></i>
            </div>
          </div>
          <p
            id="kpiMonthBalance"
            className={`text-2xl font-extrabold tracking-tight ${
              monthBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatBRL(monthBalance)}
          </p>
          <p id="kpiSavingsRate" className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {totalIncome > 0
              ? savingsRate >= 0
                ? `Economia de ${savingsRate}% da receita`
                : `Déficit de ${Math.abs(savingsRate)}%`
              : 'Sem receitas registradas'}
          </p>
        </div>
      </div>

      {/* Gráficos Interativos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-bold text-base text-slate-900 dark:text-white">Receitas vs. Despesas</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Evolução nos últimos 6 meses</p>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              Semestral
            </span>
          </div>
          <div className="relative flex-1 min-h-[260px]">
            <canvas ref={evolutionCanvasRef} id="evolutionChart"></canvas>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-bold text-base text-slate-900 dark:text-white">Despesas por Categoria</h2>
              <p id="categoryChartSubtitle" className="text-xs text-slate-500 dark:text-slate-400">
                Distribuição no mês atual
              </p>
            </div>
          </div>
          <div className="relative flex-1 min-h-[260px] flex items-center justify-center">
            {catEntries.length === 0 ? (
              <div id="emptyCategoryChartMsg" className="text-center text-sm text-slate-400">
                <i className="fa-solid fa-chart-pie text-3xl mb-2 opacity-40 block"></i>
                Nenhuma despesa registrada neste mês.
              </div>
            ) : (
              <canvas ref={categoryCanvasRef} id="categoryChart"></canvas>
            )}
          </div>
        </div>
      </div>

      {/* Últimas Transações & Resumo de Contas/Cartões */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-base text-slate-900 dark:text-white">Últimos Gastos do Dia (Mês)</h2>
            <button
              type="button"
              onClick={() => onSwitchTab('transactions')}
              className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
            >
              Ver todos <i className="fa-solid fa-arrow-right ml-1"></i>
            </button>
          </div>
          <div id="recentTransactionsList" className="divide-y divide-slate-100 dark:divide-slate-800">
            {sortedRecent.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">Nenhuma transação registrada para este período.</p>
            ) : (
              sortedRecent.map((tx) => {
                if (tx.isTransfer) {
                  const fromAcc = appState.accounts.find((a) => a.id === tx.targetId)?.name || 'Origem';
                  const toAcc = appState.accounts.find((a) => a.id === tx.transferPeerAccountId)?.name || 'Destino';
                  return (
                    <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-sky-600 text-white shrink-0 text-xs">
                          <i className="fa-solid fa-right-left"></i>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{tx.description}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {formatDateBR(tx.date)} • {fromAcc} → {toAcc}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-sky-600 dark:text-sky-400">⇄ {formatBRL(tx.amount)}</p>
                        <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                          Transferência
                        </span>
                      </div>
                    </div>
                  );
                }

                const cat = appState.categories.find((c) => c.id === tx.categoryId) || {
                  name: 'Geral',
                  icon: 'fa-tag',
                  color: '#64748b',
                };
                const sourceName = getTargetName(tx, appState.accounts, appState.cards);
                const isIncome = tx.type === 'income';
                return (
                  <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 text-xs"
                        style={{ backgroundColor: cat.color }}
                      >
                        <i className={`fa-solid ${cat.icon}`}></i>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{tx.description}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {formatDateBR(tx.date)} • {cat.name} • {sourceName}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-bold ${
                          isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {isIncome ? '+' : '-'} {formatBRL(tx.amount)}
                      </p>
                      <span
                        className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          tx.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'
                        }`}
                      >
                        {tx.status === 'paid' ? (isIncome ? 'Recebido' : 'Pago') : 'Pendente'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-base text-slate-900 dark:text-white">Minhas Contas</h2>
              <button
                type="button"
                onClick={() => onSwitchTab('accounts')}
                className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
              >
                Gerenciar
              </button>
            </div>
            <div id="dashboardAccountsList" className="space-y-2.5">
              {appState.accounts.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma conta cadastrada.</p>
              ) : (
                appState.accounts.map((acc) => {
                  const bal = getAccountCurrentBalance(acc.id, appState.accounts, appState.transactions);
                  return (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: acc.color }}></span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{acc.name}</p>
                          <p className="text-[10px] text-slate-400">{acc.type}</p>
                        </div>
                      </div>
                      <span className={`text-xs font-bold ${bal >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'}`}>
                        {formatBRL(bal)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-base text-slate-900 dark:text-white">Faturas de Cartão (Mês)</h2>
              <button
                type="button"
                onClick={() => onSwitchTab('accounts')}
                className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
              >
                Detalhes
              </button>
            </div>
            <div id="dashboardCardsList" className="space-y-3">
              {appState.cards.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum cartão cadastrado.</p>
              ) : (
                appState.cards.map((card) => {
                  const stats = getCardStats(card, appState.transactions, selectedMonth, selectedYear);
                  const pct = card.limit > 0 ? Math.min(100, Math.round((stats.totalUsed / card.limit) * 100)) : 0;
                  return (
                    <div key={card.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                          <i className="fa-solid fa-credit-card" style={{ color: card.color }}></i> {card.name}
                        </span>
                        <span className="text-xs font-extrabold text-violet-600 dark:text-violet-400">
                          {formatBRL(stats.monthInvoiceTotal)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: card.color }}
                        ></div>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Vence dia {String(card.dueDay).padStart(2, '0')}</span>
                        <span>Disp: {formatBRL(stats.available)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
