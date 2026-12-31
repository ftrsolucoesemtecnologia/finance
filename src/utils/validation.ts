import { Account, Category, CreditCard, Transaction } from '../types';
import { generateId, toISODate } from './finance';

export const VALIDATION_LIMITS = {
  ID_MAX_LENGTH: 128,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  OPTIONAL_ID_REGEX: /^(|[a-zA-Z0-9_-]+)$/,
  COLOR_REGEX: /^#[0-9a-fA-F]{6}$/,
  ISO_DATE_REGEX: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  ICON_REGEX: /^fa-[a-z0-9-]+$/,
  ACCOUNT_NAME_MAX: 80,
  ACCOUNT_TYPE_MAX: 50,
  PIX_KEY_MAX: 140,
  CARD_NAME_MAX: 80,
  CATEGORY_NAME_MAX: 60,
  CATEGORY_ICON_MAX: 60,
  TX_DESCRIPTION_MAX: 200,
  TX_RECURRENCE_TAG_MAX: 120,
  ATTACHMENT_FILE_NAME_MAX: 120,
  ATTACHMENT_MAX_BYTES: 5242880,
  ATTACHMENT_MAX_CHUNKS: 12,
  ATTACHMENT_CHUNK_DATA_MAX: 700000,
  MAX_AMOUNT: 999999999,
  MIN_BALANCE: -999999999,
  COMPANY_NAME_MAX: 100,
  PERSON_NAME_MAX: 100,
  EMAIL_MAX: 140,
} as const;

export function sanitizeId(raw: unknown, fallbackPrefix = 'id'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, VALIDATION_LIMITS.ID_MAX_LENGTH);
  if (cleaned.length >= 1 && VALIDATION_LIMITS.ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return generateId(fallbackPrefix);
}

export function sanitizeOptionalId(raw: unknown): string {
  if (!raw) return '';
  const cleaned = String(raw)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, VALIDATION_LIMITS.ID_MAX_LENGTH);
  return VALIDATION_LIMITS.OPTIONAL_ID_REGEX.test(cleaned) ? cleaned : '';
}

export function sanitizeColor(raw: unknown, fallback = '#0284c7'): string {
  const s = String(raw || '').trim();
  if (VALIDATION_LIMITS.COLOR_REGEX.test(s)) return s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  return fallback;
}

export function sanitizeIcon(raw: unknown, fallback = 'fa-tag'): string {
  const tokens = String(raw || '')
    .trim()
    .split(/\s+/)
    .filter((t) => VALIDATION_LIMITS.ICON_REGEX.test(t) && t !== 'fa-solid' && t !== 'fa-regular' && t !== 'fa-brands');
  const candidate = (tokens[0] || fallback).slice(0, VALIDATION_LIMITS.CATEGORY_ICON_MAX);
  return VALIDATION_LIMITS.ICON_REGEX.test(candidate) ? candidate : fallback;
}

