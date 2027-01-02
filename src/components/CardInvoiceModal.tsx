import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PayableAttachmentMeta, Transaction } from '../types';
import { getCardInvoiceAttachmentKey } from '../utils/attachments';
import {
  CardInvoiceSummary,
  formatBRL,
  formatCycleRangeBR,
  formatDateBR,
  getCardInvoiceCycle,
  getCardInvoiceSummaries,
  getCardStats,
  getOriginalPurchaseDate,
  MONTH_NAMES_SHORT,
  toISODate,
} from '../utils/finance';
import { AttachmentsModalTarget } from './AttachmentsModal';

interface CardInvoiceModalProps {
  isOpen: boolean;
  cardId: string | null;
  year: number;
  month: number;
  appState: AppState;
  attachments: PayableAttachmentMeta[];
  onChangePeriod: (year: number, month: number) => void;
  onClose: () => void;
  onAddExpenseForCard: (cardId: string) => void;
  onEditTransaction: (txId: string) => void;
  onDeleteTransaction: (txId: string) => void;
  onOpenPayCardInvoice: (invoice: CardInvoiceSummary) => void;
  onReverseCardInvoice: (invoice: CardInvoiceSummary) => void;
  onOpenAttachments: (target: AttachmentsModalTarget) => void;
}

type SortOption = 'date_desc' | 'date_asc' | 'amount_desc';

function getMonthKey(year: number, month: number): number {
  return year * 12 + month;
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const dt = new Date(year, month + delta, 1);
  return { year: dt.getFullYear(), month: dt.getMonth() };
}

function isInstallmentTx(tx: Transaction): boolean {
  if (tx.isInstallmentChild) return true;
  const tag = (tx.recurrenceTag || '').toLowerCase();
  if (tag.includes('parcela')) return true;
  return /\(\d+\/\d+\)/.test(tx.description);
}

