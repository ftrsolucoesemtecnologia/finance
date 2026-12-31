/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  auth,
  consumeGoogleRedirectResult,
  FIREBASE_PROJECT_ID,
  isAuthorizedUser,
  isMasterUser,
  logoutUser,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from './firebase';
import {
  Account,
  AppState,
  Category,
  ConfirmState,
  CreditCard,
  PayableAttachmentMeta,
  PreparedAttachmentDraft,
  TabName,
  ToastItem,
  Transaction,
} from './types';
import { getCardInvoiceAttachmentKey } from './utils/attachments';
import {
  CardInvoiceSummary,
  formatBRL,
  generateId,
  getCardInvoiceSettlementTag,
  getCardInvoiceSummaries,
  getTargetName,
  isCardInvoiceSettlementTx,
  loadInitialState,
  STORAGE_KEY,
  THEME_KEY,
} from './utils/finance';
import { createSeedData } from './utils/seedData';
import {
  clearSeedInCloud,
  createTransactionsInCloud,
  deleteAccountFromCloud,
  deleteAttachmentFromCloud,
  deleteAttachmentsByTransactionIds,
  deleteCardFromCloud,
  deleteCategoryFromCloud,
  deleteTransactionsInCloud,
  fetchAttachmentChunksFromCloud,
  initializeUserWorkspaceIfNeeded,
  patchTransactionStatusInCloud,
  replaceWorkspaceInCloud,
  saveAccountToCloud,
  saveCardToCloud,
  saveCategoryToCloud,
  subscribeUserAttachments,
  subscribeUserFinanceData,
  updateTransactionInCloud,
  updateTransactionsBatchInCloud,
  updateTransferPairInCloud,
  uploadAttachmentToCloud,
} from './services/firestoreSync';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { BrandLogo } from './components/BrandLogo';
import { Header } from './components/Header';
import { DashboardView } from './components/DashboardView';
import { TransactionsView } from './components/TransactionsView';
import { IncomeEntriesView } from './components/IncomeEntriesView';
import { PayablesView } from './components/PayablesView';
import { AccountsCardsView } from './components/AccountsCardsView';
import { TransfersView } from './components/TransfersView';
import { CategoriesView } from './components/CategoriesView';
import { ReportsView } from './components/ReportsView';
import { BackupView } from './components/BackupView';
import { AttachmentsModal, AttachmentsModalTarget } from './components/AttachmentsModal';
import {
  AccountModal,
  CardModal,
  CategoryModal,
  ConfirmModal,
  PayBillModal,
  PayCardInvoiceModal,
  PixZoomModal,
  ToastContainer,
  TransactionModal,
  TransactionModalConfig,
  TransactionSaveAction,
} from './components/Modals';

const EMPTY_APP_STATE: AppState = {
  isSeedData: false,
  accounts: [],
  cards: [],
  categories: [],
  transactions: [],
};