export function sanitizeISODate(raw: unknown): string {
  const s = String(raw || '').trim();
  return VALIDATION_LIMITS.ISO_DATE_REGEX.test(s) ? s : toISODate(new Date());
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export interface CloudAccountPayload {
  id: string;
  ownerId: string;
  name: string;
  type: string;
  initialBalance: number;
  pixKey: string;
  color: string;
}

export interface CloudCardPayload {
  id: string;
  ownerId: string;
  name: string;
  limit: number;
  closingDay: number;
  dueDay: number;
  color: string;
}

export interface CloudCategoryPayload {
  id: string;
  ownerId: string;
  name: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
}

export interface CloudTransactionPayload {
  id: string;
  ownerId: string;
  type: 'expense' | 'income';
  description: string;
  amount: number;
  date: string;
  categoryId: string;
  targetType: 'account' | 'card';
  targetId: string;
  status: 'paid' | 'pending';
  recurrenceTag: string;
  installmentGroupId: string;
  isInstallmentParent: boolean;
  isInstallmentChild: boolean;
  isTransfer: boolean;
  transferGroupId: string;
  transferRole: '' | 'origin' | 'destination';
  transferPeerAccountId: string;
}

export function sanitizeAccountForCloud(account: Account, ownerId: string): CloudAccountPayload {
  return {
    id: sanitizeId(account.id, 'acc'),
    ownerId,
    name: (String(account.name || 'Conta').trim() || 'Conta').slice(0, VALIDATION_LIMITS.ACCOUNT_NAME_MAX),
    type: (String(account.type || 'Conta Corrente').trim() || 'Conta Corrente').slice(
      0,
      VALIDATION_LIMITS.ACCOUNT_TYPE_MAX
    ),
    initialBalance: clampNumber(
      account.initialBalance,
      VALIDATION_LIMITS.MIN_BALANCE,
      VALIDATION_LIMITS.MAX_AMOUNT,
      0
    ),
    pixKey: String(account.pixKey || '').trim().slice(0, VALIDATION_LIMITS.PIX_KEY_MAX),
    color: sanitizeColor(account.color, '#0284c7'),
  };
}

export function sanitizeCardForCloud(card: CreditCard, ownerId: string): CloudCardPayload {
  return {
    id: sanitizeId(card.id, 'card'),
    ownerId,
    name: (String(card.name || 'Cartão').trim() || 'Cartão').slice(0, VALIDATION_LIMITS.CARD_NAME_MAX),
    limit: clampNumber(card.limit, 0.01, VALIDATION_LIMITS.MAX_AMOUNT, 1000),
    closingDay: Math.round(clampNumber(card.closingDay, 1, 31, 10)),
    dueDay: Math.round(clampNumber(card.dueDay, 1, 31, 15)),
    color: sanitizeColor(card.color, '#7c3aed'),
  };
}

export function sanitizeCategoryForCloud(category: Category, ownerId: string): CloudCategoryPayload {
  return {
    id: sanitizeId(category.id, 'cat'),
    ownerId,
    name: (String(category.name || 'Geral').trim() || 'Geral').slice(0, VALIDATION_LIMITS.CATEGORY_NAME_MAX),
    type: category.type === 'income' ? 'income' : 'expense',
    icon: sanitizeIcon(category.icon, 'fa-tag'),
    color: sanitizeColor(category.color, '#0284c7'),
  };
}

export function sanitizeTransactionForCloud(tx: Transaction, ownerId: string): CloudTransactionPayload {
  const role =
    tx.transferRole === 'origin' || tx.transferRole === 'destination' ? tx.transferRole : '';

  return {
    id: sanitizeId(tx.id, 'tx'),
    ownerId,
    type: tx.type === 'income' ? 'income' : 'expense',
    description: (String(tx.description || 'Lançamento').trim() || 'Lançamento').slice(
      0,
      VALIDATION_LIMITS.TX_DESCRIPTION_MAX
    ),
    amount: clampNumber(tx.amount, 0.01, VALIDATION_LIMITS.MAX_AMOUNT, 0.01),
    date: sanitizeISODate(tx.date),
    categoryId: sanitizeOptionalId(tx.categoryId),
    targetType: tx.targetType === 'card' ? 'card' : 'account',
    targetId: sanitizeId(tx.targetId, 'acc'),
    status: tx.status === 'pending' ? 'pending' : 'paid',
    recurrenceTag: String(tx.recurrenceTag || '').trim().slice(0, VALIDATION_LIMITS.TX_RECURRENCE_TAG_MAX),
    installmentGroupId: sanitizeOptionalId(tx.installmentGroupId),
    isInstallmentParent: !!tx.isInstallmentParent,
    isInstallmentChild: !!tx.isInstallmentChild,
    isTransfer: !!tx.isTransfer,
    transferGroupId: sanitizeOptionalId(tx.transferGroupId),
    transferRole: role,
    transferPeerAccountId: sanitizeOptionalId(tx.transferPeerAccountId),
  };
}

export interface CloudAttachmentPayload {
  id: string;
  ownerId: string;
  transactionId: string;
  kind: 'bill' | 'receipt';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
}

export interface CloudAttachmentChunkPayload {
  id: string;
  ownerId: string;
  attachmentId: string;
  index: number;
  data: string;
}

const ALLOWED_CLOUD_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export function sanitizeAttachmentMetaForCloud(
  meta: {
    id: string;
    transactionId: string;
    kind: 'bill' | 'receipt';
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    chunkCount: number;
  },
  ownerId: string
): CloudAttachmentPayload {
  const safeMime = ALLOWED_CLOUD_MIMES.has(meta.mimeType) ? meta.mimeType : 'application/pdf';
  const safeName =
    String(meta.fileName || 'anexo')
      .replace(/[\\/]+/g, '_')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, VALIDATION_LIMITS.ATTACHMENT_FILE_NAME_MAX) || 'anexo';

  return {
    id: sanitizeId(meta.id, 'att'),
    ownerId,
    transactionId: sanitizeId(meta.transactionId, 'tx'),
    kind: meta.kind === 'receipt' ? 'receipt' : 'bill',
    fileName: safeName,
    mimeType: safeMime,
    sizeBytes: Math.round(
      clampNumber(meta.sizeBytes, 1, VALIDATION_LIMITS.ATTACHMENT_MAX_BYTES, 1)
    ),
    chunkCount: Math.round(
      clampNumber(meta.chunkCount, 1, VALIDATION_LIMITS.ATTACHMENT_MAX_CHUNKS, 1)
    ),
  };
}