export const CardInvoiceModal: React.FC<CardInvoiceModalProps> = ({
  isOpen,
  cardId,
  year,
  month,
  appState,
  attachments,
  onChangePeriod,
  onClose,
  onAddExpenseForCard,
  onEditTransaction,
  onDeleteTransaction,
  onOpenPayCardInvoice,
  onReverseCardInvoice,
  onOpenAttachments,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');
  const pillsScrollRef = useRef<HTMLDivElement | null>(null);
  const activePillRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setCategoryFilter('all');
    setSortBy('date_desc');
  }, [isOpen, cardId, year, month]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Avoid closing this z-40 modal when a z-50 child modal is open on top
      const hasTopModal = Boolean(
        document.querySelector(
          '#transactionModal, #payBillModal, #payCardInvoiceModal, #attachmentsModal, #confirmModal, #accountModal, #cardModal, #categoryModal, #pixQrZoomModal'
        )
      );
      if (!hasTopModal) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && activePillRef.current) {
      activePillRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [isOpen, year, month, cardId]);

  const card = useMemo(
    () => (cardId ? appState.cards.find((c) => c.id === cardId) || null : null),
    [appState.cards, cardId]
  );

  const todayStr = toISODate(new Date());
  const nowObj = new Date();

  const cardSummaries = useMemo(() => {
    if (!card) return [];
    return getCardInvoiceSummaries([card], appState.transactions, todayStr).sort(
      (a, b) => getMonthKey(a.year, a.month) - getMonthKey(b.year, b.month)
    );
  }, [card, appState.transactions, todayStr]);

  const currentInvoice: CardInvoiceSummary | null = useMemo(() => {
    if (!card) return null;
    const found = cardSummaries.find((s) => s.year === year && s.month === month);
    if (found) return found;
    const cycle = getCardInvoiceCycle(card, year, month, todayStr);
    return {
      key: `${card.id}_${year}_${String(month + 1).padStart(2, '0')}`,
      card,
      year,
      month,
      monthLabel: cycle.monthLabel,
      dueDate: cycle.dueDate,
      closingDate: cycle.closingDate,
      cycleStartDate: cycle.cycleStartDate,
      cycleEndDate: cycle.cycleEndDate,
      isClosed: cycle.isClosed,
      items: [],
      itemsCount: 0,
      grossTotal: 0,
      settledAmount: 0,
      remainingAmount: 0,
      isPaid: false,
      settlementTxs: [],
    };
  }, [card, cardSummaries, year, month, todayStr]);

  const cardStats = useMemo(() => {
    if (!card) return null;
    return getCardStats(card, appState.transactions, month, year);
  }, [card, appState.transactions, month, year]);

  // Build horizontal month pills: all months with invoices + selected month + real current month
  const invoicePills = useMemo(() => {
    if (!card) return [];
    const map = new Map<number, { year: number; month: number; summary: CardInvoiceSummary | null }>();

    cardSummaries.forEach((s) => {
      map.set(getMonthKey(s.year, s.month), { year: s.year, month: s.month, summary: s });
    });

    const selectedKey = getMonthKey(year, month);
    if (!map.has(selectedKey)) {
      map.set(selectedKey, { year, month, summary: null });
    }

    const realNowKey = getMonthKey(nowObj.getFullYear(), nowObj.getMonth());
    if (!map.has(realNowKey)) {
      map.set(realNowKey, { year: nowObj.getFullYear(), month: nowObj.getMonth(), summary: null });
    }

    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map((entry) => entry[1]);
  }, [card, cardSummaries, year, month, nowObj.getFullYear(), nowObj.getMonth()]);

  const availableCategories = useMemo(() => {
    if (!currentInvoice) return [];
    const ids = new Set(currentInvoice.items.map((tx) => tx.categoryId).filter(Boolean));
    return appState.categories.filter((c) => ids.has(c.id));
  }, [currentInvoice, appState.categories]);

  const invAttKey = currentInvoice
    ? getCardInvoiceAttachmentKey(currentInvoice.card.id, currentInvoice.year, currentInvoice.month)
    : '';
  const invAtts = useMemo(
    () => (invAttKey ? attachments.filter((a) => a.transactionId === invAttKey) : []),
    [attachments, invAttKey]
  );

  const enrichedItems = useMemo(() => {
    if (!currentInvoice) return [];
    return currentInvoice.items.map((tx) => ({
      tx,
      purchaseDate: getOriginalPurchaseDate(tx, appState.transactions),
      isInstallment: isInstallmentTx(tx),
      category: appState.categories.find((c) => c.id === tx.categoryId) || {
        id: '',
        name: 'Sem Categoria',
        icon: 'fa-tag',
        color: '#64748b',
      },
    }));
  }, [currentInvoice, appState.transactions, appState.categories]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedItems
      .filter(({ tx, category }) => {
        if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
        if (q) {
          const hay = `${tx.description} ${category.name} ${tx.recurrenceTag || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'amount_desc') return Number(b.tx.amount) - Number(a.tx.amount);
        if (sortBy === 'date_asc') return a.purchaseDate.localeCompare(b.purchaseDate);
        return b.purchaseDate.localeCompare(a.purchaseDate);
      });
  }, [enrichedItems, search, categoryFilter, sortBy]);

  if (!isOpen || !card || !currentInvoice || !cardStats) return null;

  const hasActiveFilter = search.trim().length > 0 || categoryFilter !== 'all';
  const filteredSubtotal = filteredItems.reduce((sum, item) => {
    return sum + (item.tx.type === 'expense' ? Number(item.tx.amount) : -Number(item.tx.amount));
  }, 0);

  const usedPct = card.limit > 0 ? Math.min(100, Math.round((cardStats.totalUsed / card.limit) * 100)) : 0;

  let statusInfo: { label: string; className: string; icon: string };
  if (currentInvoice.isPaid) {
    statusInfo = {
      label: 'Paga',
      className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      icon: 'fa-circle-check',
    };
  } else if (currentInvoice.grossTotal > 0 && currentInvoice.dueDate < todayStr) {
    statusInfo = {
      label: 'Atrasada',
      className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
      icon: 'fa-circle-exclamation',
    };
  } else if (currentInvoice.grossTotal > 0 && currentInvoice.dueDate === todayStr) {
    statusInfo = {
      label: 'Vence Hoje',
      className: 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300',
      icon: 'fa-bell',
    };
  } else if (currentInvoice.isClosed) {
    statusInfo = {
      label: 'Fechada',
      className: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
      icon: 'fa-lock',
    };
  } else if (todayStr >= currentInvoice.cycleStartDate && todayStr <= currentInvoice.cycleEndDate) {
    statusInfo = {
      label: 'Fatura Aberta',
      className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
      icon: 'fa-lock-open',
    };
  } else {
    statusInfo = {
      label: 'Futura',
      className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      icon: 'fa-calendar-days',
    };
  }

  const lastSettlement = currentInvoice.settlementTxs[currentInvoice.settlementTxs.length - 1];
  const paidAccName = lastSettlement
    ? appState.accounts.find((a) => a.id === lastSettlement.targetId)?.name
    : undefined;

  const openAttachmentsHandler = () => {
    onOpenAttachments({
      refId: invAttKey,
      title: `Fatura Cartão de Crédito ${card.name} (${currentInvoice.monthLabel})`,
      subtitle: `Cartão ${card.name}`,
      amount: currentInvoice.isPaid ? currentInvoice.grossTotal : currentInvoice.remainingAmount,
      date: currentInvoice.dueDate,
    });
  };

  return (
    <div
      id="cardInvoiceModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-5xl w-full max-h-[92vh] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden my-auto">
        {/* Header */}
        <div
          className="px-5 py-4 text-white flex items-start sm:items-center justify-between gap-3 shrink-0"
          style={{ background: `linear-gradient(135deg, ${card.color}, #1e1b4b)` }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/15 shrink-0">
                <i className="fa-solid fa-credit-card text-sm"></i>
              </span>
              <h3 className="font-bold text-base sm:text-lg truncate">
                Fatura {card.name} • {currentInvoice.monthLabel}
              </h3>
            </div>
            <p className="text-[11px] sm:text-xs text-white/80 mt-1">
              Ciclo {formatCycleRangeBR(currentInvoice.cycleStartDate, currentInvoice.cycleEndDate)} • Fecha dia{' '}
              {String(card.closingDay).padStart(2, '0')} • Vence dia {String(card.dueDay).padStart(2, '0')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar fatura"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 cursor-pointer"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {/* Horizontal invoice month switcher */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const prev = shiftMonth(year, month, -1);
              onChangePeriod(prev.year, prev.month);
            }}
            title="Fatura anterior"
            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-brand-600 hover:border-brand-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-chevron-left text-xs"></i>
          </button>

          <div
            ref={pillsScrollRef}
            className="flex-1 flex items-center gap-1.5 overflow-x-auto pb-0.5 scroll-smooth"
          >
            {invoicePills.map((pill) => {
              const isSelected = pill.year === year && pill.month === month;
              const sum = pill.summary;
              const pillCycle = sum || getCardInvoiceCycle(card, pill.year, pill.month, todayStr);
              const isPillPaid = !!sum?.isPaid;
              const isPillOverdue = !!sum && !sum.isPaid && sum.grossTotal > 0 && sum.dueDate < todayStr;
              const isPillOpenCycle =
                !isPillPaid &&
                !isPillOverdue &&
                !pillCycle.isClosed &&
                todayStr >= pillCycle.cycleStartDate &&
                todayStr <= pillCycle.cycleEndDate;

              return (
                <button
                  key={`${pill.year}-${pill.month}`}
                  ref={isSelected ? activePillRef : undefined}
                  type="button"
                  onClick={() => onChangePeriod(pill.year, pill.month)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 border transition-all shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-brand-600 border-brand-600 text-white shadow-xs'
                      : isPillOverdue
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50'
                      : isPillPaid
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-brand-400'
                  }`}
                >
                  <span>
                    {MONTH_NAMES_SHORT[pill.month]}/{String(pill.year).slice(-2)}
                  </span>
                  {isPillPaid && (
                    <i
                      className={`fa-solid fa-circle-check text-[10px] ${
                        isSelected ? 'text-emerald-200' : 'text-emerald-500'
                      }`}
                      title="Fatura paga"
                    ></i>
                  )}
                  {isPillOverdue && (
                    <i
                      className={`fa-solid fa-circle-exclamation text-[10px] ${
                        isSelected ? 'text-rose-200' : 'text-rose-500'
                      }`}
                      title="Fatura atrasada"
                    ></i>
                  )}
                  {isPillOpenCycle && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider leading-none ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                      }`}
                    >
                      Aberta
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              const next = shiftMonth(year, month, 1);
              onChangePeriod(next.year, next.month);
            }}
            title="Próxima fatura"
            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-brand-600 hover:border-brand-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-chevron-right text-xs"></i>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* 4 KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total da Fatura
              </span>
              <p
                className={`text-xl font-extrabold mt-1 ${
                  currentInvoice.isPaid
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : currentInvoice.grossTotal > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatBRL(currentInvoice.grossTotal)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {currentInvoice.itemsCount} lançamento(s)
                {currentInvoice.settledAmount > 0 && !currentInvoice.isPaid && (
                  <> • Resta {formatBRL(currentInvoice.remainingAmount)}</>
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Período de Compras
              </span>
              <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-1.5">
                {formatCycleRangeBR(currentInvoice.cycleStartDate, currentInvoice.cycleEndDate)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Fechamento: {formatDateBR(currentInvoice.closingDate)}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Vencimento & Status
              </span>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <span className="text-base font-extrabold text-slate-900 dark:text-white">
                  {formatDateBR(currentInvoice.dueDate)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusInfo.className}`}
                >
                  <i className={`fa-solid ${statusInfo.icon}`}></i>
                  {statusInfo.label}
                </span>
              </div>
              {paidAccName && currentInvoice.isPaid && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                  Pago via {paidAccName}
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Limite Disponível
              </span>
              <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                {formatBRL(cardStats.available)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Usado: {formatBRL(cardStats.totalUsed)} ({usedPct}%)
              </p>
            </div>
          </div>

          {/* Search / Filter / Sort Bar */}
          <div className="flex flex-col md:flex-row md:items-center gap-2.5 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
            <div className="relative flex-1 min-w-0">
              <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar compra nesta fatura..."
                className="w-full pl-8 pr-3 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-2 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="all">Todas Categorias</option>
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-2.5 py-2 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="date_desc">Mais recentes</option>
                <option value="date_asc">Mais antigas</option>
                <option value="amount_desc">Maior valor</option>
              </select>
            </div>
          </div>

          {hasActiveFilter && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-brand-50 dark:bg-brand-500/10 border border-brand-200/70 dark:border-brand-500/30 text-xs">
              <span className="font-semibold text-brand-800 dark:text-brand-200">
                Subtotal filtrado: {filteredItems.length} lançamento(s) •{' '}
                <strong className="text-brand-900 dark:text-white">{formatBRL(filteredSubtotal)}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                }}
                className="text-brand-700 dark:text-brand-300 font-semibold hover:underline cursor-pointer"
              >
                Limpar filtro
              </button>
            </div>
          )}

          {/* Items table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            {filteredItems.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto text-lg">
                  <i className="fa-solid fa-receipt"></i>
                </div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {currentInvoice.items.length === 0
                    ? `Nenhum lançamento na fatura de ${currentInvoice.monthLabel}`
                    : 'Nenhum lançamento encontrado com os filtros aplicados'}
                </p>
                <p className="text-xs text-slate-400">
                  {currentInvoice.items.length === 0
                    ? 'Use o botão "+ Novo gasto neste cartão" abaixo para registrar uma compra.'
                    : 'Tente alterar a busca ou categoria selecionada.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Data</th>
                      <th className="py-3 px-4">Descrição</th>
                      <th className="py-3 px-4">Categoria</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4 text-right">Valor</th>
                      <th className="py-3 px-4 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {filteredItems.map(({ tx, purchaseDate, isInstallment, category }) => (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap text-xs">
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            {formatDateBR(purchaseDate)}
                          </div>
                          {tx.isInstallmentChild && purchaseDate !== tx.date && (
                            <span className="text-[10px] text-slate-400">
                              Compra original
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white text-xs sm:text-sm">
                            {tx.description}
                          </div>
                          {tx.recurrenceTag && (
                            <span className="text-[10px] text-violet-600 dark:text-violet-400 font-medium">
                              {tx.recurrenceTag}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-medium"
                            style={{ backgroundColor: `${category.color}18`, color: category.color }}
                          >
                            <i className={`fa-solid ${category.icon} text-[9px]`}></i>
                            {category.name}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              isInstallment
                                ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <i className={`fa-solid ${isInstallment ? 'fa-layer-group' : 'fa-check'} text-[9px]`}></i>
                            {isInstallment ? 'Parcelado' : 'À vista'}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-right font-bold text-slate-900 dark:text-white">
                          {tx.type === 'income' ? '- ' : ''}
                          {formatBRL(tx.amount)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx.id)}
                              title="Editar lançamento"
                              className="p-2 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-500/10 transition-colors cursor-pointer"
                            >
                              <i className="fa-solid fa-pen text-xs"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx.id)}
                              title="Excluir lançamento"
                              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                            >
                              <i className="fa-solid fa-trash text-xs"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAddExpenseForCard(card.id)}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-plus"></i> Novo gasto neste cartão
            </button>

            <button
              type="button"
              onClick={openAttachmentsHandler}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                invAtts.length > 0
                  ? 'bg-brand-50 border-brand-300 text-brand-700 hover:bg-brand-100 dark:bg-brand-500/15 dark:border-brand-500/40 dark:text-brand-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-400'
              }`}
            >
              <i className="fa-solid fa-paperclip"></i>
              <span>Anexos</span>
              <span
                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center leading-none ${
                  invAtts.length > 0
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {invAtts.length}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentInvoice.isPaid ? (
              <button
                type="button"
                onClick={() => onReverseCardInvoice(currentInvoice)}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-rotate-left"></i> Estornar Pagamento
              </button>
            ) : currentInvoice.grossTotal > 0 ? (
              <button
                type="button"
                onClick={() => onOpenPayCardInvoice(currentInvoice)}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-check-double"></i> Pagar Fatura (
                {formatBRL(currentInvoice.remainingAmount > 0 ? currentInvoice.remainingAmount : currentInvoice.grossTotal)})
              </button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
