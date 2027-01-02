import { Account, AppState, CreditCard, Transaction } from '../types';

export const STORAGE_KEY = 'fsenafinance_v1_data';
export const THEME_KEY = 'fsenafinance_v1_theme';

export const MONTH_NAMES_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export const MONTH_NAMES_FULL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function formatBRL(value: number): string {
  const num = Number(value) || 0;
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatDateBR(isoDateStr: string): string {
  if (!isoDateStr || !isoDateStr.includes('-')) return isoDateStr || '';
  const [y, m, d] = isoDateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function toISODate(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildClampedISODate(year: number, monthIndex: number, day: number): string {
  const normalizedMonth = new Date(year, monthIndex, 1);
  const targetYear = normalizedMonth.getFullYear();
  const targetMonth = normalizedMonth.getMonth();
  const lastDayOfMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const safeDay = Math.min(Math.max(1, day), lastDayOfMonth);
  return toISODate(new Date(targetYear, targetMonth, safeDay));
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

export function loadInitialState(): AppState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
      return null;
    }
    return {
      isSeedData: !!parsed.isSeedData,
      accounts: parsed.accounts || [],
      cards: parsed.cards || [],
      categories: parsed.categories || [],
      transactions: parsed.transactions || [],
    };
  } catch {
    return null;
  }
}

export function getTransactionsForMonth(
  transactions: Transaction[],
  month: number,
  year: number
): Transaction[] {
  return transactions.filter((tx) => {
    if (!tx.date) return false;
    const [yStr, mStr] = tx.date.split('-');
    return parseInt(yStr, 10) === year && parseInt(mStr, 10) - 1 === month;
  });
}

export function getTargetName(
  tx: Transaction,
  accounts: Account[],
  cards: CreditCard[]
): string {
  if (tx.targetType === 'card') {
    const card = cards.find((c) => c.id === tx.targetId);
    return card ? `💳 ${card.name}` : 'Cartão removido';
  }
  const acc = accounts.find((a) => a.id === tx.targetId);
  return acc ? acc.name : 'Conta removida';
}

export function getAccountCurrentBalance(
  accountId: string,
  accounts: Account[],
  transactions: Transaction[]
): number {
  const acc = accounts.find((a) => a.id === accountId);
  if (!acc) return 0;

  let balance = Number(acc.initialBalance) || 0;
  transactions.forEach((tx) => {
    if (tx.targetType === 'account' && tx.targetId === accountId && tx.status === 'paid') {
      if (tx.type === 'income') balance += Number(tx.amount);
      else if (tx.type === 'expense') balance -= Number(tx.amount);
    }
  });
  return balance;
}

export function getCardInvoiceDate(
  purchaseDateISO: string,
  card?: Pick<CreditCard, 'closingDay' | 'dueDay'>
): {
  year: number;
  month: number;
  dueDate: string;
  label: string;
} {
  const safeISO = purchaseDateISO && purchaseDateISO.includes('-') ? purchaseDateISO : toISODate(new Date());
  const [yStr, mStr, dStr] = safeISO.split('-');
  const baseY = parseInt(yStr, 10) || new Date().getFullYear();
  const baseM = (parseInt(mStr, 10) || 1) - 1;
  const baseD = parseInt(dStr, 10) || 1;

  const closingDay = card?.closingDay || 10;
  const dueDay = card?.dueDay || 15;

  const afterClosingOffset = baseD > closingDay ? 1 : 0;
  const dueCrossesMonthOffset = dueDay < closingDay ? 1 : 0;
  const totalMonthOffset = afterClosingOffset + dueCrossesMonthOffset;

  const dueDate = buildClampedISODate(baseY, baseM + totalMonthOffset, dueDay);
  const [dueYStr, dueMStr] = dueDate.split('-');
  const year = parseInt(dueYStr, 10);
  const month = parseInt(dueMStr, 10) - 1;
  const label = `${String(month + 1).padStart(2, '0')}/${year}`;

  return { year, month, dueDate, label };
}

export const CARD_INVOICE_SETTLEMENT_PREFIX = 'CARD_INVOICE_SETTLEMENT:';

export function getCardInvoiceSettlementTag(cardId: string, year: number, month: number): string {
  return `${CARD_INVOICE_SETTLEMENT_PREFIX}${cardId}:${year}-${String(month + 1).padStart(2, '0')}`;
}

export function isCardInvoiceSettlementTx(tx: Transaction): boolean {
  return !!(tx.recurrenceTag && tx.recurrenceTag.startsWith(CARD_INVOICE_SETTLEMENT_PREFIX));
}

function parseSettlementTag(tag: string): { cardId: string; year: number; month: number } | null {
  if (!tag.startsWith(CARD_INVOICE_SETTLEMENT_PREFIX)) return null;
  const rest = tag.slice(CARD_INVOICE_SETTLEMENT_PREFIX.length);
  const lastColon = rest.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const cardId = rest.slice(0, lastColon);
  const ym = rest.slice(lastColon + 1);
  const [yStr, mStr] = ym.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10) - 1;
  if (!cardId || Number.isNaN(year) || Number.isNaN(month)) return null;
  return { cardId, year, month };
}

