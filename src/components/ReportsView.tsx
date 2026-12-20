import React, { useEffect, useRef, useState } from 'react';
import { Chart, registerables } from 'chart.js';
import { AppState } from '../types';
import { BrandLogo } from './BrandLogo';
import {
  buildClampedISODate,
  formatBRL,
  formatDateBR,
  getAccountCurrentBalance,
  getCardStats,
  getTargetName,
  MONTH_NAMES_FULL,
  MONTH_NAMES_SHORT,
  toISODate,
} from '../utils/finance';

Chart.register(...registerables);

interface ReportsViewProps {
  appState: AppState;
  selectedMonth: number;
  selectedYear: number;
  isDark: boolean;
  onShowToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

interface DreRow {
  ymKey: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  ecoPct: number;
  runningBalance: number;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  appState,
  selectedMonth,
  selectedYear,
  isDark,
  onShowToast,
}) => {
  const [periodPreset, setPeriodPreset] = useState('last_6_months');
  const [accountFilter, setAccountFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [includeTransfers, setIncludeTransfers] = useState(false);
  const [customStartDate, setCustomStartDate] = useState(() => buildClampedISODate(selectedYear, selectedMonth, 1));
  const [customEndDate, setCustomEndDate] = useState(() => buildClampedISODate(selectedYear, selectedMonth, 31));

  const trendCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trendChartRef = useRef<Chart | null>(null);

  const getBounds = () => {
    if (periodPreset === 'selected_month') {
      const start = buildClampedISODate(selectedYear, selectedMonth, 1);
      const end = buildClampedISODate(selectedYear, selectedMonth, 31);
      return { start, end, label: `${MONTH_NAMES_FULL[selectedMonth]} de ${selectedYear}` };
    }
    if (periodPreset === 'last_3_months') {
      const startDateObj = new Date(selectedYear, selectedMonth - 2, 1);
      const start = toISODate(startDateObj);
      const end = buildClampedISODate(selectedYear, selectedMonth, 31);
      return {
        start,
        end,
        label: `${MONTH_NAMES_FULL[startDateObj.getMonth()]}/${startDateObj.getFullYear()} a ${MONTH_NAMES_FULL[selectedMonth]}/${selectedYear} (3 meses)`,
      };
    }
    if (periodPreset === 'last_6_months') {
      const startDateObj = new Date(selectedYear, selectedMonth - 5, 1);
      const start = toISODate(startDateObj);
      const end = buildClampedISODate(selectedYear, selectedMonth, 31);
      return {
        start,
        end,
        label: `${MONTH_NAMES_FULL[startDateObj.getMonth()]}/${startDateObj.getFullYear()} a ${MONTH_NAMES_FULL[selectedMonth]}/${selectedYear} (6 meses)`,
      };
    }
    if (periodPreset === 'current_year') {
      return {
        start: `${selectedYear}-01-01`,
        end: `${selectedYear}-12-31`,
        label: `Ano Completo de ${selectedYear}`,
      };
    }
    if (periodPreset === 'custom') {
      const sVal = customStartDate || buildClampedISODate(selectedYear, selectedMonth, 1);
      const eVal = customEndDate || buildClampedISODate(selectedYear, selectedMonth, 31);
      const s = sVal <= eVal ? sVal : eVal;
      const e = sVal <= eVal ? eVal : sVal;
      return {
        start: s,
        end: e,
        label: `Período Personalizado: ${formatDateBR(s)} até ${formatDateBR(e)}`,
      };
    }
    return { start: '0000-01-01', end: '9999-12-31', label: 'Todo o Histórico Registrado' };
  };

  const bounds = getBounds();

  const scopedTxs = appState.transactions.filter((tx) => {
    if (!tx.date || tx.isInstallmentParent) return false;
    if (tx.date < bounds.start || tx.date > bounds.end) return false;
    if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
    if (accountFilter !== 'all') {
      const [tType, tId] = accountFilter.split(':');
      if (tx.targetType !== tType || tx.targetId !== tId) return false;
    }
    return true;
  });

  const operationalTxs = scopedTxs.filter((tx) => !tx.isTransfer);
  const incomes = operationalTxs.filter((tx) => tx.type === 'income');
  const expenses = operationalTxs.filter((tx) => tx.type === 'expense');

  const totalIncome = incomes.reduce((s, t) => s + Number(t.amount), 0);
  const totalExpense = expenses.reduce((s, t) => s + Number(t.amount), 0);
  const netResult = totalIncome - totalExpense;
  const savingsPct = totalIncome > 0 ? Math.round((netResult / totalIncome) * 100) : 0;
  const avgExpenseTicket = expenses.length > 0 ? totalExpense / expenses.length : 0;

  const monthMap: Record<string, { ymKey: string; label: string; income: number; expense: number }> = {};

  if (['selected_month', 'last_3_months', 'last_6_months', 'current_year'].includes(periodPreset)) {
    const [sY, sM] = bounds.start.split('-').map(Number);
    const [eY, eM] = bounds.end.split('-').map(Number);
    let curY = sY;
    let curM = sM - 1;
    while (curY < eY || (curY === eY && curM <= eM - 1)) {
      const ymKey = `${curY}-${String(curM + 1).padStart(2, '0')}`;
      monthMap[ymKey] = { ymKey, label: `${MONTH_NAMES_SHORT[curM]}/${curY}`, income: 0, expense: 0 };
      curM++;
      if (curM > 11) {
        curM = 0;
        curY++;
      }
    }
  }

  operationalTxs.forEach((tx) => {
    const [yStr, mStr] = tx.date.split('-');
    const ymKey = `${yStr}-${mStr}`;
    const mIdx = parseInt(mStr, 10) - 1;
    if (!monthMap[ymKey]) {
      monthMap[ymKey] = { ymKey, label: `${MONTH_NAMES_SHORT[mIdx]}/${yStr}`, income: 0, expense: 0 };
    }
    if (tx.type === 'income') monthMap[ymKey].income += Number(tx.amount);
    else if (tx.type === 'expense') monthMap[ymKey].expense += Number(tx.amount);
  });

  const rawDreRows = Object.values(monthMap).sort((a, b) => a.ymKey.localeCompare(b.ymKey));
  const monthsCount = Math.max(1, rawDreRows.length);

  let runningBalance = 0;
  const dreRows: DreRow[] = rawDreRows.map((row) => {
    const net = row.income - row.expense;
    runningBalance += net;
    const ecoPct = row.income > 0 ? Math.round((net / row.income) * 100) : row.expense > 0 ? -100 : 0;
    return { ...row, net, ecoPct, runningBalance };
  });

  const expByCat: Record<string, number> = {};
  expenses.forEach((tx) => {
    expByCat[tx.categoryId] = (expByCat[tx.categoryId] || 0) + Number(tx.amount);
  });
  const sortedExpCats = Object.entries(expByCat).sort((a, b) => b[1] - a[1]);

  const incByCat: Record<string, number> = {};
  incomes.forEach((tx) => {
    incByCat[tx.categoryId] = (incByCat[tx.categoryId] || 0) + Number(tx.amount);
  });
  const sortedIncCats = Object.entries(incByCat).sort((a, b) => b[1] - a[1]);

  const topCatEntry = sortedExpCats[0];
  const topCatObj = topCatEntry
    ? appState.categories.find((c) => c.id === topCatEntry[0]) || { name: 'Sem Categoria' }
    : null;
  const topCatPct = topCatEntry && totalExpense > 0 ? Math.round((topCatEntry[1] / totalExpense) * 100) : 0;

  // Payables health
  const todayStr = toISODate(new Date());
  let paidAmt = 0;
  let paidQty = 0;
  let upcomingAmt = 0;
  let upcomingQty = 0;
  let overdueAmt = 0;
  let overdueQty = 0;

  expenses.forEach((tx) => {
    const val = Number(tx.amount);
    if (tx.status === 'paid') {
      paidAmt += val;
      paidQty++;
    } else if (tx.date < todayStr) {
      overdueAmt += val;
      overdueQty++;
    } else {
      upcomingAmt += val;
      upcomingQty++;
    }
  });

  const paidPct = totalExpense > 0 ? Math.round((paidAmt / totalExpense) * 100) : 0;
  const upcomingPct = totalExpense > 0 ? Math.round((upcomingAmt / totalExpense) * 100) : 0;
  const overduePct = totalExpense > 0 ? Math.round((overdueAmt / totalExpense) * 100) : 0;

  const topExpenses = [...expenses].sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 10);

  useEffect(() => {
    const canvas = trendCanvasRef.current;
    if (!canvas) return;

    const textColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(148, 163, 184, 0.15)';

    if (trendChartRef.current) {
      trendChartRef.current.destroy();
      trendChartRef.current = null;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const labels = dreRows.map((r) => r.label);
    const incomesData = dreRows.map((r) => r.income);
    const expensesData = dreRows.map((r) => r.expense);
    const netData = dreRows.map((r) => r.income - r.expense);

    trendChartRef.current = new Chart(ctx, {
      data: {
        labels,
        datasets: [
          {
            type: 'line',
            label: 'Resultado Líquido',
            data: netData,
            borderColor: '#0284c7',
            backgroundColor: '#0284c7',
            borderWidth: 2.5,
            tension: 0.3,
            pointRadius: 4,
            order: 0,
          },
          {
            type: 'bar',
            label: 'Receitas',
            data: incomesData,
            backgroundColor: '#10b981',
            borderRadius: 6,
            maxBarThickness: 26,
            order: 1,
          },
          {
            type: 'bar',
            label: 'Despesas',
            data: expensesData,
            backgroundColor: '#f43f5e',
            borderRadius: 6,
            maxBarThickness: 26,
            order: 2,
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
              label: (tooltipCtx) => `${tooltipCtx.dataset.label}: ${formatBRL(Number(tooltipCtx.raw))}`,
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

    return () => {
      if (trendChartRef.current) {
        trendChartRef.current.destroy();
        trendChartRef.current = null;
      }
    };
  }, [appState, periodPreset, accountFilter, statusFilter, customStartDate, customEndDate, selectedMonth, selectedYear, isDark]);

  const handleExportReportCSV = () => {
    if (dreRows.length === 0) {
      onShowToast('Não há dados consolidados para exportar neste período.', 'info');
      return;
    }

    const headers = ['Mês/Ano', 'Receitas (R$)', 'Despesas (R$)', 'Resultado Líquido (R$)', 'Economia (%)', 'Saldo Acumulado (R$)'];
    const rows = dreRows.map((r) =>
      [
        r.label,
        r.income.toFixed(2).replace('.', ','),
        r.expense.toFixed(2).replace('.', ','),
        r.net.toFixed(2).replace('.', ','),
        r.income > 0 ? `${r.ecoPct}%` : '0%',
        r.runningBalance.toFixed(2).replace('.', ','),
      ].join(';')
    );

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dre_ftrfinance_${toISODate(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Relatório DRE exportado em CSV!');
  };

  const handlePrintPDF = () => {
    setTimeout(() => {
      window.print();
    }, 150);
  };

  let cumulativeExpensePct = 0;

  return (
    <section id="tab-reports" className="tab-content space-y-6">
      {/* Cabeçalho exclusivo para Impressão / PDF */}
      <div className="print-header hidden items-center justify-between pb-4 border-b-2 border-[#081830]">
        <div className="flex items-center gap-4">
          <BrandLogo variant="full" size="md" forceLight />
          <div className="border-l border-slate-300 pl-4">
            <h1 className="text-base font-extrabold text-[#081830]">FTR FINANCE — Relatório Financeiro Consolidado</h1>
            <p id="printReportSubtitle" className="text-xs text-slate-600 mt-0.5">
              Período analisado: {bounds.label}
            </p>
          </div>
        </div>
        <div className="text-right text-xs text-slate-500">
          <p id="printReportGeneratedAt">
            Emitido em {new Date().toLocaleDateString('pt-BR')} às{' '}
            {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
      </div>

      {/* Barra de Controles e Filtros do Relatório */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <i className="fa-solid fa-chart-column text-brand-500"></i> Central de Relatórios & DRE
            </h2>
            <p id="reportActiveRangeLabel" className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Período analisado: {bounds.label}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportReportCSV}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <i className="fa-solid fa-file-csv"></i> Exportar DRE (CSV)
            </button>
            <button
              type="button"
              onClick={handlePrintPDF}
              className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <i className="fa-solid fa-print"></i> Imprimir / Salvar PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Período de Análise
            </label>
            <select
              id="reportPeriodPreset"
              value={periodPreset}
              onChange={(e) => setPeriodPreset(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="selected_month">Mês Selecionado (Topo)</option>
              <option value="last_3_months">Últimos 3 Meses</option>
              <option value="last_6_months">Últimos 6 Meses</option>
              <option value="current_year">Ano Selecionado Completo</option>
              <option value="all_time">Todo o Histórico</option>
              <option value="custom">Período Personalizado...</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Conta / Cartão
            </label>
            <select
              id="reportAccountFilter"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="all">Todas Contas e Cartões</option>
              {appState.accounts.map((a) => (
                <option key={`account:${a.id}`} value={`account:${a.id}`}>
                  Conta: {a.name}
                </option>
              ))}
              {appState.cards.map((c) => (
                <option key={`card:${c.id}`} value={`card:${c.id}`}>
                  Cartão: {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Considerar Status
            </label>
            <select
              id="reportStatusFilter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="all">Todos (Efetivados + Pendentes)</option>
              <option value="paid">Somente Pagos / Recebidos</option>
              <option value="pending">Somente Pendentes</option>
            </select>
          </div>

          <div className="flex items-end">
            <label className="w-full inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer bg-slate-100 dark:bg-slate-800 px-3 py-2.5 rounded-xl border border-slate-200/70 dark:border-slate-700/70">
              <input
                type="checkbox"
                id="reportIncludeTransfers"
                checked={includeTransfers}
                onChange={(e) => setIncludeTransfers(e.target.checked)}
                className="rounded text-brand-600 focus:ring-brand-500"
              />
              <span>Exibir transferências no Raio-X</span>
            </label>
          </div>
        </div>

        {periodPreset === 'custom' && (
          <div
            id="reportCustomDateRow"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Data Inicial
              </label>
              <input
                type="date"
                id="reportStartDate"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Data Final
              </label>
              <input
                type="date"
                id="reportEndDate"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* KPIs Executivos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 break-inside-avoid">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Receitas no Período</span>
          <p id="repKpiIncome" className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            {formatBRL(totalIncome)}
          </p>
          <p id="repKpiIncomeAvg" className="text-[11px] text-slate-500 mt-1">
            Média: {formatBRL(totalIncome / monthsCount)}/mês
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Despesas no Período</span>
          <p id="repKpiExpense" className="text-xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
            {formatBRL(totalExpense)}
          </p>
          <p id="repKpiExpenseAvg" className="text-[11px] text-slate-500 mt-1">
            Média: {formatBRL(totalExpense / monthsCount)}/mês
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Resultado Líquido</span>
          <p
            id="repKpiNet"
            className={`text-xl font-extrabold mt-1 ${
              netResult >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatBRL(netResult)}
          </p>
          <p id="repKpiSavings" className="text-[11px] text-slate-500 mt-1">
            {totalIncome > 0
              ? savingsPct >= 0
                ? `Economia de ${savingsPct}% das receitas`
                : `Déficit de ${Math.abs(savingsPct)}%`
              : 'Sem receitas no período'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Ticket Médio Despesa</span>
          <p id="repKpiAvgTicket" className="text-xl font-extrabold text-brand-600 dark:text-brand-400 mt-1">
            {formatBRL(avgExpenseTicket)}
          </p>
          <p id="repKpiTxCount" className="text-[11px] text-slate-500 mt-1">
            {expenses.length} despesa(s) • {incomes.length} entrada(s)
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Maior Vilão (Despesa)</span>
          <p id="repKpiTopCategory" className="text-base font-extrabold text-slate-900 dark:text-white mt-1 truncate">
            {topCatObj ? topCatObj.name : 'Nenhuma despesa'}
          </p>
          <p id="repKpiTopCategorySub" className="text-[11px] text-rose-500 font-semibold mt-1">
            {topCatEntry ? `${formatBRL(topCatEntry[1])} (${topCatPct}% do total)` : '0% das despesas'}
          </p>
        </div>
      </div>

      {/* Gráfico + Saúde de Pagamentos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 break-inside-avoid">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Evolução Mensal: Receitas, Despesas & Resultado
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Comparativo financeiro mês a mês no período filtrado
              </p>
            </div>
          </div>
          <div className="relative flex-1 min-h-[260px]">
            <canvas ref={trendCanvasRef} id="reportTrendChart"></canvas>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <i className="fa-solid fa-file-invoice-dollar text-amber-500"></i> Saúde de Pagamentos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Situação das despesas no período</p>
          </div>

          <div id="reportPayablesHealthContainer" className="space-y-3 flex-1 flex flex-col justify-center">
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-800 dark:text-emerald-300">
                  <i className="fa-solid fa-circle-check mr-1"></i> Pagas ({paidQty})
                </span>
                <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                  {formatBRL(paidAmt)} ({paidPct}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-emerald-200/70 dark:bg-emerald-950 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${paidPct}%` }}></div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/20 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-800 dark:text-amber-300">
                  <i className="fa-regular fa-clock mr-1"></i> A Vencer ({upcomingQty})
                </span>
                <span className="font-extrabold text-amber-700 dark:text-amber-300">
                  {formatBRL(upcomingAmt)} ({upcomingPct}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-amber-200/70 dark:bg-amber-950 rounded-full overflow-hidden">
                <div className="h-full bg-amber-500 rounded-full" style={{ width: `${upcomingPct}%` }}></div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/20 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-rose-800 dark:text-rose-300">
                  <i className="fa-solid fa-triangle-exclamation mr-1"></i> Atrasadas ({overdueQty})
                </span>
                <span className="font-extrabold text-rose-700 dark:text-rose-300">
                  {formatBRL(overdueAmt)} ({overduePct}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-rose-200/70 dark:bg-rose-950 rounded-full overflow-hidden">
                <div className="h-full bg-rose-500 rounded-full" style={{ width: `${overduePct}%` }}></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* DRE / Fluxo de Caixa Consolidado */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden break-inside-avoid">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">DRE / Fluxo de Caixa Consolidado</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Demonstrativo mensal de receitas, despesas, saldo líquido e índice de economia
            </p>
          </div>
          <span
            id="reportDreMonthsBadge"
            className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 self-start sm:self-auto"
          >
            {dreRows.length} mês(es)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Mês / Ano</th>
                <th className="py-3 px-4 text-right">Receitas (+)</th>
                <th className="py-3 px-4 text-right">Despesas (-)</th>
                <th className="py-3 px-4 text-right">Resultado (=)</th>
                <th className="py-3 px-4 text-right">Economia (%)</th>
                <th className="py-3 px-4 text-right">Saldo Acumulado</th>
              </tr>
            </thead>
            <tbody id="reportDreTableBody" className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {dreRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                    Nenhuma movimentação encontrada para o período selecionado.
                  </td>
                </tr>
              ) : (
                dreRows.map((row) => (
                  <tr key={row.ymKey} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">{row.label}</td>
                    <td className="py-3 px-4 text-right font-medium text-emerald-600 dark:text-emerald-400">
                      + {formatBRL(row.income)}
                    </td>
                    <td className="py-3 px-4 text-right font-medium text-rose-600 dark:text-rose-400">
                      - {formatBRL(row.expense)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold ${
                        row.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {row.net >= 0 ? '+' : ''}
                      {formatBRL(row.net)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right text-xs font-semibold ${
                        row.ecoPct >= 0 ? 'text-slate-600 dark:text-slate-300' : 'text-rose-500'
                      }`}
                    >
                      {row.income > 0 ? `${row.ecoPct}%` : '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold ${
                        row.runningBalance >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatBRL(row.runningBalance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {dreRows.length > 0 && (
              <tfoot
                id="reportDreTableFoot"
                className="bg-slate-50 dark:bg-slate-800/70 border-t-2 border-slate-200 dark:border-slate-700 font-bold text-sm"
              >
                <tr>
                  <td className="py-3 px-4 text-slate-900 dark:text-white">TOTAL CONSOLIDADO</td>
                  <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400">
                    + {formatBRL(totalIncome)}
                  </td>
                  <td className="py-3 px-4 text-right text-rose-600 dark:text-rose-400">- {formatBRL(totalExpense)}</td>
                  <td
                    className={`py-3 px-4 text-right ${
                      netResult >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {netResult >= 0 ? '+' : ''}
                    {formatBRL(netResult)}
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-slate-700 dark:text-slate-200">
                    {totalIncome > 0 ? `${savingsPct}%` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-900 dark:text-white">{formatBRL(runningBalance)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Ranking & Pareto por Categoria */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 break-inside-avoid">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <i className="fa-solid fa-arrow-trend-down text-rose-500"></i> Ranking de Despesas por Categoria
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Participação percentual e acumulada (Pareto)</p>
            </div>
            <span id="repCatExpenseTotalBadge" className="text-xs font-extrabold text-rose-600 dark:text-rose-400">
              {formatBRL(totalExpense)}
            </span>
          </div>
          <div id="reportExpenseCategoriesList" className="space-y-3">
            {sortedExpCats.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Nenhuma despesa registrada no período.</p>
            ) : (
              sortedExpCats.map(([catId, val]) => {
                const cat = appState.categories.find((c) => c.id === catId) || {
                  name: 'Sem Categoria',
                  icon: 'fa-tag',
                  color: '#64748b',
                };
                const pct = totalExpense > 0 ? (val / totalExpense) * 100 : 0;
                cumulativeExpensePct = Math.min(100, cumulativeExpensePct + pct);
                return (
                  <div key={catId} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                        <span
                          className="w-6 h-6 rounded-lg flex items-center justify-center text-white text-[10px]"
                          style={{ backgroundColor: cat.color }}
                        >
                          <i className={`fa-solid ${cat.icon}`}></i>
                        </span>
                        {cat.name}
                      </span>
                      <div className="text-right">
                        <span className="font-bold text-slate-900 dark:text-white">{formatBRL(val)}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">
                          ({pct.toFixed(1)}% • acum. {Math.round(cumulativeExpensePct)}%)
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.min(100, pct)}%`, backgroundColor: cat.color }}
                      ></div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <i className="fa-solid fa-arrow-trend-up text-emerald-500"></i> Ranking de Receitas por Categoria
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Fontes de entrada no período</p>
            </div>
            <span id="repCatIncomeTotalBadge" className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
              {formatBRL(totalIncome)}
            </span>
          </div>
          <div id="reportIncomeCategoriesList" className="space-y-3">
            {sortedIncCats.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Nenhuma receita registrada no período.</p>
            ) : (
              sortedIncCats.map(([catId, val]) => {
                const cat = appState.categories.find((c) => c.id === catId) || {
                  name: 'Sem Categoria',
                  icon: 'fa-tag',
                  color: '#10b981',
                };
                const pct = totalIncome > 0 ? (val / totalIncome) * 100 : 0;
                return (
                  <div key={catId} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                        <span
                          className="w-6 h-6 rounded-lg flex items-center justify-center text-white text-[10px]"
                          style={{ backgroundColor: cat.color }}
                        >
                          <i className={`fa-solid ${cat.icon}`}></i>
                        </span>
                        {cat.name}
                      </span>
                      <div className="text-right">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatBRL(val)}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">({pct.toFixed(1)}%)</span>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.min(100, pct)}%`, backgroundColor: cat.color }}
                      ></div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Raio-X por Conta Bancária e Cartão de Crédito */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 break-inside-avoid">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <i className="fa-solid fa-building-columns text-brand-500"></i> Raio-X por Conta Bancária
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Entradas, saídas no período e saldo atual</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Conta</th>
                  <th className="py-3 px-4 text-right">Entradas</th>
                  <th className="py-3 px-4 text-right">Saídas</th>
                  <th className="py-3 px-4 text-right">Saldo Atual</th>
                </tr>
              </thead>
              <tbody id="reportAccountsXrayBody" className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {appState.accounts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-400">
                      Nenhuma conta cadastrada.
                    </td>
                  </tr>
                ) : (
                  appState.accounts.map((acc) => {
                    const accTxs = scopedTxs.filter(
                      (tx) => tx.targetType === 'account' && tx.targetId === acc.id && (includeTransfers || !tx.isTransfer)
                    );
                    const accIn = accTxs
                      .filter((tx) => tx.type === 'income')
                      .reduce((s, t) => s + Number(t.amount), 0);
                    const accOut = accTxs
                      .filter((tx) => tx.type === 'expense')
                      .reduce((s, t) => s + Number(t.amount), 0);
                    const curBal = getAccountCurrentBalance(acc.id, appState.accounts, appState.transactions);

                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-full mr-1.5"
                            style={{ backgroundColor: acc.color }}
                          ></span>
                          {acc.name}
                        </td>
                        <td className="py-3 px-4 text-right font-medium text-emerald-600 dark:text-emerald-400">
                          + {formatBRL(accIn)}
                        </td>
                        <td className="py-3 px-4 text-right font-medium text-rose-600 dark:text-rose-400">
                          - {formatBRL(accOut)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-bold ${
                            curBal >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'
                          }`}
                        >
                          {formatBRL(curBal)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <i className="fa-solid fa-credit-card text-violet-500"></i> Raio-X por Cartão de Crédito
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total gasto no período, comprometimento e limite livre
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Cartão</th>
                  <th className="py-3 px-4 text-right">Gasto Período</th>
                  <th className="py-3 px-4 text-right">Limite Total</th>
                  <th className="py-3 px-4 text-right">Limite Livre</th>
                </tr>
              </thead>
              <tbody id="reportCardsXrayBody" className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {appState.cards.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-400">
                      Nenhum cartão cadastrado.
                    </td>
                  </tr>
                ) : (
                  appState.cards.map((card) => {
                    const periodSpent = expenses
                      .filter((tx) => tx.targetType === 'card' && tx.targetId === card.id)
                      .reduce((s, t) => s + Number(t.amount), 0);
                    const stats = getCardStats(card, appState.transactions, selectedMonth, selectedYear);

                    return (
                      <tr key={card.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                          <i className="fa-solid fa-credit-card mr-1.5" style={{ color: card.color }}></i>
                          {card.name}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-violet-600 dark:text-violet-400">
                          {formatBRL(periodSpent)}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-600 dark:text-slate-300">
                          {formatBRL(card.limit)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {formatBRL(stats.available)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Top 10 Maiores Despesas Individuais */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden break-inside-avoid">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Top 10 Maiores Despesas Individuais</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lançamentos de maior impacto financeiro no período filtrado
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">Data</th>
                <th className="py-3 px-4">Descrição</th>
                <th className="py-3 px-4">Categoria</th>
                <th className="py-3 px-4">Conta / Cartão</th>
                <th className="py-3 px-4 text-right">Valor</th>
              </tr>
            </thead>
            <tbody id="reportTopExpensesBody" className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {topExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Nenhuma despesa encontrada no período.
                  </td>
                </tr>
              ) : (
                topExpenses.map((tx, idx) => {
                  const cat = appState.categories.find((c) => c.id === tx.categoryId) || {
                    name: 'Sem Categoria',
                    icon: 'fa-tag',
                    color: '#64748b',
                  };
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-400">{idx + 1}º</td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {formatDateBR(tx.date)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{tx.description}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium"
                          style={{ backgroundColor: `${cat.color}18`, color: cat.color }}
                        >
                          <i className={`fa-solid ${cat.icon} text-[9px]`}></i> {cat.name}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {getTargetName(tx, appState.accounts, appState.cards)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right font-bold text-rose-600 dark:text-rose-400">
                        - {formatBRL(tx.amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
