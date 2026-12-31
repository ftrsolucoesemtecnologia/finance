import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  DocumentReference,
} from 'firebase/firestore';
import {
  BOOTSTRAP_MASTER_EMAILS,
  db,
  emailToDocId,
  handleFirestoreError,
  normalizeEmail,
  OperationType,
} from '../firebase';
import {
  Account,
  AppState,
  AuthorizedEmailRecord,
  Category,
  CompanyRecord,
  CreditCard,
  PayableAttachmentMeta,
  PlatformAdminRecord,
  PreparedAttachmentDraft,
  Transaction,
  WorkspaceAccessRole,
} from '../types';
import { generateId } from '../utils/finance';
import { createSeedData } from '../utils/seedData';
import {
  sanitizeAccountForCloud,
  sanitizeAttachmentChunkForCloud,
  sanitizeAttachmentMetaForCloud,
  sanitizeAuthorizedEmailForCloud,
  sanitizeCardForCloud,
  sanitizeCategoryForCloud,
  sanitizeCompanyForCloud,
  sanitizeEmailForCloud,
  sanitizeId,
  sanitizePlatformAdminForCloud,
  sanitizeTransactionForCloud,
} from '../utils/validation';

const BATCH_CHUNK_SIZE = 400;

async function commitBatchOps(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  operationType: OperationType,
  path: string
): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_CHUNK_SIZE) {
    const chunk = ops.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((apply) => apply(batch));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, operationType, path);
    }
  }
}

function userPath(uid: string): string {
  return `users/${uid}`;
}

function subcollectionPath(
  uid: string,
  sub: 'accounts' | 'cards' | 'categories' | 'transactions' | 'attachments'
): string {
  return `users/${uid}/${sub}`;
}

function mapDocToAccount(data: Record<string, unknown>, docId: string): Account {
  return {
    id: String(data.id || docId),
    name: String(data.name || ''),
    type: String(data.type || 'Conta Corrente'),
    initialBalance: Number(data.initialBalance) || 0,
    pixKey: String(data.pixKey || ''),
    color: String(data.color || '#0284c7'),
  };
}

function mapDocToCard(data: Record<string, unknown>, docId: string): CreditCard {
  return {
    id: String(data.id || docId),
    name: String(data.name || ''),
    limit: Number(data.limit) || 0,
    closingDay: Number(data.closingDay) || 10,
    dueDay: Number(data.dueDay) || 15,
    color: String(data.color || '#7c3aed'),
  };
}

function mapDocToCategory(data: Record<string, unknown>, docId: string): Category {
  return {
    id: String(data.id || docId),
    name: String(data.name || ''),
    type: data.type === 'income' ? 'income' : 'expense',
    icon: String(data.icon || 'fa-tag'),
    color: String(data.color || '#0284c7'),
  };
}

function mapDocToTransaction(data: Record<string, unknown>, docId: string): Transaction {
  const role =
    data.transferRole === 'origin' || data.transferRole === 'destination'
      ? data.transferRole
      : undefined;

  return {
    id: String(data.id || docId),
    type: data.type === 'income' ? 'income' : 'expense',
    description: String(data.description || ''),
    amount: Number(data.amount) || 0,
    date: String(data.date || ''),
    categoryId: String(data.categoryId || ''),
    targetType: data.targetType === 'card' ? 'card' : 'account',
    targetId: String(data.targetId || ''),
    status: data.status === 'pending' ? 'pending' : 'paid',
    recurrenceTag: data.recurrenceTag ? String(data.recurrenceTag) : null,
    installmentGroupId: data.installmentGroupId ? String(data.installmentGroupId) : undefined,
    isInstallmentParent: !!data.isInstallmentParent,
    isInstallmentChild: !!data.isInstallmentChild,
    isTransfer: !!data.isTransfer,
    transferGroupId: data.transferGroupId ? String(data.transferGroupId) : undefined,
    transferRole: role,
    transferPeerAccountId: data.transferPeerAccountId ? String(data.transferPeerAccountId) : undefined,
  };
}