export interface CardInvoiceSummary {
  key: string;
  card: CreditCard;
  year: number;
  month: number;
  monthLabel: string;
  dueDate: string;
  closingDate: string;
  cycleStartDate: string;
  cycleEndDate: string;
  isClosed: boolean;
  items: Transaction[];
  itemsCount: number;
  grossTotal: number;
  settledAmount: number;
  remainingAmount: number;
  isPaid: boolean;
  settlementTxs: Transaction[];
}

function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return toISODate(new Date(y, (m || 1) - 1, (d || 1) + days));
}

export function getCardInvoiceCycle(
  card: Pick<CreditCard, 'closingDay' | 'dueDay'>,
  year: number,
  month: number,
  todayISO = toISODate(new Date())
): {
  dueDate: string;
  closingDate: string;
  cycleStartDate: string;
  cycleEndDate: string;
  monthLabel: string;
  isClosed: boolean;
} {
  const closingDay = card.closingDay || 10;
  const dueDay = card.dueDay || 15;
  const dueDate = buildClampedISODate(year, month, dueDay);
  const closingOffset = dueDay < closingDay ? -1 : 0;
  const closingDate = buildClampedISODate(year, month + closingOffset, closingDay);
  const prevClosingDate = buildClampedISODate(year, month + closingOffset - 1, closingDay);
  const cycleStartDate = addDaysISO(prevClosingDate, 1);

  return {
    dueDate,
    closingDate,
    cycleStartDate,
    cycleEndDate: closingDate,
    monthLabel: `${String(month + 1).padStart(2, '0')}/${year}`,
    isClosed: todayISO > closingDate,
  };
}

export function formatCycleRangeBR(startISO: string, endISO: string): string {
  const s = formatDateBR(startISO).slice(0, 5);
  const e = formatDateBR(endISO).slice(0, 5);
  return `${s} a ${e}`;
}

export function getOriginalPurchaseDate(tx: Transaction, allTransactions: Transaction[]): string {
  if (tx.isInstallmentChild && tx.installmentGroupId) {
    const parent = allTransactions.find(
      (t) => t.installmentGroupId === tx.installmentGroupId && t.isInstallmentParent
    );
    if (parent?.date) return parent.date;
  }
  return tx.date;
}

