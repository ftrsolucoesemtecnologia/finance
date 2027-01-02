import React, { useEffect, useMemo, useState } from 'react';
import { AppState, PayableAttachmentMeta, Transaction } from '../types';
import { getCardInvoiceAttachmentKey } from '../utils/attachments';
import {
  CardInvoiceSummary,
  formatBRL,
  formatCycleRangeBR,
  formatDateBR,
  getCardInvoiceSummaries,
  getTargetName,
  isCardInvoiceSettlementTx,
  MONTH_NAMES_FULL,
  toISODate,
} from '../utils/finance';
import { AttachmentsModalTarget } from './AttachmentsModal';

interface PayablesViewProps {
  appState: AppState;
  attachments: PayableAttachmentMeta[];
  selectedMonth: number;
  selectedYear: number;
  onChangeMonth: (month: number) => void;
  onChangeYear: (year: number) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onAddPayable: () => void;
  onDeleteAllOpen: () => void;
  onOpenPayBill: (txId: string) => void;
  onOpenPayCardInvoice: (invoice: CardInvoiceSummary) => void;
  onOpenCardInvoiceModal: (cardId: string, year: number, month: number) => void;
  onOpenAttachments: (target: AttachmentsModalTarget) => void;
  onReversePayment: (txId: string) => void;
  onReverseCardInvoice: (invoice: CardInvoiceSummary) => void;
  onEditTransaction: (txId: string) => void;
  onDeleteTransaction: (txId: string) => void;
}

type PayableRow =
  | {
      kind: 'tx';
      key: string;
      date: string;
      status: 'paid' | 'pending';
      amount: number;
      isPriorMonthOverdue: boolean;
      tx: Transaction;
    }
  | {
      kind: 'card-invoice';
      key: string;
      date: string;
      status: 'paid' | 'pending';
      amount: number;
      isPriorMonthOverdue: boolean;
      invoice: CardInvoiceSummary;
    };

function monthKey(year: number, month: number): number {
  return year * 12 + month;
}

function getTxYearMonth(isoDate: string): { year: number; month: number; day: number } | null {
  if (!isoDate || !isoDate.includes('-')) return null;
  const [yStr, mStr, dStr] = isoDate.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10) - 1;
  const day = parseInt(dStr, 10);
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return null;
  return { year, month, day };
}

