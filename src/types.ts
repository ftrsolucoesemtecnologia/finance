export type TabName =
  | 'dashboard'
  | 'transactions'
  | 'income-entries'
  | 'payables'
  | 'accounts'
  | 'transfers'
  | 'categories'
  | 'reports'
  | 'backup'
  | 'companies';

export type TransactionType = 'expense' | 'income';
export type TransactionStatus = 'paid' | 'pending';

export interface Account {
  id: string;
  name: string;
  type: string;
  initialBalance: number;
  pixKey?: string;
  color: string;
}

export interface CreditCard {
  id: string;
  name: string;
  limit: number;
  closingDay: number;
  dueDay: number;
  color: string;
}

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  description: string;
  amount: number;
  date: string;
  categoryId: string;
  targetType: 'account' | 'card';
  targetId: string;
  status: TransactionStatus;
  recurrenceTag?: string | null;
  installmentGroupId?: string;
  isInstallmentParent?: boolean;
  isInstallmentChild?: boolean;
  isTransfer?: boolean;
  transferGroupId?: string;
  transferRole?: 'origin' | 'destination';
  transferPeerAccountId?: string;
}

export interface AppState {
  isSeedData: boolean;
  accounts: Account[];
  cards: CreditCard[];
  categories: Category[];
  transactions: Transaction[];
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export interface ConfirmState {
  title: string;
  message: string;
  resolve: (ok: boolean) => void;
}

export type AttachmentKind = 'bill' | 'receipt';

export interface PayableAttachmentMeta {
  id: string;
  transactionId: string;
  kind: AttachmentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  createdAtMs: number;
}

export interface PreparedAttachmentDraft {
  tempId: string;
  kind: AttachmentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunks: string[];
}

export type AccessStatus = 'active' | 'suspended';
export type WorkspaceAccessRole = 'admin' | 'secondary';

export interface CompanyRecord {
  id: string;
  name: string;
  ownerUid: string;
  adminEmail: string;
  adminName: string;
  status: AccessStatus;
  workspaceUid: string;
  createdBy: string;
  createdAtMs: number;
}

export interface AuthorizedEmailRecord {
  id: string;
  email: string;
  name: string;
  companyId: string;
  role: WorkspaceAccessRole;
  status: AccessStatus;
  createdAtMs: number;
}

export interface PlatformAdminRecord {
  id: string;
  email: string;
  name: string;
  addedBy: string;
  createdAtMs: number;
}