export function getCardInvoiceSummaries(
  cards: CreditCard[],
  transactions: Transaction[],
  todayISO = toISODate(new Date())
): CardInvoiceSummary[] {
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const buckets = new Map<
    string,
    {
      card: CreditCard;
      year: number;
      month: number;
      items: Transaction[];
      grossTotal: number;
      settledAmount: number;
      settlementTxs: Transaction[];
    }
  >();

  const ensureBucket = (card: CreditCard, year: number, month: number) => {
    const key = `${card.id}_${year}_${String(month + 1).padStart(2, '0')}`;
    let existing = buckets.get(key);
    if (!existing) {
      existing = {
        card,
        year,
        month,
        items: [],
        grossTotal: 0,
        settledAmount: 0,
        settlementTxs: [],
      };
      buckets.set(key, existing);
    }
    return existing;
  };

  transactions.forEach((tx) => {
    if (tx.recurrenceTag && isCardInvoiceSettlementTx(tx)) {
      const parsed = parseSettlementTag(tx.recurrenceTag);
      if (!parsed) return;
      const card = cardMap.get(parsed.cardId);
      if (!card) return;
      const bucket = ensureBucket(card, parsed.year, parsed.month);
      if (tx.status === 'paid') {
        bucket.settledAmount += Number(tx.amount) || 0;
        bucket.settlementTxs.push(tx);
      }
      return;
    }

    if (tx.targetType === 'card' && !tx.isInstallmentParent && !tx.isTransfer) {
      const card = cardMap.get(tx.targetId);
      if (!card) return;

      const isAlreadyBilledOnDueDate = !!tx.isInstallmentChild || tx.status === 'pending';
      let invYear: number;
      let invMonth: number;

      if (isAlreadyBilledOnDueDate) {
        const [yStr, mStr] = tx.date.split('-');
        invYear = parseInt(yStr, 10);
        invMonth = parseInt(mStr, 10) - 1;
      } else {
        const inv = getCardInvoiceDate(tx.date, card);
        invYear = inv.year;
        invMonth = inv.month;
      }

      const bucket = ensureBucket(card, invYear, invMonth);
      const val = tx.type === 'expense' ? Number(tx.amount) : -Number(tx.amount);
      bucket.grossTotal += val;
      bucket.items.push(tx);
    }
  });

  const summaries: CardInvoiceSummary[] = [];

  buckets.forEach((bucket, key) => {
    const grossTotal = Math.max(0, Number(bucket.grossTotal.toFixed(2)));
    const settledAmount = Math.max(0, Number(bucket.settledAmount.toFixed(2)));
    if (grossTotal <= 0 && settledAmount <= 0) return;

    const remainingAmount = Math.max(0, Number((grossTotal - settledAmount).toFixed(2)));
    const isPaid = bucket.settlementTxs.length > 0 && remainingAmount <= 0.01;
    const cycle = getCardInvoiceCycle(bucket.card, bucket.year, bucket.month, todayISO);

    summaries.push({
      key,
      card: bucket.card,
      year: bucket.year,
      month: bucket.month,
      monthLabel: cycle.monthLabel,
      dueDate: cycle.dueDate,
      closingDate: cycle.closingDate,
      cycleStartDate: cycle.cycleStartDate,
      cycleEndDate: cycle.cycleEndDate,
      isClosed: cycle.isClosed,
      items: bucket.items,
      itemsCount: bucket.items.length,
      grossTotal,
      settledAmount,
      remainingAmount,
      isPaid,
      settlementTxs: bucket.settlementTxs,
    });
  });

  return summaries;
}

export function getCardStats(
  card: CreditCard,
  transactions: Transaction[],
  month: number,
  year: number
): {
  totalUsed: number;
  available: number;
  monthInvoiceTotal: number;
  monthRemainingTotal: number;
  isMonthPaid: boolean;
  monthItems: Transaction[];
  monthSummary: CardInvoiceSummary | null;
} {
  const summaries = getCardInvoiceSummaries([card], transactions);
  let totalUsed = 0;
  let monthSummary: CardInvoiceSummary | null = null;

  summaries.forEach((summary) => {
    if (summary.month === month && summary.year === year) {
      monthSummary = summary;
    }
    if (!summary.isPaid) {
      totalUsed += summary.remainingAmount;
    }
  });

  const safeTotalUsed = Math.max(0, Number(totalUsed.toFixed(2)));
  const available = Math.max(0, Number(card.limit) - safeTotalUsed);
  const resolvedSummary = monthSummary as CardInvoiceSummary | null;

  return {
    totalUsed: safeTotalUsed,
    available,
    monthInvoiceTotal: resolvedSummary ? resolvedSummary.grossTotal : 0,
    monthRemainingTotal: resolvedSummary ? resolvedSummary.remainingAmount : 0,
    isMonthPaid: resolvedSummary ? resolvedSummary.isPaid : false,
    monthItems: resolvedSummary ? resolvedSummary.items : [],
    monthSummary: resolvedSummary,
  };
}