export const PayablesView: React.FC<PayablesViewProps> = ({
  appState,
  attachments,
  selectedMonth,
  selectedYear,
  onChangeMonth,
  onChangeYear,
  onPrevMonth,
  onNextMonth,
  onAddPayable,
  onDeleteAllOpen,
  onOpenPayBill,
  onOpenPayCardInvoice,
  onOpenCardInvoiceModal,
  onOpenAttachments,
  onReversePayment,
  onReverseCardInvoice,
  onEditTransaction,
  onDeleteTransaction,
}) => {
  const attachmentsByRef = useMemo(() => {
    const map = new Map<string, PayableAttachmentMeta[]>();
    attachments.forEach((att) => {
      const list = map.get(att.transactionId) || [];
      list.push(att);
      map.set(att.transactionId, list);
    });
    return map;
  }, [attachments]);

  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [allPeriods, setAllPeriods] = useState(false);
  const [includeOverdue, setIncludeOverdue] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [accountOrCardFilter, setAccountOrCardFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [urgencyFilter, setUrgencyFilter] = useState('all');

  const nowDate = new Date();
  const realMonth = nowDate.getMonth();
  const realYear = nowDate.getFullYear();
  const todayStr = toISODate(nowDate);
  const currentPeriodKey = monthKey(selectedYear, selectedMonth);
  const realPeriodKey = monthKey(realYear, realMonth);
  const daysInSelectedMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();

  useEffect(() => {
    if (selectedDay !== null && selectedDay > daysInSelectedMonth) {
      setSelectedDay(daysInSelectedMonth);
    }
  }, [daysInSelectedMonth, selectedDay]);

  const isViewingDifferentPeriod =
    selectedMonth !== realMonth || selectedYear !== realYear || selectedDay !== null || allPeriods;

  const yearOptions = useMemo(() => {
    const minY = Math.min(realYear, selectedYear) - 2;
    const maxY = Math.max(realYear, selectedYear) + 3;
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [realYear, selectedYear]);

  const exactDateFilter =
    !allPeriods && selectedDay !== null
      ? `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(selectedDay).padStart(2, '0')}`
      : null;

  const isIncludeOverdueDisabled = selectedDay !== null || allPeriods || statusFilter === 'paid';
  const effectiveIncludeOverdue = includeOverdue && !isIncludeOverdueDisabled;

  const matchesCategoryAndAccountForTx = (tx: Transaction) => {
    if (categoryFilter === '__card_invoice__') return false;
    if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
    if (accountOrCardFilter !== 'all') {
      const [tType, tId] = accountOrCardFilter.split(':');
      if (tx.targetType !== tType || tx.targetId !== tId) return false;
    }
    return true;
  };

  const matchesCategoryAndAccountForInvoice = (inv: CardInvoiceSummary) => {
    if (categoryFilter !== 'all' && categoryFilter !== '__card_invoice__') return false;
    if (accountOrCardFilter !== 'all') {
      const [tType, tId] = accountOrCardFilter.split(':');
      if (tType === 'card' && inv.card.id !== tId) return false;
      if (tType === 'account') {
        const paidByAccount = inv.settlementTxs.some((s) => s.targetId === tId);
        if (!paidByAccount) return false;
      }
    }
    return true;
  };

  const pendingCountTotal = appState.transactions.filter(
    (tx) =>
      tx.type === 'expense' &&
      !tx.isTransfer &&
      tx.targetType !== 'card' &&
      !isCardInvoiceSettlementTx(tx) &&
      tx.status === 'pending'
  ).length;

  // Base lists
  const allAccountExpenses = useMemo(
    () =>
      appState.transactions.filter(
        (tx) =>
          tx.type === 'expense' &&
          tx.targetType !== 'card' &&
          !tx.isInstallmentParent &&
          !tx.isTransfer &&
          !isCardInvoiceSettlementTx(tx)
      ),
    [appState.transactions]
  );

  const allCardInvoices = useMemo(
    () => getCardInvoiceSummaries(appState.cards, appState.transactions, todayStr),
    [appState.cards, appState.transactions, todayStr]
  );

  // Prior-month overdue count (pending bills & open card invoices strictly before selected month/year)
  const priorMonthOverdueCount = useMemo(() => {
    const overdueTxs = allAccountExpenses.filter((tx) => {
      if (tx.status !== 'pending') return false;
      const ym = getTxYearMonth(tx.date);
      if (!ym) return false;
      if (monthKey(ym.year, ym.month) >= currentPeriodKey) return false;
      return matchesCategoryAndAccountForTx(tx);
    }).length;

    const overdueInvs = allCardInvoices.filter((inv) => {
      if (inv.isPaid) return false;
      if (monthKey(inv.year, inv.month) >= currentPeriodKey) return false;
      return matchesCategoryAndAccountForInvoice(inv);
    }).length;

    return overdueTxs + overdueInvs;
  }, [allAccountExpenses, allCardInvoices, currentPeriodKey, categoryFilter, accountOrCardFilter]);

  // 1. Contas avulsas / boletos / contas bancárias (não-cartão) no escopo
  const scopedAccountExpenses = allAccountExpenses
    .filter((tx) => matchesCategoryAndAccountForTx(tx))
    .map((tx) => {
      const ym = getTxYearMonth(tx.date);
      const txKey = ym ? monthKey(ym.year, ym.month) : -1;
      const isInSelectedMonth = txKey === currentPeriodKey;
      const isPriorOverdue = tx.status === 'pending' && txKey !== -1 && txKey < currentPeriodKey;

      let include = false;
      if (allPeriods) {
        include = true;
      } else if (exactDateFilter) {
        include = tx.date === exactDateFilter;
      } else {
        include = isInSelectedMonth || (effectiveIncludeOverdue && isPriorOverdue);
      }
      return { tx, include, isPriorOverdue };
    })
    .filter((item) => item.include);

  // 2. Faturas consolidadas de Cartão de Crédito no escopo
  const scopedCardInvoices = allCardInvoices
    .filter((inv) => matchesCategoryAndAccountForInvoice(inv))
    .map((invoice) => {
      const invKey = monthKey(invoice.year, invoice.month);
      const isInSelectedMonth = invKey === currentPeriodKey;
      const isPriorOverdue = !invoice.isPaid && invKey < currentPeriodKey;

      let include = false;
      if (allPeriods) {
        include = true;
      } else if (exactDateFilter) {
        include = invoice.dueDate === exactDateFilter;
      } else {
        include = isInSelectedMonth || (effectiveIncludeOverdue && isPriorOverdue);
      }
      return { invoice, include, isPriorOverdue };
    })
    .filter((item) => item.include);

  const allRowsInScope: PayableRow[] = [
    ...scopedAccountExpenses.map(({ tx, isPriorOverdue }) => ({
      kind: 'tx' as const,
      key: `tx_${tx.id}`,
      date: tx.date,
      status: tx.status,
      amount: Number(tx.amount),
      isPriorMonthOverdue: isPriorOverdue && !allPeriods && !exactDateFilter,
      tx,
    })),
    ...scopedCardInvoices.map(({ invoice, isPriorOverdue }) => ({
      kind: 'card-invoice' as const,
      key: `inv_${invoice.key}`,
      date: invoice.dueDate,
      status: invoice.isPaid ? ('paid' as const) : ('pending' as const),
      amount: invoice.isPaid ? invoice.grossTotal : invoice.remainingAmount,
      isPriorMonthOverdue: isPriorOverdue && !allPeriods && !exactDateFilter,
      invoice,
    })),
  ];

  let openTotal = 0;
  let openCount = 0;
  let overdueTotal = 0;
  let overdueCount = 0;
  let priorMonthOverdueIncludedCount = 0;
  let upcomingTotal = 0;
  let upcomingCount = 0;
  let paidTotal = 0;
  let paidCount = 0;

  allRowsInScope.forEach((row) => {
    if (row.status === 'pending') {
      openTotal += row.amount;
      openCount++;
      if (row.date <= todayStr) {
        overdueTotal += row.amount;
        overdueCount++;
        if (row.isPriorMonthOverdue) {
          priorMonthOverdueIncludedCount++;
        }
      } else {
        upcomingTotal += row.amount;
        upcomingCount++;
      }
    } else {
      paidTotal += row.amount;
      paidCount++;
    }
  });

  const filtered = allRowsInScope
    .filter((row) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (row.kind === 'tx') {
          if (!row.tx.description.toLowerCase().includes(q)) return false;
        } else {
          const title = `fatura cartão de crédito ${row.invoice.card.name} ${row.invoice.monthLabel}`.toLowerCase();
          if (!title.includes(q)) return false;
        }
      }
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (row.status === 'pending' && statusFilter !== 'paid') {
        if (urgencyFilter === 'overdue' && row.date > todayStr) return false;
        if (urgencyFilter === 'upcoming' && row.date <= todayStr) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (statusFilter === 'paid') return b.date.localeCompare(a.date);
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      return a.status === 'pending' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    });

  const filteredSum = filtered.reduce((s, r) => s + r.amount, 0);

  // Smart empty state diagnostics: check open counts in real current month vs other months
  const openInRealMonthCount = useMemo(() => {
    const txCount = allAccountExpenses.filter((tx) => {
      if (tx.status !== 'pending') return false;
      const ym = getTxYearMonth(tx.date);
      return ym ? monthKey(ym.year, ym.month) === realPeriodKey : false;
    }).length;
    const invCount = allCardInvoices.filter(
      (inv) => !inv.isPaid && monthKey(inv.year, inv.month) === realPeriodKey
    ).length;
    return txCount + invCount;
  }, [allAccountExpenses, allCardInvoices, realPeriodKey]);

  const openInOtherMonthsCount = useMemo(() => {
    const txCount = allAccountExpenses.filter((tx) => {
      if (tx.status !== 'pending') return false;
      const ym = getTxYearMonth(tx.date);
      return ym ? monthKey(ym.year, ym.month) !== realPeriodKey : false;
    }).length;
    const invCount = allCardInvoices.filter(
      (inv) => !inv.isPaid && monthKey(inv.year, inv.month) !== realPeriodKey
    ).length;
    return txCount + invCount;
  }, [allAccountExpenses, allCardInvoices, realPeriodKey]);

  const handleGoToCurrentMonth = () => {
    onChangeYear(realYear);
    onChangeMonth(realMonth);
    setSelectedDay(null);
    setAllPeriods(false);
  };

  const handleQuickPrev = () => {
    if (selectedDay !== null) {
      const prev = new Date(selectedYear, selectedMonth, selectedDay - 1);
      onChangeYear(prev.getFullYear());
      onChangeMonth(prev.getMonth());
      setSelectedDay(prev.getDate());
      setAllPeriods(false);
    } else {
      setAllPeriods(false);
      onPrevMonth();
    }
  };

  const handleQuickNext = () => {
    if (selectedDay !== null) {
      const next = new Date(selectedYear, selectedMonth, selectedDay + 1);
      onChangeYear(next.getFullYear());
      onChangeMonth(next.getMonth());
      setSelectedDay(next.getDate());
      setAllPeriods(false);
    } else {
      setAllPeriods(false);
      onNextMonth();
    }
  };

  const handleResetFilters = () => {
    setSelectedDay(null);
    setAllPeriods(false);
    setIncludeOverdue(true);
    setSearch('');
    setCategoryFilter('all');
    setAccountOrCardFilter('all');
    setStatusFilter('pending');
    setUrgencyFilter('all');
  };

  const currentMonthShortLabel = `${MONTH_NAMES_FULL[realMonth]}/${realYear}`;

  return (
    <section id="tab-payables" className="tab-content space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Contas a Pagar</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gerencie vencimentos em aberto e faturas consolidadas de cartão de crédito, realize baixas ou estorne
            pagamentos
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {pendingCountTotal > 0 && (
            <button
              id="deleteAllOpenPayablesBtn"
              type="button"
              onClick={onDeleteAllOpen}
              className="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-rose-600 text-slate-700 hover:text-white dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-rose-600 dark:hover:text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors shadow-xs cursor-pointer"
            >
              <i className="fa-solid fa-trash-can"></i> Excluir Todas em Aberto
            </button>
          )}
          <button
            type="button"
            onClick={onAddPayable}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <i className="fa-solid fa-plus"></i> Nova Conta a Pagar
          </button>
        </div>
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Total em Aberto</span>
          <p id="kpiPayablesTotal" className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
            {formatBRL(openTotal)}
          </p>
          <p id="kpiPayablesCount" className="text-[11px] text-slate-500 mt-1">
            {openCount} conta(s) em aberto
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-rose-500">Vencidas / Vence Hoje</span>
          <p id="kpiPayablesOverdue" className="text-xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
            {formatBRL(overdueTotal)}
          </p>
          <p id="kpiPayablesOverdueCount" className="text-[11px] text-slate-500 mt-1">
            {overdueCount} conta(s) vencida(s) ou hoje
          </p>
          {priorMonthOverdueIncludedCount > 0 && (
            <p className="text-[10px] font-semibold text-rose-600/90 dark:text-rose-400/90 mt-1 flex items-center gap-1">
              <i className="fa-solid fa-clock-rotate-left text-[9px]"></i>
              Inclui {priorMonthOverdueIncludedCount} de mês(es) anterior(es)
            </p>
          )}
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-500">A Vencer (Futuras)</span>
          <p id="kpiPayablesUpcoming" className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
            {formatBRL(upcomingTotal)}
          </p>
          <p id="kpiPayablesUpcomingCount" className="text-[11px] text-slate-500 mt-1">
            {upcomingCount} conta(s) a vencer
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Total Pago
          </span>
          <p id="kpiPayablesPaid" className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            {formatBRL(paidTotal)}
          </p>
          <p id="kpiPayablesPaidCount" className="text-[11px] text-slate-500 mt-1">
            {paidCount} conta(s) baixada(s)
          </p>
        </div>
      </div>

      {/* Filters & Quick Period Navigation */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2 mr-1">
              <i className="fa-solid fa-filter text-brand-500"></i> Filtros de Contas a Pagar
            </h3>

            {/* Quick selector < Dia | Mês | Ano > */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
              <button
                type="button"
                onClick={handleQuickPrev}
                title={selectedDay !== null ? 'Dia anterior' : 'Mês anterior'}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-brand-600 transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-chevron-left text-[11px]"></i>
              </button>

              <select
                aria-label="Filtrar por dia"
                value={selectedDay === null ? 'all' : String(selectedDay)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDay(val === 'all' ? null : parseInt(val, 10));
                  setAllPeriods(false);
                }}
                className="px-2 py-1 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="all">Dia: Todos</option>
                {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={String(d)}>
                    {String(d).padStart(2, '0')}
                  </option>
                ))}
              </select>

              <span className="text-slate-300 dark:text-slate-600 text-xs select-none">|</span>

              <select
                aria-label="Selecionar mês"
                value={selectedMonth}
                onChange={(e) => {
                  onChangeMonth(parseInt(e.target.value, 10));
                  setAllPeriods(false);
                }}
                className="px-2 py-1 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {MONTH_NAMES_FULL.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>

              <span className="text-slate-300 dark:text-slate-600 text-xs select-none">|</span>

              <select
                aria-label="Selecionar ano"
                value={selectedYear}
                onChange={(e) => {
                  onChangeYear(parseInt(e.target.value, 10));
                  setAllPeriods(false);
                }}
                className="px-2 py-1 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleQuickNext}
                title={selectedDay !== null ? 'Próximo dia' : 'Próximo mês'}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-brand-600 transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-chevron-right text-[11px]"></i>
              </button>
            </div>

            {isViewingDifferentPeriod && (
              <button
                type="button"
                onClick={handleGoToCurrentMonth}
                className="px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-500/15 dark:hover:bg-brand-500/25 border border-brand-200 dark:border-brand-500/30 text-brand-700 dark:text-brand-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-calendar-day text-[11px]"></i>
                Mês atual ({currentMonthShortLabel})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`inline-flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors ${
                isIncludeOverdueDisabled
                  ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-700/50 text-slate-400 cursor-not-allowed opacity-60'
                  : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                id="payablesIncludeOverdue"
                checked={effectiveIncludeOverdue}
                disabled={isIncludeOverdueDisabled}
                onChange={(e) => setIncludeOverdue(e.target.checked)}
                className="rounded text-rose-600 focus:ring-rose-500"
              />
              <span>
                Incluir atrasadas
                {priorMonthOverdueCount > 0 ? ` (${priorMonthOverdueCount})` : ''}
              </span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
              <input
                type="checkbox"
                id="payablesAllPeriods"
                checked={allPeriods}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAllPeriods(checked);
                  if (checked) setSelectedDay(null);
                }}
                className="rounded text-brand-600 focus:ring-brand-500"
              />
              <span>Mostrar todos os meses</span>
            </label>

            <button
              id="resetPayablesFiltersBtn"
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-semibold text-slate-500 hover:text-brand-600 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
              id="payablesSearch"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar conta ou fatura de cartão..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <select
            id="payablesCategoryFilter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="all">Todas Categorias de Despesa</option>
            <option value="__card_invoice__">Fatura de Cartão</option>
            {appState.categories
              .filter((c) => c.type === 'expense')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>

          <select
            id="payablesAccountFilter"
            value={accountOrCardFilter}
            onChange={(e) => setAccountOrCardFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="all">Todas Contas/Cartões</option>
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              id="payablesStatusFilter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="pending">Em Aberto (Pendentes)</option>
              <option value="paid">Contas Pagas</option>
              <option value="all">Todas (Abertas + Pagas)</option>
            </select>

            <select
              id="payablesUrgencyFilter"
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value)}
              disabled={statusFilter === 'paid'}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                statusFilter === 'paid' ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              <option value="all">Qualquer Vencimento</option>
              <option value="overdue">Somente Vencidas / Hoje</option>
              <option value="upcoming">Somente a Vencer</option>
            </select>
          </div>

          <div id="payablesFilteredSummaryBadge" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            {filtered.length} conta(s) •{' '}
            <span className="text-rose-600 dark:text-rose-400">{formatBRL(filteredSum)}</span>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Vencimento / Data</th>
                <th className="py-3.5 px-4">Situação</th>
                <th className="py-3.5 px-4">Descrição</th>
                <th className="py-3.5 px-4">Categoria</th>
                <th className="py-3.5 px-4">Conta / Cartão</th>
                <th className="py-3.5 px-4 text-right">Valor</th>
                <th className="py-3.5 px-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody id="payablesTableBody" className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filtered.map((row) => {
                const isPaid = row.status === 'paid';
                const isOverdue = !isPaid && row.date < todayStr;
                const isDueToday = !isPaid && row.date === todayStr;

                if (row.kind === 'card-invoice') {
                  const inv = row.invoice;
                  const invAttKey = getCardInvoiceAttachmentKey(inv.card.id, inv.year, inv.month);
                  const invAtts = attachmentsByRef.get(invAttKey) || [];
                  const lastSettlement = inv.settlementTxs[inv.settlementTxs.length - 1];
                  const paidAccName = lastSettlement
                    ? appState.accounts.find((a) => a.id === lastSettlement.targetId)?.name
                    : undefined;

                  return (
                    <tr key={row.key} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors">
                      <td
                        className={`py-3.5 px-4 whitespace-nowrap text-xs font-bold ${
                          isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {formatDateBR(inv.dueDate)}
                        {row.isPriorMonthOverdue && (
                          <span className="block text-[9px] font-semibold text-rose-500 mt-0.5">
                            Mês anterior
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <i className="fa-solid fa-circle-check"></i> Paga
                          </span>
                        ) : isOverdue ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                            <i className="fa-solid fa-circle-exclamation"></i> Atrasada
                          </span>
                        ) : isDueToday ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
                            <i className="fa-solid fa-bell"></i> Vence Hoje
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                            <i className="fa-regular fa-clock"></i> A Vencer
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenCardInvoiceModal(inv.card.id, inv.year, inv.month)}
                          className="text-left group cursor-pointer"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
                            Fatura Cartão de Crédito {inv.card.name}
                          </div>
                          <div className="text-[10px] text-violet-600 dark:text-violet-400 font-medium mt-0.5 group-hover:underline">
                            <i className="fa-solid fa-file-invoice-dollar mr-1"></i>
                            Fatura {inv.monthLabel} ({formatCycleRangeBR(inv.cycleStartDate, inv.cycleEndDate)}) •{' '}
                            {inv.itemsCount} lançamento(s) •{' '}
                            {inv.isClosed
                              ? 'Fechada'
                              : `Fecha dia ${String(inv.card.closingDay).padStart(2, '0')}`}
                          </div>
                        </button>
                        {invAtts.length > 0 && (
                          <div className="mt-1">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenAttachments({
                                  refId: invAttKey,
                                  title: `Fatura Cartão de Crédito ${inv.card.name} (${inv.monthLabel})`,
                                  subtitle: `Cartão ${inv.card.name}`,
                                  amount: row.amount,
                                  date: inv.dueDate,
                                })
                              }
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-brand-50 hover:bg-brand-100 dark:bg-brand-500/15 text-brand-600 dark:text-brand-300 text-[10px] font-semibold transition-colors cursor-pointer"
                            >
                              <i className="fa-solid fa-paperclip text-[9px]"></i>
                              {invAtts.length} anexo(s)
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium"
                          style={{ backgroundColor: `${inv.card.color}18`, color: inv.card.color }}
                        >
                          <i className="fa-solid fa-credit-card text-[10px]"></i> Fatura de Cartão
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                        <div>💳 {inv.card.name}</div>
                        {paidAccName && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                            Pago via {paidAccName}
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-3.5 px-4 whitespace-nowrap text-right font-bold ${
                          isPaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatBRL(row.amount)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenCardInvoiceModal(inv.card.id, inv.year, inv.month)}
                            title="Ver fatura completa do cartão"
                            className="p-2 rounded-lg text-slate-500 hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-500/15 transition-colors cursor-pointer"
                          >
                            <i className="fa-solid fa-eye text-xs"></i>
                          </button>
                          {isPaid ? (
                            <button
                              type="button"
                              onClick={() => onReverseCardInvoice(inv)}
                              title="Estornar pagamento da fatura"
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold transition-colors inline-flex items-center gap-1 shadow-xs cursor-pointer"
                            >
                              <i className="fa-solid fa-rotate-left"></i> Estornar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenPayCardInvoice(inv)}
                              title="Dar baixa na fatura escolhendo a conta pagadora"
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors inline-flex items-center gap-1 shadow-xs cursor-pointer"
                            >
                              <i className="fa-solid fa-check"></i> Pagar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenAttachments({
                                refId: invAttKey,
                                title: `Fatura Cartão de Crédito ${inv.card.name} (${inv.monthLabel})`,
                                subtitle: `Cartão ${inv.card.name}`,
                                amount: row.amount,
                                date: inv.dueDate,
                              })
                            }
                            title={
                              invAtts.length > 0
                                ? `Ver ou adicionar anexos (${invAtts.length})`
                                : 'Anexar PDF da fatura ou comprovante'
                            }
                            className={`relative p-2 rounded-lg transition-colors cursor-pointer ${
                              invAtts.length > 0
                                ? 'text-brand-600 bg-brand-50 hover:bg-brand-100 dark:text-brand-300 dark:bg-brand-500/15 dark:hover:bg-brand-500/25'
                                : 'text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-500/10'
                            }`}
                          >
                            <i className="fa-solid fa-paperclip text-xs"></i>
                            {invAtts.length > 0 && (
                              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-brand-600 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                                {invAtts.length}
                              </span>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                const tx = row.tx;
                const txAtts = attachmentsByRef.get(tx.id) || [];
                const targetName = getTargetName(tx, appState.accounts, appState.cards);
                const cat = appState.categories.find((c) => c.id === tx.categoryId) || {
                  name: 'Sem Categoria',
                  icon: 'fa-tag',
                  color: '#64748b',
                };

                return (
                  <tr key={row.key} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors">
                    <td
                      className={`py-3.5 px-4 whitespace-nowrap text-xs font-bold ${
                        isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {formatDateBR(tx.date)}
                      {row.isPriorMonthOverdue && (
                        <span className="block text-[9px] font-semibold text-rose-500 mt-0.5">
                          Mês anterior
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {isPaid ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <i className="fa-solid fa-circle-check"></i> Paga
                        </span>
                      ) : isOverdue ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                          <i className="fa-solid fa-circle-exclamation"></i> Atrasada
                        </span>
                      ) : isDueToday ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
                          <i className="fa-solid fa-bell"></i> Vence Hoje
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          <i className="fa-regular fa-clock"></i> A Vencer
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{tx.description}</div>
                      {(tx.recurrenceTag || txAtts.length > 0) && (
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          {tx.recurrenceTag && (
                            <span className="text-[10px] text-brand-600 dark:text-brand-400 font-medium">
                              <i className="fa-solid fa-repeat mr-1"></i>
                              {tx.recurrenceTag}
                            </span>
                          )}
                          {txAtts.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenAttachments({
                                  refId: tx.id,
                                  title: tx.description,
                                  subtitle: targetName,
                                  amount: tx.amount,
                                  date: tx.date,
                                })
                              }
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-brand-50 hover:bg-brand-100 dark:bg-brand-500/15 text-brand-600 dark:text-brand-300 text-[10px] font-semibold transition-colors cursor-pointer"
                            >
                              <i className="fa-solid fa-paperclip text-[9px]"></i>
                              {txAtts.length} anexo(s)
                            </button>
                          )}
                        </div>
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
                      {targetName}
                    </td>
                    <td
                      className={`py-3.5 px-4 whitespace-nowrap text-right font-bold ${
                        isPaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatBRL(tx.amount)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-center">
                      <div className="inline-flex items-center gap-1.5">
                        {isPaid ? (
                          <button
                            type="button"
                            onClick={() => onReversePayment(tx.id)}
                            title="Estornar pagamento (voltar para Pendente)"
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold transition-colors inline-flex items-center gap-1 shadow-xs cursor-pointer"
                          >
                            <i className="fa-solid fa-rotate-left"></i> Estornar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenPayBill(tx.id)}
                            title="Dar baixa e escolher conta pagadora"
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors inline-flex items-center gap-1 shadow-xs cursor-pointer"
                          >
                            <i className="fa-solid fa-check"></i> Pagar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onOpenAttachments({
                              refId: tx.id,
                              title: tx.description,
                              subtitle: targetName,
                              amount: tx.amount,
                              date: tx.date,
                            })
                          }
                          title={
                            txAtts.length > 0
                              ? `Ver ou adicionar anexos (${txAtts.length})`
                              : 'Anexar PDF da conta ou comprovante'
                          }
                          className={`relative p-2 rounded-lg transition-colors cursor-pointer ${
                            txAtts.length > 0
                              ? 'text-brand-600 bg-brand-50 hover:bg-brand-100 dark:text-brand-300 dark:bg-brand-500/15 dark:hover:bg-brand-500/25'
                              : 'text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-500/10'
                          }`}
                        >
                          <i className="fa-solid fa-paperclip text-xs"></i>
                          {txAtts.length > 0 && (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-brand-600 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                              {txAtts.length}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx.id)}
                          title="Editar"
                          className="p-2 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-500/10 transition-colors cursor-pointer"
                        >
                          <i className="fa-solid fa-pen text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx.id)}
                          title="Excluir"
                          className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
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

        {/* Smart empty state */}
        {filtered.length === 0 && (
          <div id="emptyPayablesState" className="py-12 text-center px-4 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto text-xl">
              <i className="fa-solid fa-check-double"></i>
            </div>
            <div>
              <h3 className="font-semibold text-slate-800 dark:text-slate-200">
                Nenhuma conta encontrada neste filtro
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                {openInRealMonthCount > 0 && openInOtherMonthsCount > 0
                  ? `Existem ${openInRealMonthCount} conta(s) em aberto em ${currentMonthShortLabel} e ${openInOtherMonthsCount} em outros meses.`
                  : openInRealMonthCount > 0
                  ? `Existem ${openInRealMonthCount} conta(s) em aberto em ${currentMonthShortLabel}.`
                  : openInOtherMonthsCount > 0
                  ? `Existem ${openInOtherMonthsCount} conta(s) em aberto em outros meses.`
                  : 'Altere os filtros acima ou cadastre uma nova conta a pagar.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {isViewingDifferentPeriod && (
                <button
                  type="button"
                  onClick={handleGoToCurrentMonth}
                  className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <i className="fa-solid fa-calendar-day"></i> Ir para {currentMonthShortLabel}
                </button>
              )}
              {!allPeriods && (openInOtherMonthsCount > 0 || openInRealMonthCount > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setAllPeriods(true);
                    setSelectedDay(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <i className="fa-solid fa-layer-group"></i> Mostrar todos os meses
                </button>
              )}
              <button
                type="button"
                onClick={onAddPayable}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-plus"></i> Nova Conta a Pagar
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