export default function App() {
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [currentTab, setCurrentTab] = useState<TabName>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const savedTheme = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    return savedTheme === 'dark' || (!savedTheme && prefersDark);
  });

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudReady, setCloudReady] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [, setFatalError] = useState<Error | null>(null);

  const [appState, setAppState] = useState<AppState>(EMPTY_APP_STATE);
  const [attachments, setAttachments] = useState<PayableAttachmentMeta[]>([]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  // Modals state
  const [txModalConfig, setTxModalConfig] = useState<TransactionModalConfig>({
    isOpen: false,
    txId: null,
  });
  const [payBillTx, setPayBillTx] = useState<Transaction | null>(null);
  const [payCardInvoice, setPayCardInvoice] = useState<CardInvoiceSummary | null>(null);
  const [attachmentsTarget, setAttachmentsTarget] = useState<AttachmentsModalTarget | null>(null);
  const [accountModalState, setAccountModalState] = useState<{ isOpen: boolean; account: Account | null }>({
    isOpen: false,
    account: null,
  });
  const [pixZoomAccount, setPixZoomAccount] = useState<Account | null>(null);
  const [cardModalState, setCardModalState] = useState<{ isOpen: boolean; card: CreditCard | null }>({
    isOpen: false,
    card: null,
  });
  const [categoryModalState, setCategoryModalState] = useState<{ isOpen: boolean; category: Category | null }>({
    isOpen: false,
    category: null,
  });

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const surfaceFatalError = useCallback((err: unknown) => {
    const wrapped = err instanceof Error ? err : new Error(String(err));
    setFatalError(() => {
      throw wrapped;
    });
  }, []);

  const showConfirm = useCallback((title: string, message: string): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({ title, message, resolve });
    });
  }, []);

  const handleConfirmResult = (ok: boolean) => {
    if (confirmState) {
      confirmState.resolve(ok);
      setConfirmState(null);
    }
  };

  // Sync theme to <html> element
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  // Listen to Firebase Auth state & complete redirect sign-in if returning from Google
  useEffect(() => {
    void consumeGoogleRedirectResult()
      .then((redirectUser) => {
        if (redirectUser && !isAuthorizedUser(redirectUser)) {
          void logoutUser();
          setAuthErrorCode('auth/unauthorized-email');
          setAuthError('Acesso negado: utilize uma conta Google com e-mail verificado para entrar.');
        }
      })
      .catch((err: unknown) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code && code !== 'auth/no-current-user') {
          setAuthErrorCode(code);
          setAuthError(`Não foi possível concluir o login por redirecionamento (${code}).`);
        }
      });

    const unsub = onAuthStateChanged(auth, (user) => {
      if (user && !isAuthorizedUser(user)) {
        void logoutUser();
        setCurrentUser(null);
        setCloudReady(false);
        setAppState(EMPTY_APP_STATE);
        setAttachments([]);
        setAuthErrorCode('auth/unauthorized-email');
        setAuthError('Acesso negado: utilize uma conta Google com e-mail verificado para entrar.');
        setAuthReady(true);
        return;
      }
      setCurrentUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudReady(false);
        setAppState(EMPTY_APP_STATE);
        setAttachments([]);
      }
    });
    return () => unsub();
  }, []);

  // Initialize workspace & attach real-time Firestore listeners once signed in
  useEffect(() => {
    if (!authReady || !currentUser || !isAuthorizedUser(currentUser)) return;

    let cancelled = false;
    let unsubListeners: (() => void) | null = null;
    let unsubAttachments: (() => void) | null = null;

    const setupCloudWorkspace = async () => {
      try {
        const localFallback = loadInitialState();
        const migratedLocal = await initializeUserWorkspaceIfNeeded(currentUser.uid, localFallback);

        if (cancelled) return;

        if (localFallback) {
          try {
            localStorage.removeItem(STORAGE_KEY);
          } catch {
            // ignore storage errors
          }
        }

        if (migratedLocal && !localFallback?.isSeedData) {
          showToast('Seus lançamentos locais foram migrados para a nuvem!');
        }

        let loadedUser = false;
        let loadedAcc = false;
        let loadedCards = false;
        let loadedCats = false;
        let loadedTxs = false;

        const checkReady = () => {
          if (!cancelled && loadedUser && loadedAcc && loadedCards && loadedCats && loadedTxs) {
            setCloudReady(true);
          }
        };

        unsubListeners = subscribeUserFinanceData(currentUser.uid, {
          onWorkspaceFlags: (isSeedData) => {
            loadedUser = true;
            setAppState((prev) => ({ ...prev, isSeedData }));
            checkReady();
          },
          onAccounts: (accounts) => {
            loadedAcc = true;
            setAppState((prev) => ({ ...prev, accounts }));
            checkReady();
          },
          onCards: (cards) => {
            loadedCards = true;
            setAppState((prev) => ({ ...prev, cards }));
            checkReady();
          },
          onCategories: (categories) => {
            loadedCats = true;
            setAppState((prev) => ({ ...prev, categories }));
            checkReady();
          },
          onTransactions: (transactions) => {
            loadedTxs = true;
            setAppState((prev) => ({ ...prev, transactions }));
            checkReady();
          },
        });

        unsubAttachments = subscribeUserAttachments(currentUser.uid, (items) => {
          if (!cancelled) {
            setAttachments(items);
          }
        });
      } catch (err) {
        if (!cancelled) {
          surfaceFatalError(err);
        }
      }
    };

    void setupCloudWorkspace();

    return () => {
      cancelled = true;
      if (unsubListeners) {
        unsubListeners();
      }
      if (unsubAttachments) {
        unsubAttachments();
      }
    };
  }, [authReady, currentUser, showToast, surfaceFatalError]);

  const mapAuthError = (err: unknown): { code: string; message: string } => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err || '');
    console.error('Google Sign-In error:', code, msg);

    if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
      return {
        code: 'auth/popup-closed-by-user',
        message: 'A janela de login foi fechada antes de concluir. Tente novamente ou use o login por redirecionamento.',
      };
    }
    if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
      return {
        code: 'auth/popup-blocked',
        message: 'O navegador bloqueou a janela de login. Permita pop-ups para este site ou use o login por redirecionamento.',
      };
    }
    if (code === 'auth/cancelled-popup-request') {
      return {
        code: 'auth/cancelled-popup-request',
        message: 'Outra tentativa de login já está aberta. Feche as janelas extras e tente novamente.',
      };
    }
    if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
      return {
        code: 'auth/unauthorized-domain',
        message: `O domínio atual ainda não está autorizado no Firebase Authentication (projeto ${FIREBASE_PROJECT_ID}). Adicione o domínio abaixo em Authentication → Configurações → Domínios autorizados.`,
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        code: 'auth/operation-not-allowed',
        message: 'O login com Google está desativado nas configurações de Authentication do projeto Firebase.',
      };
    }
    if (code === 'auth/network-request-failed') {
      return {
        code: 'auth/network-request-failed',
        message: 'Falha de conexão com o servidor de autenticação. Verifique sua internet e tente novamente.',
      };
    }
    if (code === 'auth/invalid-api-key' || code === 'auth/app-not-authorized') {
      return {
        code,
        message: `Configuração do Firebase inválida ou app não autorizado (${code}).`,
      };
    }
    return {
      code: code || 'auth/unknown',
      message: `Não foi possível entrar com sua conta Google${code ? ` (${code})` : ''}. Tente novamente.`,
    };
  };

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      const user = await signInWithGoogle();
      if (!isAuthorizedUser(user)) {
        await logoutUser();
        setAuthErrorCode('auth/unauthorized-email');
        setAuthError('Acesso negado: utilize uma conta Google com e-mail verificado para entrar.');
      }
    } catch (err) {
      const mapped = mapAuthError(err);
      setAuthErrorCode(mapped.code);
      setAuthError(mapped.message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      const mapped = mapAuthError(err);
      setAuthErrorCode(mapped.code);
      setAuthError(mapped.message);
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    const ok = await showConfirm(
      'Sair da Conta',
      'Seus dados estão salvos com segurança na nuvem. Deseja desconectar deste aparelho?'
    );
    if (!ok) return;
    await logoutUser();
  };

  const handleSelectTab = (tab: TabName) => {
    setCurrentTab(tab);
    setIsMobileSidebarOpen(false);
  };

  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  // Seed actions
  const handleClearSeed = async () => {
    if (!currentUser) return;
    const ok = await showConfirm(
      'Limpar Dados de Exemplo',
      'Isso apagará todas as transações, contas e cartões fictícios para você começar do zero (mantendo apenas as categorias padrão). Continuar?'
    );
    if (!ok) return;

    try {
      await clearSeedInCloud(currentUser.uid, {
        id: generateId('acc'),
        name: 'Conta Principal',
        type: 'Conta Corrente',
        initialBalance: 0,
        pixKey: '',
        color: '#0284c7',
      });
      showToast('Dados de exemplo removidos! Sistema pronto para uso.');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleRestoreSeed = async () => {
    if (!currentUser) return;
    const seeded = createSeedData();
    try {
      await replaceWorkspaceInCloud(currentUser.uid, seeded, true);
      showToast('Dados de exemplo carregados!');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  // Transaction actions
  const handleToggleTransactionStatus = async (txId: string) => {
    if (!currentUser) return;
    const target = appState.transactions.find((t) => t.id === txId);
    if (!target || target.isTransfer) return;
    const nextStatus = target.status === 'paid' ? 'pending' : 'paid';
    try {
      await patchTransactionStatusInCloud(currentUser.uid, txId, { status: nextStatus });
      showToast(`Status alterado para ${nextStatus === 'paid' ? 'Pago/Recebido' : 'Pendente'}.`, 'info');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleDeleteTransaction = async (txId: string) => {
    if (!currentUser) return;
    const targetTx = appState.transactions.find((t) => t.id === txId);
    if (!targetTx) return;

    try {
      if (targetTx.isTransfer && targetTx.transferGroupId) {
        const ok = await showConfirm(
          'Excluir Transferência',
          'Deseja excluir esta transferência? O lançamento será removido tanto da conta de origem quanto da conta de destino.'
        );
        if (!ok) return;
        const idsToDelete = appState.transactions
          .filter((t) => t.transferGroupId === targetTx.transferGroupId)
          .map((t) => t.id);
        await deleteTransactionsInCloud(currentUser.uid, idsToDelete);
      } else if (targetTx.isInstallmentParent && targetTx.installmentGroupId) {
        const linkedTxs = appState.transactions.filter(
          (t) => t.installmentGroupId === targetTx.installmentGroupId
        );
        const isSingleCardPurchase = linkedTxs.length <= 2 && !targetTx.description.includes('x no cartão');
        const ok = await showConfirm(
          isSingleCardPurchase ? 'Excluir Lançamento no Cartão' : 'Excluir Compra Parcelada',
          isSingleCardPurchase
            ? 'Deseja excluir este lançamento em Gastos do dia e o lançamento vinculado em Contas a Pagar?'
            : 'Deseja excluir este lançamento e todas as parcelas vinculadas a ele em Contas a Pagar?'
        );
        if (!ok) return;
        const idsToDelete = linkedTxs.map((t) => t.id);
        await deleteTransactionsInCloud(currentUser.uid, idsToDelete);
        await deleteAttachmentsByTransactionIds(currentUser.uid, attachments, idsToDelete);
      } else {
        const ok = await showConfirm('Excluir Lançamento', 'Deseja realmente excluir este lançamento permanentemente?');
        if (!ok) return;
        await deleteTransactionsInCloud(currentUser.uid, [txId]);
        await deleteAttachmentsByTransactionIds(currentUser.uid, attachments, [txId]);
      }
      showToast('Lançamento excluído.');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleDeleteAllOpenPayables = async () => {
    if (!currentUser) return;
    const openPayables = appState.transactions.filter(
      (tx) =>
        tx.type === 'expense' &&
        !tx.isTransfer &&
        tx.targetType !== 'card' &&
        !isCardInvoiceSettlementTx(tx) &&
        tx.status === 'pending'
    );
    if (openPayables.length === 0) {
      showToast('Não há contas a pagar em aberto para excluir.', 'info');
      return;
    }

    const ok = await showConfirm(
      'Excluir Todas as Contas em Aberto',
      `Tem certeza que deseja excluir permanentemente todas as ${openPayables.length} conta(s) a pagar em aberto? As contas já pagas serão mantidas.`
    );
    if (!ok) return;

    try {
      const openIds = openPayables.map((tx) => tx.id);
      await deleteTransactionsInCloud(currentUser.uid, openIds);
      await deleteAttachmentsByTransactionIds(currentUser.uid, attachments, openIds);
      showToast(`${openPayables.length} conta(s) em aberto excluída(s) com sucesso!`);
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleOpenPayBill = (txId: string) => {
    const tx = appState.transactions.find((t) => t.id === txId);
    if (!tx) return;
    if (appState.accounts.length === 0) {
      showToast('Cadastre pelo menos uma conta bancária antes de realizar a baixa.', 'error');
      return;
    }
    setPayBillTx(tx);
  };

  const handleConfirmPayBill = async (
    txId: string,
    accountId: string,
    paymentDate: string,
    receiptDraft?: PreparedAttachmentDraft | null
  ) => {
    if (!currentUser) return;
    const acc = appState.accounts.find((a) => a.id === accountId);
    if (!acc) {
      showToast('Selecione uma conta válida para o pagamento.', 'error');
      return;
    }
    const existing = appState.transactions.find((t) => t.id === txId);
    if (!existing) return;

    try {
      await patchTransactionStatusInCloud(currentUser.uid, txId, {
        status: 'paid',
        targetType: 'account',
        targetId: acc.id,
        date: paymentDate || existing.date,
      });
      if (receiptDraft) {
        await uploadAttachmentToCloud(currentUser.uid, txId, receiptDraft);
      }
      setPayBillTx(null);
      showToast(
        receiptDraft
          ? `Baixa realizada via ${acc.name} com comprovante anexado!`
          : `Baixa realizada! Pago via ${acc.name}.`
      );
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleReversePayment = async (txId: string) => {
    if (!currentUser) return;
    const tx = appState.transactions.find((t) => t.id === txId);
    if (!tx) return;

    const sourceName = getTargetName(tx, appState.accounts, appState.cards);
    const ok = await showConfirm(
      'Estornar Pagamento',
      `Deseja estornar "${tx.description}" (${formatBRL(tx.amount)})? A conta voltará para "Pendente" e o valor será devolvido ao saldo de ${sourceName}.`
    );
    if (!ok) return;

    try {
      await patchTransactionStatusInCloud(currentUser.uid, txId, { status: 'pending' });
      showToast(`Pagamento de "${tx.description}" estornado com sucesso!`, 'info');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleOpenPayCardInvoice = (invoice: CardInvoiceSummary) => {
    if (appState.accounts.length === 0) {
      showToast('Cadastre pelo menos uma conta bancária antes de realizar a baixa.', 'error');
      return;
    }
    setPayCardInvoice(invoice);
  };

  const handleConfirmPayCardInvoice = async (
    invoice: CardInvoiceSummary,
    accountId: string,
    paymentDate: string,
    receiptDraft?: PreparedAttachmentDraft | null
  ) => {
    if (!currentUser) return;
    const acc = appState.accounts.find((a) => a.id === accountId);
    if (!acc) {
      showToast('Selecione uma conta válida para o pagamento.', 'error');
      return;
    }

    const amountToPay = Number(
      (invoice.remainingAmount > 0 ? invoice.remainingAmount : invoice.grossTotal).toFixed(2)
    );
    if (amountToPay <= 0) {
      showToast('Esta fatura já está totalmente quitada.', 'info');
      setPayCardInvoice(null);
      return;
    }

    const settlementTx: Transaction = {
      id: generateId('tx_inv'),
      type: 'expense',
      description: `Fatura Cartão de Crédito ${invoice.card.name} (${invoice.monthLabel})`,
      amount: amountToPay,
      date: paymentDate || new Date().toISOString().slice(0, 10),
      categoryId: '',
      targetType: 'account',
      targetId: acc.id,
      status: 'paid',
      recurrenceTag: getCardInvoiceSettlementTag(invoice.card.id, invoice.year, invoice.month),
      isInstallmentParent: true,
    };

    try {
      await createTransactionsInCloud(currentUser.uid, [settlementTx]);
      if (receiptDraft) {
        const invAttKey = getCardInvoiceAttachmentKey(invoice.card.id, invoice.year, invoice.month);
        await uploadAttachmentToCloud(currentUser.uid, invAttKey, receiptDraft);
      }
      setPayCardInvoice(null);
      showToast(
        receiptDraft
          ? `Fatura ${invoice.card.name} (${invoice.monthLabel}) paga via ${acc.name} com comprovante anexado!`
          : `Fatura do cartão ${invoice.card.name} (${invoice.monthLabel}) paga via ${acc.name}!`
      );
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleReverseCardInvoice = async (invoice: CardInvoiceSummary) => {
    if (!currentUser) return;
    if (invoice.settlementTxs.length === 0) return;

    const ok = await showConfirm(
      'Estornar Pagamento de Fatura',
      `Deseja estornar o pagamento de ${formatBRL(invoice.settledAmount)} da fatura "${invoice.card.name} (${invoice.monthLabel})"? A fatura voltará para "Pendente" e o valor retornará ao saldo da conta pagadora.`
    );
    if (!ok) return;

    try {
      await deleteTransactionsInCloud(
        currentUser.uid,
        invoice.settlementTxs.map((t) => t.id)
      );
      showToast(`Pagamento da fatura ${invoice.card.name} (${invoice.monthLabel}) estornado!`, 'info');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleSaveTransactions = async (
    action: TransactionSaveAction,
    savedDate: string,
    toastMsg: string,
    draftAttachments?: PreparedAttachmentDraft[]
  ) => {
    if (!currentUser) return;
    try {
      let attachmentTargetTxId = '';
      if (action.kind === 'create') {
        await createTransactionsInCloud(currentUser.uid, action.items);
        attachmentTargetTxId = action.items[0]?.id || '';
      } else if (action.kind === 'update') {
        await updateTransactionInCloud(currentUser.uid, action.item);
        attachmentTargetTxId = action.item.id;
      } else if (action.kind === 'update-batch') {
        await updateTransactionsBatchInCloud(currentUser.uid, action.items);
        attachmentTargetTxId = action.items[0]?.id || '';
      } else if (action.kind === 'update-transfer') {
        await updateTransferPairInCloud(currentUser.uid, action.items);
      }

      if (attachmentTargetTxId && draftAttachments && draftAttachments.length > 0) {
        for (const draft of draftAttachments) {
          await uploadAttachmentToCloud(currentUser.uid, attachmentTargetTxId, draft);
        }
      }

      const [savedY, savedM] = savedDate.split('-').map(Number);
      setSelectedYear(savedY);
      setSelectedMonth(savedM - 1);
      setTxModalConfig({ isOpen: false, txId: null });
      showToast(
        draftAttachments && draftAttachments.length > 0
          ? `${toastMsg} (${draftAttachments.length} anexo(s) salvo(s))`
          : toastMsg
      );
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleUploadAttachment = async (transactionId: string, draft: PreparedAttachmentDraft) => {
    if (!currentUser) return;
    try {
      await uploadAttachmentToCloud(currentUser.uid, transactionId, draft);
    } catch (err) {
      surfaceFatalError(err);
      throw err;
    }
  };

  const handleDeleteAttachment = async (attachment: PayableAttachmentMeta) => {
    if (!currentUser) return;
    const ok = await showConfirm(
      'Excluir Anexo',
      `Deseja excluir permanentemente o arquivo "${attachment.fileName}"?`
    );
    if (!ok) return;

    try {
      await deleteAttachmentFromCloud(currentUser.uid, attachment.id);
      showToast('Anexo removido.');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleFetchAttachmentChunks = async (attachmentId: string): Promise<string[]> => {
    if (!currentUser) return [];
    return fetchAttachmentChunksFromCloud(currentUser.uid, attachmentId);
  };

  // Account actions
  const handleSaveAccount = async (account: Account, isEdit: boolean) => {
    if (!currentUser) return;
    try {
      await saveAccountToCloud(currentUser.uid, account, isEdit);
      setAccountModalState({ isOpen: false, account: null });
      if (isEdit) {
        showToast(account.pixKey ? 'Conta atualizada com QR Code Pix!' : 'Conta atualizada!');
      } else {
        showToast(account.pixKey ? 'Conta criada com QR Code Pix gerado!' : 'Conta criada!');
      }
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleDeleteAccount = async (accId: string) => {
    if (!currentUser) return;
    const ok = await showConfirm(
      'Excluir Conta',
      'A conta será removida. Lançamentos vinculados permanecerão no histórico.'
    );
    if (!ok) return;
    try {
      await deleteAccountFromCloud(currentUser.uid, accId);
      showToast('Conta excluída.');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  // Card actions
  const handleSaveCard = async (card: CreditCard, isEdit: boolean) => {
    if (!currentUser) return;
    try {
      await saveCardToCloud(currentUser.uid, card, isEdit);
      setCardModalState({ isOpen: false, card: null });
      showToast(isEdit ? 'Cartão atualizado!' : 'Cartão adicionado!');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    if (!currentUser) return;
    const ok = await showConfirm('Excluir Cartão', 'Deseja remover este cartão de crédito?');
    if (!ok) return;
    try {
      await deleteCardFromCloud(currentUser.uid, cardId);
      showToast('Cartão excluído.');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  // Category actions
  const handleSaveCategory = async (category: Category, isEdit: boolean) => {
    if (!currentUser) return;
    try {
      await saveCategoryToCloud(currentUser.uid, category, isEdit);
      setCategoryModalState({ isOpen: false, category: null });
      showToast(isEdit ? 'Categoria atualizada!' : 'Categoria criada!');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (!currentUser) return;
    const ok = await showConfirm('Excluir Categoria', 'Deseja excluir esta categoria?');
    if (!ok) return;
    try {
      await deleteCategoryFromCloud(currentUser.uid, catId);
      showToast('Categoria excluída.');
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  const handleRestoreBackupState = async (newState: AppState) => {
    if (!currentUser) return;
    try {
      await replaceWorkspaceInCloud(currentUser.uid, newState, false);
    } catch (err) {
      surfaceFatalError(err);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 gap-4">
        <BrandLogo variant="icon" size="lg" />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <i className="fa-solid fa-spinner fa-spin text-brand-600 dark:text-brand-400"></i>
          <span>Carregando FTR Finance...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    const localData = loadInitialState();
    const hasLocalDataToMigrate = !!localData && !localData.isSeedData && localData.transactions.length > 0;
    return (
      <AuthScreen
        onSignIn={handleGoogleSignIn}
        onSignInRedirect={handleGoogleRedirectSignIn}
        isSigningIn={isSigningIn}
        errorMsg={authError}
        errorCode={authErrorCode}
        firebaseProjectId={FIREBASE_PROJECT_ID}
        hasLocalDataToMigrate={hasLocalDataToMigrate}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    );
  }

  if (!cloudReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 gap-4">
        <BrandLogo variant="icon" size="lg" />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <i className="fa-solid fa-cloud-arrow-down fa-bounce text-brand-600 dark:text-brand-400"></i>
          <span>Sincronizando seus dados na nuvem...</span>
        </div>
      </div>
    );
  }

  const nonCardPendingCount = appState.transactions.filter(
    (tx) =>
      tx.type === 'expense' &&
      !tx.isTransfer &&
      tx.targetType !== 'card' &&
      !isCardInvoiceSettlementTx(tx) &&
      tx.status === 'pending'
  ).length;
  const openCardInvoicesCount = getCardInvoiceSummaries(
    appState.cards,
    appState.transactions
  ).filter((inv) => !inv.isPaid).length;
  const pendingPayablesCount = nonCardPendingCount + openCardInvoicesCount;
  const isEmptyData = appState.transactions.length === 0 && appState.accounts.length === 0;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <Sidebar
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        pendingPayablesCount={pendingPayablesCount}
        isSeedData={appState.isSeedData}
        isEmptyData={isEmptyData}
        onClearSeed={handleClearSeed}
        onRestoreSeed={handleRestoreSeed}
        userEmail={currentUser.email}
        userDisplayName={currentUser.displayName}
        userPhotoURL={currentUser.photoURL}
        isMaster={isMasterUser(currentUser)}
        onLogout={handleLogout}
      />

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <Header
          currentTab={currentTab}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          onChangeMonth={setSelectedMonth}
          onChangeYear={setSelectedYear}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onQuickAdd={() => {
            if (currentTab === 'transfers') {
              if (appState.accounts.length < 2) {
                showToast('Cadastre pelo menos 2 contas para realizar uma transferência entre elas.', 'info');
                return;
              }
              setTxModalConfig({ isOpen: true, txId: null, isTransferMode: true });
            } else {
              setTxModalConfig({
                isOpen: true,
                txId: null,
                fixedType: currentTab === 'income-entries' ? 'income' : 'expense',
              });
            }
          }}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {currentTab === 'dashboard' && (
            <DashboardView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              isDark={isDark}
              onSwitchTab={handleSelectTab}
            />
          )}

          {currentTab === 'transactions' && (
            <TransactionsView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onAddExpense={() => setTxModalConfig({ isOpen: true, txId: null, fixedType: 'expense' })}
              onEditTransaction={(txId) => setTxModalConfig({ isOpen: true, txId })}
              onDeleteTransaction={handleDeleteTransaction}
              onToggleStatus={handleToggleTransactionStatus}
            />
          )}

          {currentTab === 'income-entries' && (
            <IncomeEntriesView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onAddIncome={() => setTxModalConfig({ isOpen: true, txId: null, fixedType: 'income' })}
              onEditTransaction={(txId) => setTxModalConfig({ isOpen: true, txId })}
              onDeleteTransaction={handleDeleteTransaction}
              onToggleStatus={handleToggleTransactionStatus}
            />
          )}

          {currentTab === 'payables' && (
            <PayablesView
              appState={appState}
              attachments={attachments}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onAddPayable={() => setTxModalConfig({ isOpen: true, txId: null, isPayableMode: true })}
              onDeleteAllOpen={handleDeleteAllOpenPayables}
              onOpenPayBill={handleOpenPayBill}
              onOpenPayCardInvoice={handleOpenPayCardInvoice}
              onOpenAttachments={setAttachmentsTarget}
              onReversePayment={handleReversePayment}
              onReverseCardInvoice={handleReverseCardInvoice}
              onEditTransaction={(txId) => setTxModalConfig({ isOpen: true, txId })}
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}

          {currentTab === 'accounts' && (
            <AccountsCardsView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onOpenTransferModal={() => {
                if (appState.accounts.length < 2) {
                  showToast('Cadastre pelo menos 2 contas para realizar uma transferência entre elas.', 'info');
                  return;
                }
                setTxModalConfig({ isOpen: true, txId: null, isTransferMode: true });
              }}
              onOpenAccountModal={(accId) => {
                const found = accId ? appState.accounts.find((a) => a.id === accId) || null : null;
                setAccountModalState({ isOpen: true, account: found });
              }}
              onDeleteAccount={handleDeleteAccount}
              onOpenPixZoomModal={(acc) => setPixZoomAccount(acc)}
              onOpenCardModal={(cardId) => {
                const found = cardId ? appState.cards.find((c) => c.id === cardId) || null : null;
                setCardModalState({ isOpen: true, card: found });
              }}
              onDeleteCard={handleDeleteCard}
              onPayCardInvoice={handleOpenPayCardInvoice}
            />
          )}

          {currentTab === 'transfers' && (
            <TransfersView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onAddTransfer={() => {
                if (appState.accounts.length < 2) {
                  showToast('Cadastre pelo menos 2 contas para realizar uma transferência entre elas.', 'info');
                  return;
                }
                setTxModalConfig({ isOpen: true, txId: null, isTransferMode: true });
              }}
              onEditTransaction={(txId) => setTxModalConfig({ isOpen: true, txId })}
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}

          {currentTab === 'categories' && (
            <CategoriesView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onOpenCategoryModal={(catId) => {
                const found = catId ? appState.categories.find((c) => c.id === catId) || null : null;
                setCategoryModalState({ isOpen: true, category: found });
              }}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {currentTab === 'reports' && (
            <ReportsView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              isDark={isDark}
              onShowToast={showToast}
            />
          )}

          {currentTab === 'backup' && (
            <BackupView
              appState={appState}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onRestoreState={handleRestoreBackupState}
              onShowToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Modais */}
      <TransactionModal
        config={txModalConfig}
        appState={appState}
        attachments={attachments}
        onClose={() => setTxModalConfig({ isOpen: false, txId: null })}
        onSave={handleSaveTransactions}
        onOpenAttachmentsForTx={(tx) =>
          setAttachmentsTarget({
            refId: tx.id,
            title: tx.description,
            subtitle: getTargetName(tx, appState.accounts, appState.cards),
            amount: tx.amount,
            date: tx.date,
          })
        }
        onShowToast={showToast}
      />

      <PayBillModal
        tx={payBillTx}
        accounts={appState.accounts}
        transactions={appState.transactions}
        onClose={() => setPayBillTx(null)}
        onConfirmPay={handleConfirmPayBill}
        onShowToast={showToast}
      />

      <PayCardInvoiceModal
        invoice={payCardInvoice}
        accounts={appState.accounts}
        transactions={appState.transactions}
        onClose={() => setPayCardInvoice(null)}
        onConfirmPayInvoice={handleConfirmPayCardInvoice}
        onShowToast={showToast}
      />

      <AttachmentsModal
        target={attachmentsTarget}
        attachments={attachments}
        onClose={() => setAttachmentsTarget(null)}
        onUploadAttachment={handleUploadAttachment}
        onDeleteAttachment={handleDeleteAttachment}
        onFetchAttachmentChunks={handleFetchAttachmentChunks}
        onShowToast={showToast}
      />

      <AccountModal
        isOpen={accountModalState.isOpen}
        editingAccount={accountModalState.account}
        onClose={() => setAccountModalState({ isOpen: false, account: null })}
        onSave={handleSaveAccount}
      />

      <PixZoomModal
        account={pixZoomAccount}
        onClose={() => setPixZoomAccount(null)}
        onShowToast={showToast}
      />

      <CardModal
        isOpen={cardModalState.isOpen}
        editingCard={cardModalState.card}
        onClose={() => setCardModalState({ isOpen: false, card: null })}
        onSave={handleSaveCard}
        onShowToast={showToast}
      />

      <CategoryModal
        isOpen={categoryModalState.isOpen}
        editingCategory={categoryModalState.category}
        onClose={() => setCategoryModalState({ isOpen: false, category: null })}
        onSave={handleSaveCategory}
      />

      <ConfirmModal confirmState={confirmState} onResult={handleConfirmResult} />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