export function sanitizeAttachmentChunkForCloud(
  chunk: {
    id: string;
    attachmentId: string;
    index: number;
    data: string;
  },
  ownerId: string
): CloudAttachmentChunkPayload {
  return {
    id: sanitizeId(chunk.id, 'chunk'),
    ownerId,
    attachmentId: sanitizeId(chunk.attachmentId, 'att'),
    index: Math.round(clampNumber(chunk.index, 0, VALIDATION_LIMITS.ATTACHMENT_MAX_CHUNKS - 1, 0)),
    data: String(chunk.data || '').slice(0, VALIDATION_LIMITS.ATTACHMENT_CHUNK_DATA_MAX),
  };
}

export function sanitizeEmailForCloud(raw: unknown): string {
  return String(raw || '').trim().toLowerCase().slice(0, VALIDATION_LIMITS.EMAIL_MAX);
}

export function sanitizeCompanyForCloud(input: {
  id: string;
  name: string;
  ownerUid: string;
  adminEmail: string;
  adminName: string;
  status: 'active' | 'suspended';
  workspaceUid: string;
  createdBy: string;
}) {
  return {
    id: sanitizeId(input.id, 'comp'),
    name: (String(input.name || 'Nova Empresa').trim() || 'Nova Empresa').slice(
      0,
      VALIDATION_LIMITS.COMPANY_NAME_MAX
    ),
    ownerUid: sanitizeOptionalId(input.ownerUid),
    adminEmail: sanitizeEmailForCloud(input.adminEmail),
    adminName: String(input.adminName || '').trim().slice(0, VALIDATION_LIMITS.PERSON_NAME_MAX),
    status: input.status === 'suspended' ? ('suspended' as const) : ('active' as const),
    workspaceUid: sanitizeId(input.workspaceUid, 'ws'),
    createdBy: sanitizeId(input.createdBy, 'sys'),
  };
}

export function sanitizeAuthorizedEmailForCloud(input: {
  id: string;
  email: string;
  name: string;
  companyId: string;
  role: 'admin' | 'secondary';
  status: 'active' | 'suspended';
}) {
  return {
    id: sanitizeId(input.id, 'email'),
    email: sanitizeEmailForCloud(input.email),
    name: String(input.name || '').trim().slice(0, VALIDATION_LIMITS.PERSON_NAME_MAX),
    companyId: sanitizeOptionalId(input.companyId),
    role: input.role === 'admin' ? ('admin' as const) : ('secondary' as const),
    status: input.status === 'suspended' ? ('suspended' as const) : ('active' as const),
  };
}

export function sanitizePlatformAdminForCloud(input: {
  id: string;
  email: string;
  name: string;
  addedBy: string;
}) {
  return {
    id: sanitizeId(input.id, 'adm'),
    email: sanitizeEmailForCloud(input.email),
    name: String(input.name || '').trim().slice(0, VALIDATION_LIMITS.PERSON_NAME_MAX),
    addedBy: sanitizeEmailForCloud(input.addedBy),
  };
}