export async function initializeUserWorkspaceIfNeeded(
  uid: string,
  localFallbackState: AppState | null
): Promise<boolean> {
  const path = userPath(uid);
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap.exists()) {
    return false;
  }

  const initialState = localFallbackState || createSeedData();

  try {
    await setDoc(userRef, {
      uid,
      isSeedData: !!initialState.isSeedData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await writeFullWorkspaceCollections(uid, initialState, false);
  return !!localFallbackState;
}

async function writeFullWorkspaceCollections(
  uid: string,
  state: AppState,
  includeCategories: boolean
): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  // Map old IDs -> sanitized IDs so references remain intact even for imported backups
  const accIdMap = new Map<string, string>();
  const cardIdMap = new Map<string, string>();
  const catIdMap = new Map<string, string>();

  state.accounts.forEach((acc) => {
    const clean = sanitizeAccountForCloud(acc, uid);
    accIdMap.set(acc.id, clean.id);
    const ref = doc(db, 'users', uid, 'accounts', clean.id);
    ops.push((batch) =>
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  state.cards.forEach((card) => {
    const clean = sanitizeCardForCloud(card, uid);
    cardIdMap.set(card.id, clean.id);
    const ref = doc(db, 'users', uid, 'cards', clean.id);
    ops.push((batch) =>
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  if (includeCategories || state.categories.length > 0) {
    state.categories.forEach((cat) => {
      const clean = sanitizeCategoryForCloud(cat, uid);
      catIdMap.set(cat.id, clean.id);
      const ref = doc(db, 'users', uid, 'categories', clean.id);
      ops.push((batch) =>
        batch.set(ref, {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
  }

  state.transactions.forEach((tx) => {
    const mappedTargetId =
      tx.targetType === 'card'
        ? cardIdMap.get(tx.targetId) || tx.targetId
        : accIdMap.get(tx.targetId) || tx.targetId;
    const mappedCatId = tx.categoryId ? catIdMap.get(tx.categoryId) || tx.categoryId : '';
    const mappedPeerId = tx.transferPeerAccountId
      ? accIdMap.get(tx.transferPeerAccountId) || tx.transferPeerAccountId
      : '';

    const clean = sanitizeTransactionForCloud(
      {
        ...tx,
        targetId: mappedTargetId,
        categoryId: mappedCatId,
        transferPeerAccountId: mappedPeerId,
      },
      uid
    );
    const ref = doc(db, 'users', uid, 'transactions', clean.id);
    ops.push((batch) =>
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  if (ops.length > 0) {
    await commitBatchOps(ops, OperationType.WRITE, userPath(uid));
  }
}

export interface WorkspaceListeners {
  onWorkspaceFlags: (isSeedData: boolean) => void;
  onAccounts: (accounts: Account[]) => void;
  onCards: (cards: CreditCard[]) => void;
  onCategories: (categories: Category[]) => void;
  onTransactions: (transactions: Transaction[]) => void;
}

export function subscribeUserFinanceData(uid: string, callbacks: WorkspaceListeners): () => void {
  const userRef = doc(db, 'users', uid);
  const accQuery = query(collection(db, 'users', uid, 'accounts'), where('ownerId', '==', uid));
  const cardQuery = query(collection(db, 'users', uid, 'cards'), where('ownerId', '==', uid));
  const catQuery = query(collection(db, 'users', uid, 'categories'), where('ownerId', '==', uid));
  const txQuery = query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid));

  const unsubUser = onSnapshot(
    userRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        callbacks.onWorkspaceFlags(!!data.isSeedData);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, userPath(uid));
    }
  );

  const unsubAccounts = onSnapshot(
    accQuery,
    (snap) => {
      const items = snap.docs.map((d) => mapDocToAccount(d.data(), d.id));
      callbacks.onAccounts(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, subcollectionPath(uid, 'accounts'));
    }
  );

  const unsubCards = onSnapshot(
    cardQuery,
    (snap) => {
      const items = snap.docs.map((d) => mapDocToCard(d.data(), d.id));
      callbacks.onCards(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, subcollectionPath(uid, 'cards'));
    }
  );

  const unsubCategories = onSnapshot(
    catQuery,
    (snap) => {
      const items = snap.docs.map((d) => mapDocToCategory(d.data(), d.id));
      callbacks.onCategories(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, subcollectionPath(uid, 'categories'));
    }
  );

  const unsubTransactions = onSnapshot(
    txQuery,
    (snap) => {
      const items = snap.docs.map((d) => mapDocToTransaction(d.data(), d.id));
      callbacks.onTransactions(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, subcollectionPath(uid, 'transactions'));
    }
  );

  return () => {
    unsubUser();
    unsubAccounts();
    unsubCards();
    unsubCategories();
    unsubTransactions();
  };
}

export async function saveAccountToCloud(uid: string, account: Account, isEdit: boolean): Promise<void> {
  const clean = sanitizeAccountForCloud(account, uid);
  const path = `${subcollectionPath(uid, 'accounts')}/${clean.id}`;
  const ref = doc(db, 'users', uid, 'accounts', clean.id);

  try {
    if (isEdit) {
      await updateDoc(ref, {
        name: clean.name,
        type: clean.type,
        initialBalance: clean.initialBalance,
        pixKey: clean.pixKey,
        color: clean.color,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteAccountFromCloud(uid: string, accountId: string): Promise<void> {
  const cleanId = sanitizeId(accountId, 'acc');
  const path = `${subcollectionPath(uid, 'accounts')}/${cleanId}`;
  try {
    await commitBatchOps([(b) => b.delete(doc(db, 'users', uid, 'accounts', cleanId))], OperationType.DELETE, path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCardToCloud(uid: string, card: CreditCard, isEdit: boolean): Promise<void> {
  const clean = sanitizeCardForCloud(card, uid);
  const path = `${subcollectionPath(uid, 'cards')}/${clean.id}`;
  const ref = doc(db, 'users', uid, 'cards', clean.id);

  try {
    if (isEdit) {
      await updateDoc(ref, {
        name: clean.name,
        limit: clean.limit,
        closingDay: clean.closingDay,
        dueDay: clean.dueDay,
        color: clean.color,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCardFromCloud(uid: string, cardId: string): Promise<void> {
  const cleanId = sanitizeId(cardId, 'card');
  const path = `${subcollectionPath(uid, 'cards')}/${cleanId}`;
  try {
    await commitBatchOps([(b) => b.delete(doc(db, 'users', uid, 'cards', cleanId))], OperationType.DELETE, path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCategoryToCloud(uid: string, category: Category, isEdit: boolean): Promise<void> {
  const clean = sanitizeCategoryForCloud(category, uid);
  const path = `${subcollectionPath(uid, 'categories')}/${clean.id}`;
  const ref = doc(db, 'users', uid, 'categories', clean.id);

  try {
    if (isEdit) {
      await updateDoc(ref, {
        name: clean.name,
        type: clean.type,
        icon: clean.icon,
        color: clean.color,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategoryFromCloud(uid: string, categoryId: string): Promise<void> {
  const cleanId = sanitizeId(categoryId, 'cat');
  const path = `${subcollectionPath(uid, 'categories')}/${cleanId}`;
  try {
    await commitBatchOps([(b) => b.delete(doc(db, 'users', uid, 'categories', cleanId))], OperationType.DELETE, path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createTransactionsInCloud(uid: string, txs: Transaction[]): Promise<void> {
  const path = subcollectionPath(uid, 'transactions');
  const ops = txs.map((tx) => {
    const clean = sanitizeTransactionForCloud(tx, uid);
    const ref = doc(db, 'users', uid, 'transactions', clean.id);
    return (batch: ReturnType<typeof writeBatch>) =>
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
  });

  if (ops.length > 0) {
    await commitBatchOps(ops, OperationType.CREATE, path);
  }
}

export async function updateTransactionInCloud(uid: string, tx: Transaction): Promise<void> {
  const clean = sanitizeTransactionForCloud(tx, uid);
  const path = `${subcollectionPath(uid, 'transactions')}/${clean.id}`;
  const ref = doc(db, 'users', uid, 'transactions', clean.id);

  try {
    await updateDoc(ref, {
      type: clean.type,
      description: clean.description,
      amount: clean.amount,
      date: clean.date,
      categoryId: clean.categoryId,
      targetType: clean.targetType,
      targetId: clean.targetId,
      status: clean.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTransactionsBatchInCloud(uid: string, txs: Transaction[]): Promise<void> {
  const path = subcollectionPath(uid, 'transactions');
  const ops = txs.map((tx) => {
    const clean = sanitizeTransactionForCloud(tx, uid);
    const ref = doc(db, 'users', uid, 'transactions', clean.id);
    return (batch: ReturnType<typeof writeBatch>) =>
      batch.update(ref, {
        type: clean.type,
        description: clean.description,
        amount: clean.amount,
        date: clean.date,
        categoryId: clean.categoryId,
        targetType: clean.targetType,
        targetId: clean.targetId,
        status: clean.status,
        updatedAt: serverTimestamp(),
      });
  });

  if (ops.length > 0) {
    await commitBatchOps(ops, OperationType.UPDATE, path);
  }
}

export async function updateTransferPairInCloud(uid: string, transferLegs: Transaction[]): Promise<void> {
  const path = subcollectionPath(uid, 'transactions');
  const ops = transferLegs.map((tx) => {
    const clean = sanitizeTransactionForCloud(tx, uid);
    const ref = doc(db, 'users', uid, 'transactions', clean.id);
    return (batch: ReturnType<typeof writeBatch>) =>
      batch.update(ref, {
        description: clean.description,
        amount: clean.amount,
        date: clean.date,
        targetId: clean.targetId,
        transferPeerAccountId: clean.transferPeerAccountId,
        updatedAt: serverTimestamp(),
      });
  });

  if (ops.length > 0) {
    await commitBatchOps(ops, OperationType.UPDATE, path);
  }
}

export async function patchTransactionStatusInCloud(
  uid: string,
  txId: string,
  patch: {
    status: 'paid' | 'pending';
    targetType?: 'account' | 'card';
    targetId?: string;
    date?: string;
  }
): Promise<void> {
  const cleanId = sanitizeId(txId, 'tx');
  const path = `${subcollectionPath(uid, 'transactions')}/${cleanId}`;
  const ref = doc(db, 'users', uid, 'transactions', cleanId);

  const payload: Record<string, unknown> = {
    status: patch.status,
    updatedAt: serverTimestamp(),
  };
  if (patch.targetType) payload.targetType = patch.targetType;
  if (patch.targetId) payload.targetId = sanitizeId(patch.targetId, 'acc');
  if (patch.date) payload.date = patch.date;

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function patchBatchTransactionsPaidInCloud(
  uid: string,
  txIds: string[],
  accountId: string,
  paymentDate: string
): Promise<void> {
  const path = subcollectionPath(uid, 'transactions');
  const cleanAccountId = sanitizeId(accountId, 'acc');
  const ops = txIds.map((txId) => {
    const cleanId = sanitizeId(txId, 'tx');
    const ref = doc(db, 'users', uid, 'transactions', cleanId);
    return (batch: ReturnType<typeof writeBatch>) =>
      batch.update(ref, {
        status: 'paid',
        targetType: 'account',
        targetId: cleanAccountId,
        date: paymentDate,
        updatedAt: serverTimestamp(),
      });
  });

  if (ops.length > 0) {
    await commitBatchOps(ops, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionsInCloud(uid: string, txIds: string[]): Promise<void> {
  const path = subcollectionPath(uid, 'transactions');
  const ops = txIds.map((id) => {
    const cleanId = sanitizeId(id, 'tx');
    const ref = doc(db, 'users', uid, 'transactions', cleanId);
    return (batch: ReturnType<typeof writeBatch>) => batch.delete(ref);
  });

  if (ops.length > 0) {
    await commitBatchOps(ops, OperationType.DELETE, path);
  }
}

export async function convertLegacyCardTxsToPayablesInCloud(
  uid: string,
  oldIdsToDelete: string[],
  newTxsToCreate: Transaction[]
): Promise<void> {
  const path = subcollectionPath(uid, 'transactions');
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  oldIdsToDelete.forEach((id) => {
    const cleanId = sanitizeId(id, 'tx');
    const ref = doc(db, 'users', uid, 'transactions', cleanId);
    ops.push((batch) => batch.delete(ref));
  });

  newTxsToCreate.forEach((tx) => {
    const clean = sanitizeTransactionForCloud(tx, uid);
    const ref = doc(db, 'users', uid, 'transactions', clean.id);
    ops.push((batch) =>
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  if (ops.length > 0) {
    await commitBatchOps(ops, OperationType.WRITE, path);
  }
}

async function deleteAllDocsInSubcollections(
  uid: string,
  subs: Array<'accounts' | 'cards' | 'categories' | 'transactions'>
): Promise<void> {
  const refsToDelete: DocumentReference[] = [];

  for (const sub of subs) {
    const path = subcollectionPath(uid, sub);
    try {
      const q = query(collection(db, 'users', uid, sub), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      snap.docs.forEach((d) => refsToDelete.push(d.ref));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  if (refsToDelete.length > 0) {
    const ops = refsToDelete.map((ref) => (batch: ReturnType<typeof writeBatch>) => batch.delete(ref));
    await commitBatchOps(ops, OperationType.DELETE, userPath(uid));
  }
}

export async function clearSeedInCloud(uid: string, defaultAccount: Account): Promise<void> {
  await deleteAllDocsInSubcollections(uid, ['accounts', 'cards', 'transactions']);

  const cleanAcc = sanitizeAccountForCloud(defaultAccount, uid);
  const accPath = `${subcollectionPath(uid, 'accounts')}/${cleanAcc.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'accounts', cleanAcc.id), {
      ...cleanAcc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, accPath);
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      isSeedData: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath(uid));
  }
}

export async function replaceWorkspaceInCloud(
  uid: string,
  nextState: AppState,
  isSeedData: boolean
): Promise<void> {
  await deleteAllDocsInSubcollections(uid, ['accounts', 'cards', 'categories', 'transactions']);
  await writeFullWorkspaceCollections(uid, nextState, true);

  try {
    await updateDoc(doc(db, 'users', uid), {
      isSeedData,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath(uid));
  }
}

function mapDocToAttachmentMeta(
  data: Record<string, unknown>,
  docId: string
): PayableAttachmentMeta {
  const createdAtRaw = data.createdAt as { toMillis?: () => number } | undefined;
  const createdAtMs =
    createdAtRaw && typeof createdAtRaw.toMillis === 'function' ? createdAtRaw.toMillis() : Date.now();

  return {
    id: String(data.id || docId),
    transactionId: String(data.transactionId || ''),
    kind: data.kind === 'receipt' ? 'receipt' : 'bill',
    fileName: String(data.fileName || 'anexo'),
    mimeType: String(data.mimeType || 'application/pdf'),
    sizeBytes: Number(data.sizeBytes) || 0,
    chunkCount: Number(data.chunkCount) || 1,
    createdAtMs,
  };
}

export function subscribeUserAttachments(
  uid: string,
  onAttachments: (items: PayableAttachmentMeta[]) => void
): () => void {
  const attQuery = query(collection(db, 'users', uid, 'attachments'), where('ownerId', '==', uid));
  return onSnapshot(
    attQuery,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToAttachmentMeta(d.data(), d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onAttachments(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, subcollectionPath(uid, 'attachments'));
    }
  );
}

export async function uploadAttachmentToCloud(
  uid: string,
  transactionId: string,
  draft: PreparedAttachmentDraft
): Promise<string> {
  const attachmentId = sanitizeId(generateId('att'), 'att');
  const cleanMeta = sanitizeAttachmentMetaForCloud(
    {
      id: attachmentId,
      transactionId,
      kind: draft.kind,
      fileName: draft.fileName,
      mimeType: draft.mimeType,
      sizeBytes: draft.sizeBytes,
      chunkCount: draft.chunks.length,
    },
    uid
  );

  const metaRef = doc(db, 'users', uid, 'attachments', cleanMeta.id);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  ops.push((batch) =>
    batch.set(metaRef, {
      ...cleanMeta,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  draft.chunks.forEach((chunkData, index) => {
    const chunkId = `chunk_${String(index).padStart(2, '0')}`;
    const cleanChunk = sanitizeAttachmentChunkForCloud(
      {
        id: chunkId,
        attachmentId: cleanMeta.id,
        index,
        data: chunkData,
      },
      uid
    );
    const chunkRef = doc(db, 'users', uid, 'attachments', cleanMeta.id, 'chunks', cleanChunk.id);
    ops.push((batch) =>
      batch.set(chunkRef, {
        ...cleanChunk,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  await commitBatchOps(ops, OperationType.CREATE, `${subcollectionPath(uid, 'attachments')}/${cleanMeta.id}`);
  return cleanMeta.id;
}

export async function fetchAttachmentChunksFromCloud(
  uid: string,
  attachmentId: string
): Promise<string[]> {
  const cleanId = sanitizeId(attachmentId, 'att');
  const path = `${subcollectionPath(uid, 'attachments')}/${cleanId}/chunks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'attachments', cleanId, 'chunks'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          index: Number(data.index) || 0,
          data: String(data.data || ''),
        };
      })
      .sort((a, b) => a.index - b.index)
      .map((item) => item.data);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAttachmentFromCloud(uid: string, attachmentId: string): Promise<void> {
  const cleanId = sanitizeId(attachmentId, 'att');
  const path = `${subcollectionPath(uid, 'attachments')}/${cleanId}`;
  const chunkRefs: DocumentReference[] = [];

  try {
    const q = query(
      collection(db, 'users', uid, 'attachments', cleanId, 'chunks'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    snap.docs.forEach((d) => chunkRefs.push(d.ref));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${path}/chunks`);
  }

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = chunkRefs.map(
    (ref) => (batch) => batch.delete(ref)
  );
  ops.push((batch) => batch.delete(doc(db, 'users', uid, 'attachments', cleanId)));
  await commitBatchOps(ops, OperationType.DELETE, path);
}

export async function deleteAttachmentsByTransactionIds(
  uid: string,
  attachments: PayableAttachmentMeta[],
  txIds: string[]
): Promise<void> {
  if (txIds.length === 0) return;
  const idSet = new Set(txIds);
  const matching = attachments.filter((att) => idSet.has(att.transactionId));
  for (const att of matching) {
    await deleteAttachmentFromCloud(uid, att.id);
  }
}

function toCreatedMs(raw: unknown): number {
  const ts = raw as { toMillis?: () => number } | undefined;
  return ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now();
}

function mapDocToCompany(data: Record<string, unknown>, docId: string): CompanyRecord {
  return {
    id: String(data.id || docId),
    name: String(data.name || ''),
    ownerUid: String(data.ownerUid || ''),
    adminEmail: String(data.adminEmail || ''),
    adminName: String(data.adminName || ''),
    status: data.status === 'suspended' ? 'suspended' : 'active',
    workspaceUid: String(data.workspaceUid || docId),
    createdBy: String(data.createdBy || ''),
    createdAtMs: toCreatedMs(data.createdAt),
  };
}

function mapDocToAuthorizedEmail(
  data: Record<string, unknown>,
  docId: string
): AuthorizedEmailRecord {
  return {
    id: String(data.id || docId),
    email: String(data.email || ''),
    name: String(data.name || ''),
    companyId: String(data.companyId || ''),
    role: data.role === 'admin' ? 'admin' : 'secondary',
    status: data.status === 'suspended' ? 'suspended' : 'active',
    createdAtMs: toCreatedMs(data.createdAt),
  };
}

function mapDocToPlatformAdmin(data: Record<string, unknown>, docId: string): PlatformAdminRecord {
  return {
    id: String(data.id || docId),
    email: String(data.email || ''),
    name: String(data.name || ''),
    addedBy: String(data.addedBy || ''),
    createdAtMs: toCreatedMs(data.createdAt),
  };
}

export async function checkIsDelegatedMaster(email: string): Promise<boolean> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return false;
  if ((BOOTSTRAP_MASTER_EMAILS as readonly string[]).includes(cleanEmail)) return true;

  const adminId = emailToDocId(cleanEmail);
  const path = `platform_admins/${adminId}`;
  try {
    const snap = await getDoc(doc(db, 'platform_admins', adminId));
    return snap.exists() && normalizeEmail(String(snap.data()?.email || '')) === cleanEmail;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface ResolvedUserAccess {
  workspaceUid: string;
  companyName: string | null;
  role: WorkspaceAccessRole | 'master';
  suspended: boolean;
  suspendedReason?: string;
}

export async function resolveClientAccessAndOnboard(params: {
  uid: string;
  email: string;
  displayName: string;
  isMaster: boolean;
}): Promise<ResolvedUserAccess> {
  const cleanEmail = normalizeEmail(params.email);
  if (params.isMaster) {
    return {
      workspaceUid: params.uid,
      companyName: null,
      role: 'master',
      suspended: false,
    };
  }

  const emailId = emailToDocId(cleanEmail);
  const emailRef = doc(db, 'authorized_emails', emailId);
  let emailSnap;
  try {
    emailSnap = await getDoc(emailRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `authorized_emails/${emailId}`);
  }

  if (emailSnap.exists()) {
    const entry = mapDocToAuthorizedEmail(emailSnap.data(), emailSnap.id);
    if (entry.status === 'suspended') {
      return {
        workspaceUid: params.uid,
        companyName: null,
        role: entry.role,
        suspended: true,
        suspendedReason: 'Seu acesso a esta plataforma foi suspenso pelo administrador.',
      };
    }

    if (entry.companyId) {
      const compRef = doc(db, 'companies', entry.companyId);
      let compSnap;
      try {
        compSnap = await getDoc(compRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `companies/${entry.companyId}`);
      }

      if (compSnap.exists()) {
        const company = mapDocToCompany(compSnap.data(), compSnap.id);
        if (company.status === 'suspended') {
          return {
            workspaceUid: company.workspaceUid,
            companyName: company.name,
            role: entry.role,
            suspended: true,
            suspendedReason: `O ambiente "${company.name}" está temporariamente suspenso.`,
          };
        }
        return {
          workspaceUid: company.workspaceUid,
          companyName: company.name,
          role: entry.role,
          suspended: false,
        };
      }
    }

    return {
      workspaceUid: params.uid,
      companyName: null,
      role: entry.role,
      suspended: false,
    };
  }

  // First login for a brand-new Gmail client: auto-create isolated company + admin link
  const fallbackName = cleanEmail.split('@')[0] || 'Cliente';
  const shortName = (params.displayName || fallbackName).trim();
  const compId = sanitizeId(params.uid, 'comp');
  const cleanCompany = sanitizeCompanyForCloud({
    id: compId,
    name: `Ambiente de ${shortName}`,
    ownerUid: params.uid,
    adminEmail: cleanEmail,
    adminName: shortName,
    status: 'active',
    workspaceUid: params.uid,
    createdBy: params.uid,
  });

  const cleanEmailEntry = sanitizeAuthorizedEmailForCloud({
    id: emailId,
    email: cleanEmail,
    name: shortName,
    companyId: cleanCompany.id,
    role: 'admin',
    status: 'active',
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'companies', cleanCompany.id), {
      ...cleanCompany,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'authorized_emails', cleanEmailEntry.id), {
      ...cleanEmailEntry,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `companies/${cleanCompany.id}`);
  }

  return {
    workspaceUid: params.uid,
    companyName: cleanCompany.name,
    role: 'admin',
    suspended: false,
  };
}

export function subscribeCompanies(onData: (items: CompanyRecord[]) => void): () => void {
  const q = query(collection(db, 'companies'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToCompany(d.data(), d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'companies');
    }
  );
}

export function subscribeAuthorizedEmails(
  onData: (items: AuthorizedEmailRecord[]) => void
): () => void {
  const q = query(collection(db, 'authorized_emails'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToAuthorizedEmail(d.data(), d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'authorized_emails');
    }
  );
}

export function subscribePlatformAdmins(
  onData: (items: PlatformAdminRecord[]) => void
): () => void {
  const q = query(collection(db, 'platform_admins'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToPlatformAdmin(d.data(), d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'platform_admins');
    }
  );
}

export async function createCompanyWithWorkspace(params: {
  name: string;
  adminEmail: string;
  adminName: string;
  createdByUid: string;
}): Promise<CompanyRecord> {
  const companyId = sanitizeId(generateId('comp'), 'comp');
  const cleanCompany = sanitizeCompanyForCloud({
    id: companyId,
    name: params.name,
    ownerUid: '',
    adminEmail: params.adminEmail,
    adminName: params.adminName,
    status: 'active',
    workspaceUid: companyId,
    createdBy: params.createdByUid,
  });

  try {
    await setDoc(doc(db, 'companies', cleanCompany.id), {
      ...cleanCompany,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `companies/${cleanCompany.id}`);
  }

  // Initialize isolated financial workspace for this company
  await initializeUserWorkspaceIfNeeded(cleanCompany.workspaceUid, null);

  if (cleanCompany.adminEmail) {
    await upsertAuthorizedEmail({
      email: cleanCompany.adminEmail,
      name: cleanCompany.adminName || cleanCompany.name,
      companyId: cleanCompany.id,
      role: 'admin',
    });
  }

  return {
    ...cleanCompany,
    createdAtMs: Date.now(),
  };
}

export async function toggleCompanyStatus(
  companyId: string,
  nextStatus: 'active' | 'suspended'
): Promise<void> {
  const cleanId = sanitizeId(companyId, 'comp');
  try {
    await updateDoc(doc(db, 'companies', cleanId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `companies/${cleanId}`);
  }
}

export async function deleteCompanyRecord(companyId: string): Promise<void> {
  const cleanId = sanitizeId(companyId, 'comp');
  try {
    await deleteDoc(doc(db, 'companies', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `companies/${cleanId}`);
  }
}

export async function upsertAuthorizedEmail(params: {
  email: string;
  name: string;
  companyId: string;
  role: WorkspaceAccessRole;
}): Promise<void> {
  const cleanEmail = sanitizeEmailForCloud(params.email);
  const emailId = emailToDocId(cleanEmail);
  const cleanEntry = sanitizeAuthorizedEmailForCloud({
    id: emailId,
    email: cleanEmail,
    name: params.name,
    companyId: params.companyId,
    role: params.role,
    status: 'active',
  });

  const ref = doc(db, 'authorized_emails', cleanEntry.id);
  const path = `authorized_emails/${cleanEntry.id}`;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: cleanEntry.name,
        companyId: cleanEntry.companyId,
        role: cleanEntry.role,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...cleanEntry,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleAuthorizedEmailStatus(
  emailId: string,
  nextStatus: 'active' | 'suspended'
): Promise<void> {
  const cleanId = sanitizeId(emailId, 'email');
  try {
    await updateDoc(doc(db, 'authorized_emails', cleanId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `authorized_emails/${cleanId}`);
  }
}

export async function deleteAuthorizedEmail(emailId: string): Promise<void> {
  const cleanId = sanitizeId(emailId, 'email');
  try {
    await deleteDoc(doc(db, 'authorized_emails', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `authorized_emails/${cleanId}`);
  }
}

export async function addPlatformAdmin(params: {
  email: string;
  name: string;
  addedByEmail: string;
}): Promise<void> {
  const cleanEmail = sanitizeEmailForCloud(params.email);
  const adminId = emailToDocId(cleanEmail);
  const cleanAdmin = sanitizePlatformAdminForCloud({
    id: adminId,
    email: cleanEmail,
    name: params.name,
    addedBy: params.addedByEmail,
  });

  try {
    await setDoc(doc(db, 'platform_admins', cleanAdmin.id), {
      ...cleanAdmin,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `platform_admins/${cleanAdmin.id}`);
  }
}

export async function deletePlatformAdmin(adminId: string): Promise<void> {
  const cleanId = sanitizeId(adminId, 'adm');
  try {
    await deleteDoc(doc(db, 'platform_admins', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `platform_admins/${cleanId}`);
  }
}

