import React, { useEffect, useRef, useState } from 'react';
import {
  Account,
  AppState,
  AttachmentKind,
  Category,
  ConfirmState,
  CreditCard,
  PayableAttachmentMeta,
  PreparedAttachmentDraft,
  ToastItem,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '../types';
import {
  ATTACHMENT_ACCEPT_ATTR,
  formatFileSize,
  isPdfMime,
  prepareAttachmentFile,
} from '../utils/attachments';
import {
  buildClampedISODate,
  CardInvoiceSummary,
  formatBRL,
  formatDateBR,
  generateId,
  getAccountCurrentBalance,
  getCardInvoiceDate,
  toISODate,
} from '../utils/finance';
import { buildPixEMVPayload, renderQRCodeToCanvas } from '../utils/pix';
import { VALIDATION_LIMITS } from '../utils/validation';

/* ===================================================================== */
/* 1. MODAL DE TRANSAÇÃO / TRANSFERÊNCIA / CONTA A PAGAR                 */
/* ===================================================================== */
export interface TransactionModalConfig {
  isOpen: boolean;
  txId: string | null;
  fixedType?: TransactionType;
  isPayableMode?: boolean;
  isTransferMode?: boolean;
  presetCardId?: string;
}

export type TransactionSaveAction =
  | { kind: 'create'; items: Transaction[] }
  | { kind: 'update'; item: Transaction }
  | { kind: 'update-batch'; items: Transaction[] }
  | { kind: 'update-transfer'; items: Transaction[] };

interface TransactionModalProps {
  config: TransactionModalConfig;
  appState: AppState;
  attachments: PayableAttachmentMeta[];
  onClose: () => void;
  onSave: (
    action: TransactionSaveAction,
    savedDate: string,
    toastMsg: string,
    draftAttachments?: PreparedAttachmentDraft[]
  ) => void;
  onOpenAttachmentsForTx: (tx: Transaction) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  config,
  appState,
  attachments,
  onClose,
  onSave,
  onOpenAttachmentsForTx,
  onShowToast,
}) => {
  const [txId, setTxId] = useState('');
  const [txMode, setTxMode] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(toISODate(new Date()));
  const [categoryId, setCategoryId] = useState('');
  const [targetRaw, setTargetRaw] = useState('');
  const [status, setStatus] = useState<TransactionStatus>('paid');
  const [installments, setInstallments] = useState(1);
  const [isCardInstallment, setIsCardInstallment] = useState(false);
  const [cardInstallmentsCount, setCardInstallmentsCount] = useState(2);
  const [transferFromId, setTransferFromId] = useState('');
  const [transferToId, setTransferToId] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<PreparedAttachmentDraft[]>([]);
  const [draftKind, setDraftKind] = useState<AttachmentKind>('bill');
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const txFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!config.isOpen) return;

    setIsCardInstallment(false);
    setCardInstallmentsCount(2);
    setInstallments(1);
    setDraftAttachments([]);
    setDraftKind('bill');
    setIsProcessingFile(false);

    const defaultFrom = appState.accounts[0]?.id || '';
    const defaultTo = appState.accounts[1]?.id || appState.accounts[0]?.id || '';

    const getDefaultTarget = (typeForTarget: TransactionType) => {
      if (appState.accounts.length > 0) return `account:${appState.accounts[0].id}`;
      if (typeForTarget !== 'income' && appState.cards.length > 0) return `card:${appState.cards[0].id}`;
      return '';
    };

    const getDefaultCategory = (typeForCat: TransactionType) => {
      const matching = appState.categories.filter((c) => c.type === typeForCat);
      return matching[0]?.id || appState.categories[0]?.id || '';
    };

    if (config.txId) {
      const tx = appState.transactions.find((t) => t.id === config.txId);
      if (!tx) return;

      if (tx.isTransfer) {
        const originTx =
          tx.transferRole === 'origin'
            ? tx
            : appState.transactions.find(
                (t) => t.transferGroupId === tx.transferGroupId && t.transferRole === 'origin'
              ) || tx;
        setTxId(originTx.id);
        setTxMode('transfer');
        setDescription(originTx.description);
        setAmount(String(originTx.amount));
        setDate(originTx.date);
        setTransferFromId(originTx.targetId);
        setTransferToId(originTx.transferPeerAccountId || defaultTo);
      } else {
        setTxId(tx.id);
        setTxMode(tx.type);
        setDescription(tx.description);
        setAmount(String(tx.amount));
        setDate(tx.date);
        setCategoryId(tx.categoryId);
        setTargetRaw(`${tx.targetType}:${tx.targetId}`);
        setStatus(tx.status);
      }
    } else if (config.isTransferMode) {
      setTxId('');
      setTxMode('transfer');
      setDescription('');
      setAmount('');
      setDate(toISODate(new Date()));
      setTransferFromId(defaultFrom);
      setTransferToId(defaultTo);
    } else if (config.isPayableMode) {
      setTxId('');
      setTxMode('expense');
      setDescription('');
      setAmount('');
      setDate(toISODate(new Date()));
      setStatus('pending');
      setCategoryId(getDefaultCategory('expense'));
      setTargetRaw(getDefaultTarget('expense'));
    } else if (config.fixedType === 'income') {
      setTxId('');
      setTxMode('income');
      setDescription('');
      setAmount('');
      setDate(toISODate(new Date()));
      setStatus('paid');
      setCategoryId(getDefaultCategory('income'));
      setTargetRaw(getDefaultTarget('income'));
    } else {
      setTxId('');
      setTxMode('expense');
      setDescription('');
      setAmount('');
      setDate(toISODate(new Date()));
      setStatus('paid');
      setCategoryId(getDefaultCategory('expense'));
      if (config.presetCardId && appState.cards.some((c) => c.id === config.presetCardId)) {
        setTargetRaw(`card:${config.presetCardId}`);
      } else {
        setTargetRaw(getDefaultTarget('expense'));
      }
    }
  }, [config, appState.transactions, appState.accounts, appState.cards, appState.categories]);

  if (!config.isOpen) return null;

  const isPayableMode = !!config.isPayableMode && !txId;
  const isTransfer = txMode === 'transfer';
  const isCardTarget = targetRaw.startsWith('card:');
  const showCardInstallmentOption = !txId && !isPayableMode && txMode === 'expense' && isCardTarget;
  const showStatusField = !isTransfer && (isPayableMode || !!txId);
  const showAttachmentsSection = isPayableMode || (!!txId && txMode === 'expense' && !isTransfer);
  const existingTxForAttachments = txId ? appState.transactions.find((t) => t.id === txId) || null : null;
  const existingAttachmentsCount = txId
    ? attachments.filter((a) => a.transactionId === txId).length
    : 0;

  const handleTxFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsProcessingFile(true);
    try {
      const prepared: PreparedAttachmentDraft[] = [];
      for (const file of Array.from(fileList)) {
        try {
          const item = await prepareAttachmentFile(file, draftKind);
          prepared.push(item);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Arquivo inválido.';
          onShowToast(`${file.name}: ${msg}`, 'error');
        }
      }
      if (prepared.length > 0) {
        setDraftAttachments((prev) => [...prev, ...prepared]);
      }
    } finally {
      setIsProcessingFile(false);
      if (txFileInputRef.current) txFileInputRef.current.value = '';
    }
  };

  const selectedCardObj = isCardTarget
    ? appState.cards.find((c) => c.id === targetRaw.slice(5))
    : undefined;
  const cardInvoicePreview =
    selectedCardObj && date && txMode === 'expense' ? getCardInvoiceDate(date, selectedCardObj) : null;

  const matchingCats =
    txMode === 'transfer' ? [] : appState.categories.filter((c) => c.type === txMode);
  const categoryOptions = matchingCats.length > 0 ? matchingCats : appState.categories;

  const modalTitle = txId
    ? isTransfer
      ? 'Editar Transferência'
      : txMode === 'income'
      ? 'Editar Receita'
      : 'Editar Despesa'
    : config.isTransferMode
    ? 'Transferência entre Contas'
    : isPayableMode
    ? 'Nova Conta a Pagar'
    : txMode === 'income'
    ? 'Nova Entrada (Receita)'
    : 'Novo Gasto Realizado';

  const numericAmount = parseFloat(amount) || 0;
  const safeCardCount = Math.max(2, Math.min(60, cardInstallmentsCount || 2));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawDesc = description.trim();
    const parsedAmount = parseFloat(amount);

    if (isNaN(parsedAmount) || parsedAmount <= 0 || !date) {
      onShowToast('Informe um valor e data válidos.', 'error');
      return;
    }

    if (txMode === 'transfer') {
      if (!transferFromId || !transferToId) {
        onShowToast('Selecione as contas de origem e destino.', 'error');
        return;
      }
      if (transferFromId === transferToId) {
        onShowToast('A conta de destino deve ser diferente da conta de origem.', 'error');
        return;
      }

      const fromAcc = appState.accounts.find((a) => a.id === transferFromId);
      const toAcc = appState.accounts.find((a) => a.id === transferToId);
      const finalDesc =
        rawDesc || `Transferência: ${fromAcc?.name || 'Origem'} → ${toAcc?.name || 'Destino'}`;

      if (txId) {
        const existingOrigin = appState.transactions.find((t) => t.id === txId);
        const updatedLegs = appState.transactions
          .filter((t) => existingOrigin?.transferGroupId && t.transferGroupId === existingOrigin.transferGroupId)
          .map((t) => {
            if (t.transferRole === 'origin') {
              return {
                ...t,
                description: finalDesc,
                amount: parsedAmount,
                date,
                targetId: transferFromId,
                transferPeerAccountId: transferToId,
              };
            }
            return {
              ...t,
              description: finalDesc,
              amount: parsedAmount,
              date,
              targetId: transferToId,
              transferPeerAccountId: transferFromId,
            };
          });
        onSave({ kind: 'update-transfer', items: updatedLegs }, date, 'Transferência atualizada com sucesso!');
        return;
      }

      const transferGroupId = generateId('trfgrp');
      const originTx: Transaction = {
        id: generateId('tx'),
        type: 'expense',
        description: finalDesc,
        amount: parsedAmount,
        date,
        categoryId: '',
        targetType: 'account',
        targetId: transferFromId,
        status: 'paid',
        isTransfer: true,
        transferGroupId,
        transferRole: 'origin',
        transferPeerAccountId: transferToId,
      };
      const destTx: Transaction = {
        id: generateId('tx'),
        type: 'income',
        description: finalDesc,
        amount: parsedAmount,
        date,
        categoryId: '',
        targetType: 'account',
        targetId: transferToId,
        status: 'paid',
        isTransfer: true,
        transferGroupId,
        transferRole: 'destination',
        transferPeerAccountId: transferFromId,
      };
      onSave(
        { kind: 'create', items: [originTx, destTx] },
        date,
        `Transferência de ${formatBRL(parsedAmount)} realizada (${fromAcc?.name} → ${toAcc?.name})!`
      );
      return;
    }

    if (!rawDesc || !targetRaw) {
      onShowToast('Preencha todos os campos obrigatórios corretamente.', 'error');
      return;
    }

    const [targetType, targetId] = targetRaw.split(':') as ['account' | 'card', string];

    if (txId) {
      const existingTx = appState.transactions.find((t) => t.id === txId);
      if (!existingTx) return;
      const updatedTx: Transaction = {
        ...existingTx,
        type: txMode,
        description: rawDesc,
        amount: parsedAmount,
        date,
        categoryId,
        targetType,
        targetId,
        status,
      };

      if (existingTx.isInstallmentParent && existingTx.installmentGroupId && targetType === 'card') {
        const linkedChildren = appState.transactions.filter(
          (t) => t.installmentGroupId === existingTx.installmentGroupId && t.isInstallmentChild
        );
        if (linkedChildren.length === 1 && linkedChildren[0].status === 'pending' && linkedChildren[0].targetType === 'card') {
          const cardObj = appState.cards.find((c) => c.id === targetId);
          const inv = getCardInvoiceDate(date, cardObj);
          const updatedChild: Transaction = {
            ...linkedChildren[0],
            description: rawDesc,
            amount: parsedAmount,
            date: inv.dueDate,
            categoryId,
            targetType: 'card',
            targetId,
          };
          onSave(
            { kind: 'update-batch', items: [updatedTx, updatedChild] },
            date,
            'Lançamento e conta a pagar da fatura atualizados!',
            draftAttachments
          );
          return;
        }
      }

      onSave(
        { kind: 'update', item: updatedTx },
        date,
        'Lançamento atualizado com sucesso!',
        draftAttachments
      );
      return;
    }

    if (showCardInstallmentOption && isCardInstallment) {
      const count = safeCardCount;
      const cardObj = appState.cards.find((c) => c.id === targetId);
      const [, , baseD] = date.split('-').map(Number);
      const firstInvoice = getCardInvoiceDate(date, cardObj);
      const groupId = generateId('instgrp');

      const newItems: Transaction[] = [
        {
          id: generateId('tx'),
          type: 'expense',
          description: `${rawDesc} (${count}x no cartão)`,
          amount: parsedAmount,
          date,
          categoryId,
          targetType: 'card',
          targetId,
          status: 'paid',
          recurrenceTag: `Compra parcelada em ${count}x`,
          installmentGroupId: groupId,
          isInstallmentParent: true,
        },
      ];

      const baseInstallment = Math.floor((parsedAmount / count) * 100) / 100;
      const firstInstallment = Number((parsedAmount - baseInstallment * (count - 1)).toFixed(2));
      const dueDay = cardObj && cardObj.dueDay ? cardObj.dueDay : baseD;

      for (let i = 0; i < count; i++) {
        const instAmount = i === 0 ? firstInstallment : baseInstallment;
        const instDate = buildClampedISODate(firstInvoice.year, firstInvoice.month + i, dueDay);
        newItems.push({
          id: generateId('tx'),
          type: 'expense',
          description: `${rawDesc} (${i + 1}/${count})`,
          amount: instAmount,
          date: instDate,
          categoryId,
          targetType: 'card',
          targetId,
          status: 'pending',
          recurrenceTag: `Parcela ${i + 1}/${count} • Fatura`,
          installmentGroupId: groupId,
          isInstallmentChild: true,
        });
      }

      onSave(
        { kind: 'create', items: newItems },
        date,
        `Gasto lançado em Gastos do dia! As ${count} parcelas entrarão nas faturas do cartão em Contas a Pagar (1ª em ${firstInvoice.label}).`
      );
      return;
    }

    if (txMode === 'expense' && !isPayableMode && targetType === 'card') {
      const cardObj = appState.cards.find((c) => c.id === targetId);
      const invoiceInfo = getCardInvoiceDate(date, cardObj);

      const cardTx: Transaction = {
        id: generateId('tx'),
        type: 'expense',
        description: rawDesc,
        amount: parsedAmount,
        date,
        categoryId,
        targetType: 'card',
        targetId,
        status: 'paid',
        recurrenceTag: `Fatura ${invoiceInfo.label}`,
      };

      onSave(
        { kind: 'create', items: [cardTx] },
        date,
        `Gasto lançado e somado na Fatura ${invoiceInfo.label} (venc. ${formatDateBR(invoiceInfo.dueDate)}) em Contas a Pagar!`
      );
      return;
    }

    const installmentsCount = isPayableMode ? Math.max(1, Math.min(60, installments || 1)) : 1;
    const [baseY, baseM, baseD] = date.split('-').map(Number);
    const created: Transaction[] = [];

    for (let i = 0; i < installmentsCount; i++) {
      const iterDateStr = buildClampedISODate(baseY, baseM - 1 + i, baseD);
      created.push({
        id: generateId('tx'),
        type: txMode,
        description: installmentsCount > 1 ? `${rawDesc} (${i + 1}/${installmentsCount})` : rawDesc,
        amount: parsedAmount,
        date: iterDateStr,
        categoryId,
        targetType,
        targetId,
        status: i === 0 ? status : 'pending',
        recurrenceTag: installmentsCount > 1 ? `Parcela ${i + 1}/${installmentsCount}` : null,
      });
    }

    onSave(
      { kind: 'create', items: created },
      date,
      installmentsCount > 1 ? `${installmentsCount} parcelas lançadas com sucesso!` : 'Lançamento adicionado!',
      draftAttachments
    );
  };

  return (
    <div
      id="transactionModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 id="txModalTitle" className="font-bold text-base text-slate-900 dark:text-white">
            {modalTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Descrição
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.TX_DESCRIPTION_MAX}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isTransfer
                    ? 'Ex: Pix PicPay para C6 Bank, Reserva... (opcional)'
                    : txMode === 'income'
                    ? 'Ex: Salário, Venda, Rendimentos, Pix Recebido...'
                    : 'Ex: Supermercado, Combustível, Restaurante...'
                }
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Valor (R$) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isPayableMode || (!!txId && txMode === 'expense' && status === 'pending')
                  ? 'Data / Vencimento *'
                  : 'Data *'}
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            {!isTransfer ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Categoria *
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    {categoryOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {txMode === 'income' ? 'Conta de Destino *' : 'Conta ou Cartão *'}
                  </label>
                  <select
                    value={targetRaw}
                    onChange={(e) => setTargetRaw(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    {appState.accounts.length > 0 && (
                      <optgroup label="Contas Bancárias / Carteira">
                        {appState.accounts.map((a) => (
                          <option key={`account:${a.id}`} value={`account:${a.id}`}>
                            {a.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {txMode !== 'income' && appState.cards.length > 0 && (
                      <optgroup label="Cartões de Crédito">
                        {appState.cards.map((c) => (
                          <option key={`card:${c.id}`} value={`card:${c.id}`}>
                            💳 {c.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    <i className="fa-solid fa-arrow-up-from-bracket text-rose-500 mr-1"></i> Conta de Origem (Sai) *
                  </label>
                  <select
                    value={transferFromId}
                    onChange={(e) => {
                      const nextFromId = e.target.value;
                      setTransferFromId(nextFromId);
                      if (transferToId === nextFromId) {
                        const firstValidDest = appState.accounts.find((a) => a.id !== nextFromId);
                        setTransferToId(firstValidDest?.id || '');
                      }
                    }}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    {appState.accounts.map((acc) => {
                      const bal = getAccountCurrentBalance(acc.id, appState.accounts, appState.transactions);
                      return (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({formatBRL(bal)})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    <i className="fa-solid fa-arrow-right-to-bracket text-emerald-500 mr-1"></i> Conta de Destino
                    (Entra) *
                  </label>
                  <select
                    value={transferToId}
                    onChange={(e) => setTransferToId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    {appState.accounts
                      .filter((acc) => acc.id !== transferFromId)
                      .map((acc) => {
                        const bal = getAccountCurrentBalance(acc.id, appState.accounts, appState.transactions);
                        return (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({formatBRL(bal)})
                          </option>
                        );
                      })}
                  </select>
                </div>

                <div className="sm:col-span-2 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/50 text-[11px] text-sky-800 dark:text-sky-300 flex items-center gap-2.5">
                  <i className="fa-solid fa-circle-info text-sky-600 dark:text-sky-400 text-sm shrink-0"></i>
                  <span>
                    O valor será debitado da conta de origem e creditado na conta de destino sem alterar seus
                    indicadores mensais de receitas ou despesas.
                  </span>
                </div>
              </>
            )}

            {showCardInstallmentOption && (
              <div className="sm:col-span-2 p-3 rounded-xl bg-violet-50/80 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800/50 space-y-2.5">
                {selectedCardObj && cardInvoicePreview && (
                  <div className="text-[11px] text-violet-900 dark:text-violet-200 flex items-start gap-2 pb-1.5 border-b border-violet-200/60 dark:border-violet-800/40">
                    <i className="fa-solid fa-credit-card text-violet-600 dark:text-violet-400 mt-0.5 shrink-0"></i>
                    <span>
                      Fecha dia <strong>{String(selectedCardObj.closingDay).padStart(2, '0')}</strong> • Este
                      lançamento somará na fatura <strong>{cardInvoicePreview.label}</strong> (venc.{' '}
                      <strong>{formatDateBR(cardInvoicePreview.dueDate)}</strong>) em Contas a Pagar.
                    </span>
                  </div>
                )}

                <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isCardInstallment}
                    onChange={(e) => setIsCardInstallment(e.target.checked)}
                    className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-slate-300 dark:border-slate-600"
                  />
                  <span>Compra parcelada?</span>
                </label>

                {isCardInstallment && (
                  <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Quantas parcelas? *
                      </label>
                      <input
                        type="number"
                        min="2"
                        max="60"
                        value={cardInstallmentsCount}
                        onChange={(e) => setCardInstallmentsCount(parseInt(e.target.value, 10) || 2)}
                        className="w-full px-3 py-2 text-sm rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                    </div>
                    <div className="text-[11px] text-violet-800 dark:text-violet-300 leading-relaxed">
                      {numericAmount > 0 ? (
                        <>
                          <strong>
                            {safeCardCount}x de {formatBRL(numericAmount / safeCardCount)}
                          </strong>{' '}
                          irão direto para Contas a Pagar. O total ({formatBRL(numericAmount)}) cai nos gastos do dia.
                        </>
                      ) : (
                        'O valor total cai no gasto do dia e as parcelas vão direto para Contas a Pagar.'
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {showStatusField && (
              <div className={isPayableMode ? '' : 'sm:col-span-2'}>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TransactionStatus)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  <option value="paid">Pago / Recebido</option>
                  <option value="pending">Pendente</option>
                </select>
              </div>
            )}

            {isPayableMode && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Qtd. de Parcelas *
                </label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={installments}
                  onChange={(e) => setInstallments(parseInt(e.target.value, 10) || 1)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            )}
          </div>

          {isPayableMode && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Para 2 ou mais parcelas, os vencimentos dos próximos meses serão gerados automaticamente como "Pendente"
              {draftAttachments.length > 0 ? ' (os anexos serão vinculados à 1ª parcela).' : '.'}
            </p>
          )}

          {showAttachmentsSection && (
            <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <i className="fa-solid fa-paperclip text-brand-500"></i>
                  Anexos (PDF, print ou foto)
                </span>
                <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setDraftKind('bill')}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                      draftKind === 'bill'
                        ? 'bg-brand-600 text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Conta / Boleto
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftKind('receipt')}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                      draftKind === 'receipt'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Comprovante
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={txFileInputRef}
                  type="file"
                  multiple
                  accept={ATTACHMENT_ACCEPT_ATTR}
                  onChange={(e) => void handleTxFilesSelected(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isProcessingFile}
                  onClick={() => txFileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-brand-400 hover:bg-brand-50 dark:hover:bg-brand-500/10 text-brand-600 dark:text-brand-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <i className={`fa-solid ${isProcessingFile ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-up'}`}></i>
                  <span>
                    {isProcessingFile
                      ? 'Processando...'
                      : `Anexar ${draftKind === 'bill' ? 'Conta / PDF' : 'Comprovante'}`}
                  </span>
                </button>

                {existingTxForAttachments && existingAttachmentsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenAttachmentsForTx(existingTxForAttachments)}
                    className="px-2.5 py-1.5 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-500/20 dark:hover:bg-brand-500/30 text-brand-700 dark:text-brand-300 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <i className="fa-solid fa-eye"></i>
                    <span>Ver {existingAttachmentsCount} salvo(s)</span>
                  </button>
                )}
              </div>

              {draftAttachments.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {draftAttachments.map((att) => (
                    <div
                      key={att.tempId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <i
                          className={`fa-solid ${
                            isPdfMime(att.mimeType)
                              ? 'fa-file-pdf text-rose-500'
                              : 'fa-file-image text-sky-500'
                          }`}
                        ></i>
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {att.fileName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                            att.kind === 'receipt'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                          }`}
                        >
                          {att.kind === 'receipt' ? 'Comprovante' : 'Conta'}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatFileSize(att.sizeBytes)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftAttachments((prev) => prev.filter((item) => item.tempId !== att.tempId))
                        }
                        title="Remover anexo da lista"
                        className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <i className="fa-solid fa-xmark text-xs"></i>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[10px] text-slate-400">
                Opcional • Aceita PDF, print, foto ou imagem (JPG, PNG, WEBP, GIF) até 5 MB.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`px-5 py-2 rounded-xl text-xs font-semibold text-white shadow-sm ${
                isTransfer
                  ? 'bg-sky-600 hover:bg-sky-700'
                  : txMode === 'income'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {isTransfer
                ? 'Confirmar Transferência'
                : txMode === 'income'
                ? 'Salvar Receita'
                : 'Salvar Despesa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 2. MODAL DE BAIXA DE CONTA A PAGAR                                    */
/* ===================================================================== */
interface PayBillModalProps {
  tx: Transaction | null;
  accounts: Account[];
  transactions: Transaction[];
  onClose: () => void;
  onConfirmPay: (
    txId: string,
    accountId: string,
    paymentDate: string,
    receiptDraft?: PreparedAttachmentDraft | null
  ) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const PayBillModal: React.FC<PayBillModalProps> = ({
  tx,
  accounts,
  transactions,
  onClose,
  onConfirmPay,
  onShowToast,
}) => {
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [paymentDate, setPaymentDate] = useState(toISODate(new Date()));
  const [receiptDraft, setReceiptDraft] = useState<PreparedAttachmentDraft | null>(null);
  const [isProcessingReceipt, setIsProcessingReceipt] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!tx) return;
    setPaymentDate(toISODate(new Date()));
    setReceiptDraft(null);
    setIsProcessingReceipt(false);
    if (tx.targetType === 'account' && accounts.some((a) => a.id === tx.targetId)) {
      setSelectedAccountId(tx.targetId);
    } else {
      setSelectedAccountId(accounts[0]?.id || '');
    }
  }, [tx, accounts]);

  if (!tx) return null;

  const handleReceiptSelected = async (file: File | undefined) => {
    if (!file) return;
    setIsProcessingReceipt(true);
    try {
      const prepared = await prepareAttachmentFile(file, 'receipt');
      setReceiptDraft(prepared);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Arquivo inválido.';
      onShowToast(msg, 'error');
    } finally {
      setIsProcessingReceipt(false);
      if (receiptInputRef.current) receiptInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId) return;
    onConfirmPay(tx.id, selectedAccountId, paymentDate, receiptDraft);
  };

  return (
    <div
      id="payBillModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <i className="fa-solid fa-circle-check text-emerald-500"></i> Baixar / Pagar Conta
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{tx.description}</p>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Vencimento: {formatDateBR(tx.date)}</span>
              <span className="text-sm font-extrabold text-rose-600 dark:text-rose-400">{formatBRL(tx.amount)}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              De qual conta saiu o pagamento? *
            </label>
            <select
              required
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {accounts.map((acc) => {
                const currentBal = getAccountCurrentBalance(acc.id, accounts, transactions);
                return (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} (Saldo: {formatBRL(currentBal)})
                  </option>
                );
              })}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              O valor será debitado automaticamente do saldo da conta selecionada.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Data do Pagamento
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Comprovante de pagamento (opcional)
            </label>
            <input
              ref={receiptInputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT_ATTR}
              onChange={(e) => void handleReceiptSelected(e.target.files?.[0])}
              className="hidden"
            />
            {receiptDraft ? (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <i
                    className={`fa-solid ${
                      isPdfMime(receiptDraft.mimeType)
                        ? 'fa-file-pdf text-rose-500'
                        : 'fa-file-image text-emerald-500'
                    }`}
                  ></i>
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {receiptDraft.fileName}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formatFileSize(receiptDraft.sizeBytes)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptDraft(null)}
                  className="text-slate-400 hover:text-rose-500 p-1 shrink-0"
                >
                  <i className="fa-solid fa-xmark text-xs"></i>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isProcessingReceipt}
                onClick={() => receiptInputRef.current?.click()}
                className="w-full py-2 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <i className={`fa-solid ${isProcessingReceipt ? 'fa-spinner fa-spin' : 'fa-receipt'}`}></i>
                <span>
                  {isProcessingReceipt ? 'Processando arquivo...' : 'Anexar PDF, print ou foto do comprovante'}
                </span>
              </button>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1.5"
            >
              <i className="fa-solid fa-check"></i> Confirmar Baixa
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 2B. MODAL DE PAGAMENTO / BAIXA DE FATURA CONSOLIDADA DE CARTÃO        */
/* ===================================================================== */
interface PayCardInvoiceModalProps {
  invoice: CardInvoiceSummary | null;
  accounts: Account[];
  transactions: Transaction[];
  onClose: () => void;
  onConfirmPayInvoice: (
    invoice: CardInvoiceSummary,
    accountId: string,
    paymentDate: string,
    receiptDraft?: PreparedAttachmentDraft | null
  ) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const PayCardInvoiceModal: React.FC<PayCardInvoiceModalProps> = ({
  invoice,
  accounts,
  transactions,
  onClose,
  onConfirmPayInvoice,
  onShowToast,
}) => {
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [paymentDate, setPaymentDate] = useState(toISODate(new Date()));
  const [receiptDraft, setReceiptDraft] = useState<PreparedAttachmentDraft | null>(null);
  const [isProcessingReceipt, setIsProcessingReceipt] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!invoice) return;
    setPaymentDate(toISODate(new Date()));
    setReceiptDraft(null);
    setIsProcessingReceipt(false);
    setSelectedAccountId(accounts[0]?.id || '');
  }, [invoice, accounts]);

  if (!invoice) return null;

  const amountToPay = invoice.remainingAmount > 0 ? invoice.remainingAmount : invoice.grossTotal;

  const handleReceiptSelected = async (file: File | undefined) => {
    if (!file) return;
    setIsProcessingReceipt(true);
    try {
      const prepared = await prepareAttachmentFile(file, 'receipt');
      setReceiptDraft(prepared);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Arquivo inválido.';
      onShowToast(msg, 'error');
    } finally {
      setIsProcessingReceipt(false);
      if (receiptInputRef.current) receiptInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId || amountToPay <= 0) return;
    onConfirmPayInvoice(invoice, selectedAccountId, paymentDate, receiptDraft);
  };

  return (
    <div
      id="payCardInvoiceModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <i className="fa-solid fa-file-invoice-dollar text-emerald-500"></i> Pagar Fatura do Cartão
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Fatura Cartão de Crédito {invoice.card.name} ({invoice.monthLabel})
            </p>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Vencimento: {formatDateBR(invoice.dueDate)} • {invoice.itemsCount} lançamento(s)
              </span>
              <span className="text-sm font-extrabold text-rose-600 dark:text-rose-400">
                {formatBRL(amountToPay)}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              De qual conta saiu o pagamento? *
            </label>
            <select
              required
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {accounts.map((acc) => {
                const currentBal = getAccountCurrentBalance(acc.id, accounts, transactions);
                return (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} (Saldo: {formatBRL(currentBal)})
                  </option>
                );
              })}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              O valor total da fatura será debitado da conta selecionada e o limite do cartão será liberado.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Data do Pagamento
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Comprovante de pagamento (opcional)
            </label>
            <input
              ref={receiptInputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT_ATTR}
              onChange={(e) => void handleReceiptSelected(e.target.files?.[0])}
              className="hidden"
            />
            {receiptDraft ? (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <i
                    className={`fa-solid ${
                      isPdfMime(receiptDraft.mimeType)
                        ? 'fa-file-pdf text-rose-500'
                        : 'fa-file-image text-emerald-500'
                    }`}
                  ></i>
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {receiptDraft.fileName}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formatFileSize(receiptDraft.sizeBytes)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptDraft(null)}
                  className="text-slate-400 hover:text-rose-500 p-1 shrink-0"
                >
                  <i className="fa-solid fa-xmark text-xs"></i>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isProcessingReceipt}
                onClick={() => receiptInputRef.current?.click()}
                className="w-full py-2 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <i className={`fa-solid ${isProcessingReceipt ? 'fa-spinner fa-spin' : 'fa-receipt'}`}></i>
                <span>
                  {isProcessingReceipt ? 'Processando arquivo...' : 'Anexar PDF, print ou foto do comprovante'}
                </span>
              </button>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1.5"
            >
              <i className="fa-solid fa-check-double"></i> Confirmar Baixa da Fatura
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 3. MODAL DE CONTA BANCÁRIA (COM CHAVE PIX & PREVIEW DE QR CODE)       */
/* ===================================================================== */
interface AccountModalProps {
  isOpen: boolean;
  editingAccount: Account | null;
  onClose: () => void;
  onSave: (account: Account, isEdit: boolean) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  editingAccount,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState('Conta Corrente');
  const [initialBalance, setInitialBalance] = useState('0');
  const [pixKey, setPixKey] = useState('');
  const [color, setColor] = useState('#0284c7');
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingAccount) {
      setName(editingAccount.name);
      setType(editingAccount.type);
      setInitialBalance(String(editingAccount.initialBalance));
      setPixKey(editingAccount.pixKey || '');
      setColor(editingAccount.color);
    } else {
      setName('');
      setType('Conta Corrente');
      setInitialBalance('0');
      setPixKey('');
      setColor('#0284c7');
    }
  }, [isOpen, editingAccount]);

  useEffect(() => {
    if (isOpen && pixKey.trim() && previewCanvasRef.current) {
      const payload = buildPixEMVPayload(pixKey.trim(), name.trim() || 'FSENA FINANCE');
      renderQRCodeToCanvas(previewCanvasRef.current, payload, 60);
    }
  }, [isOpen, pixKey, name]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(
      {
        id: editingAccount ? editingAccount.id : generateId('acc'),
        name: name.trim(),
        type,
        initialBalance: parseFloat(initialBalance) || 0,
        pixKey: pixKey.trim(),
        color,
      },
      !!editingAccount
    );
  };

  return (
    <div
      id="accountModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            {editingAccount ? 'Editar Conta' : 'Nova Conta'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Nome da Conta *
            </label>
            <input
              type="text"
              required
              maxLength={VALIDATION_LIMITS.ACCOUNT_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: PicPay, C6 Bank, Nubank..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Tipo</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="Conta Corrente">Conta Corrente</option>
                <option value="Carteira">Carteira / Dinheiro</option>
                <option value="Investimentos">Investimentos</option>
                <option value="Poupança">Poupança</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Saldo Inicial (R$)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              <i className="fa-brands fa-pix text-teal-600 dark:text-teal-400 mr-1"></i> Chave Pix (gera QR Code no
              card)
            </label>
            <input
              type="text"
              maxLength={VALIDATION_LIMITS.PIX_KEY_MAX}
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder="CPF, CNPJ, E-mail, Telefone ou Chave Aleatória"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            {pixKey.trim() && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 flex items-center gap-3">
                <div className="bg-white p-1.5 rounded-lg border border-slate-200 shrink-0">
                  <canvas ref={previewCanvasRef} width={60} height={60} className="block" />
                </div>
                <div className="min-w-0 text-[11px] text-slate-500 dark:text-slate-400">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">QR Code Pix pronto!</p>
                  <p className="truncate">Ele ficará visível no canto inferior direito do card desta conta.</p>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Cor de Identificação
            </label>
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-full h-10 p-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white"
            >
              Salvar Conta
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 3B. MODAL AMPLIADO DE QR CODE PIX DA CONTA                            */
/* ===================================================================== */
interface PixZoomModalProps {
  account: Account | null;
  onClose: () => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const PixZoomModal: React.FC<PixZoomModalProps> = ({ account, onClose, onShowToast }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const payload = account?.pixKey ? buildPixEMVPayload(account.pixKey, account.name) : '';

  useEffect(() => {
    if (account && payload && canvasRef.current) {
      renderQRCodeToCanvas(canvasRef.current, payload, 200);
    }
  }, [account, payload]);

  if (!account || !account.pixKey) return null;

  const copyText = (text: string, msg: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => onShowToast(msg))
      .catch(() => onShowToast('Não foi possível copiar automaticamente.', 'error'));
  };

  return (
    <div
      id="pixQrZoomModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xs w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden p-6 text-center space-y-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
            <i className="fa-brands fa-pix"></i> Receber via Pix
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div>
          <h3 className="font-bold text-base text-slate-900 dark:text-white">{account.name}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-all select-all">{account.pixKey}</p>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 inline-block mx-auto shadow-xs">
          <canvas ref={canvasRef} width={200} height={200} className="block" />
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => copyText(account.pixKey!, 'Chave Pix copiada para a área de transferência!')}
            className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <i className="fa-regular fa-copy"></i> Copiar Chave Pix
          </button>
          <button
            type="button"
            onClick={() => copyText(payload, 'Código Pix Copia e Cola copiado!')}
            className="w-full py-2 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <i className="fa-solid fa-qrcode"></i> Copiar Código Pix (Copia e Cola)
          </button>
        </div>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 4. MODAL DE CARTÃO DE CRÉDITO                                         */
/* ===================================================================== */
interface CardModalProps {
  isOpen: boolean;
  editingCard: CreditCard | null;
  onClose: () => void;
  onSave: (card: CreditCard, isEdit: boolean) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CardModal: React.FC<CardModalProps> = ({
  isOpen,
  editingCard,
  onClose,
  onSave,
  onShowToast,
}) => {
  const [name, setName] = useState('');
  const [limit, setLimit] = useState('');
  const [closingDay, setClosingDay] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [color, setColor] = useState('#7c3aed');

  useEffect(() => {
    if (!isOpen) return;
    if (editingCard) {
      setName(editingCard.name);
      setLimit(String(editingCard.limit));
      setClosingDay(String(editingCard.closingDay));
      setDueDay(String(editingCard.dueDay));
      setColor(editingCard.color);
    } else {
      setName('');
      setLimit('');
      setClosingDay('');
      setDueDay('');
      setColor('#7c3aed');
    }
  }, [isOpen, editingCard]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLimit = parseFloat(limit);
    const parsedClosing = parseInt(closingDay, 10);
    const parsedDue = parseInt(dueDay, 10);

    if (!name.trim() || isNaN(parsedLimit) || parsedLimit <= 0) {
      onShowToast('Informe um nome e limite válido.', 'error');
      return;
    }

    onSave(
      {
        id: editingCard ? editingCard.id : generateId('card'),
        name: name.trim(),
        limit: parsedLimit,
        closingDay: parsedClosing,
        dueDay: parsedDue,
        color,
      },
      !!editingCard
    );
  };

  return (
    <div
      id="cardModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            {editingCard ? 'Editar Cartão' : 'Novo Cartão de Crédito'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Nome do Cartão *
            </label>
            <input
              type="text"
              required
              maxLength={VALIDATION_LIMITS.CARD_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Nubank Ultravioleta, XP Visa..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Limite Total (R$) *
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              placeholder="5000.00"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Dia de Fechamento *
              </label>
              <input
                type="number"
                min="1"
                max="31"
                required
                value={closingDay}
                onChange={(e) => setClosingDay(e.target.value)}
                placeholder="Ex: 25"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Dia de Vencimento *
              </label>
              <input
                type="number"
                min="1"
                max="31"
                required
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                placeholder="Ex: 5"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Cor do Cartão
            </label>
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-full h-10 p-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
            />
          </div>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white"
            >
              Salvar Cartão
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 5. MODAL DE CATEGORIA                                                 */
/* ===================================================================== */
interface CategoryModalProps {
  isOpen: boolean;
  editingCategory: Category | null;
  onClose: () => void;
  onSave: (category: Category, isEdit: boolean) => void;
}

export const CategoryModal: React.FC<CategoryModalProps> = ({
  isOpen,
  editingCategory,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [icon, setIcon] = useState('fa-utensils');
  const [color, setColor] = useState('#00b8e6');

  useEffect(() => {
    if (!isOpen) return;
    if (editingCategory) {
      setName(editingCategory.name);
      setType(editingCategory.type);
      setIcon(editingCategory.icon);
      setColor(editingCategory.color);
    } else {
      setName('');
      setType('expense');
      setIcon('fa-utensils');
      setColor('#00b8e6');
    }
  }, [isOpen, editingCategory]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(
      {
        id: editingCategory ? editingCategory.id : generateId('cat'),
        name: name.trim(),
        type,
        icon,
        color,
      },
      !!editingCategory
    );
  };

  return (
    <div
      id="categoryModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            {editingCategory ? 'Editar Categoria' : 'Nova Categoria'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Nome da Categoria *
            </label>
            <input
              type="text"
              required
              maxLength={VALIDATION_LIMITS.CATEGORY_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Assinaturas, Pets, Viagens..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Tipo</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as TransactionType)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Ícone</label>
              <select
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="fa-utensils">Alimentação (Talheres)</option>
                <option value="fa-house">Moradia (Casa)</option>
                <option value="fa-car">Transporte (Carro)</option>
                <option value="fa-gamepad">Lazer (Controle)</option>
                <option value="fa-heart-pulse">Saúde (Coração)</option>
                <option value="fa-graduation-cap">Educação (Chapéu)</option>
                <option value="fa-money-bill-wave">Salário (Dinheiro)</option>
                <option value="fa-chart-line">Investimentos (Gráfico)</option>
                <option value="fa-bag-shopping">Compras (Sacola)</option>
                <option value="fa-paw">Pets (Pata)</option>
                <option value="fa-bolt">Contas/Energia (Raio)</option>
                <option value="fa-tag">Geral (Etiqueta)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Cor</label>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full h-10 p-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
              />
            </div>
          </div>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white"
            >
              Salvar Categoria
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 6. MODAL DE CONFIRMAÇÃO CUSTOMIZADO                                   */
/* ===================================================================== */
interface ConfirmModalProps {
  confirmState: ConfirmState | null;
  onResult: (ok: boolean) => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({ confirmState, onResult }) => {
  if (!confirmState) return null;

  return (
    <div
      id="confirmModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <i className="fa-solid fa-triangle-exclamation"></i>
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">{confirmState.title}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{confirmState.message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => onResult(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onResult(true)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white"
          >
            Confirmar
          </button>
        </div>
      </div>
    </div>
  );
};

/* ===================================================================== */
/* 7. TOAST CONTAINER                                                    */
/* ===================================================================== */
export const ToastContainer: React.FC<{ toasts: ToastItem[] }> = ({ toasts }) => {
  const colors = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    info: 'bg-slate-800 dark:bg-slate-700 text-white',
  };
  const icons = {
    success: 'fa-circle-check',
    error: 'fa-circle-exclamation',
    info: 'fa-circle-info',
  };

  return (
    <div id="toastContainer" className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-xs font-semibold transition-all duration-300 ${
            colors[toast.type] || colors.info
          }`}
        >
          <i className={`fa-solid ${icons[toast.type] || icons.info} text-sm`}></i>
          <span>{toast.message}</span>
        </div>
      ))}
    </div>
  );
};
