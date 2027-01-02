import React, { useEffect, useRef } from 'react';
import { Account, AppState } from '../types';
import {
  CardInvoiceSummary,
  formatBRL,
  formatDateBR,
  getAccountCurrentBalance,
  getCardStats,
} from '../utils/finance';
import { buildPixEMVPayload, renderQRCodeToCanvas } from '../utils/pix';

interface PixQrCanvasProps {
  pixKey: string;
  accountName: string;
  size: number;
  id?: string;
}

const PixQrCanvas: React.FC<PixQrCanvasProps> = ({ pixKey, accountName, size, id }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (canvasRef.current && pixKey.trim()) {
      const payload = buildPixEMVPayload(pixKey, accountName);
      renderQRCodeToCanvas(canvasRef.current, payload, size);
    }
  }, [pixKey, accountName, size]);

  return <canvas ref={canvasRef} id={id} width={size} height={size} className="block rounded-xs" />;
};

interface AccountsCardsViewProps {
  appState: AppState;
  selectedMonth: number;
  selectedYear: number;
  onOpenTransferModal: () => void;
  onOpenAccountModal: (accId?: string) => void;
  onDeleteAccount: (accId: string) => void;
  onOpenPixZoomModal: (acc: Account) => void;
  onOpenCardModal: (cardId?: string) => void;
  onDeleteCard: (cardId: string) => void;
  onPayCardInvoice: (invoice: CardInvoiceSummary) => void;
  onOpenCardInvoiceModal: (cardId: string, year: number, month: number) => void;
}

export const AccountsCardsView: React.FC<AccountsCardsViewProps> = ({
  appState,
  selectedMonth,
  selectedYear,
  onOpenTransferModal,
  onOpenAccountModal,
  onDeleteAccount,
  onOpenPixZoomModal,
  onOpenCardModal,
  onDeleteCard,
  onPayCardInvoice,
  onOpenCardInvoiceModal,
}) => {
  return (
    <section id="tab-accounts" className="tab-content space-y-6">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Contas Bancárias & Carteiras</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saldos atualizados automaticamente pelos lançamentos, transferências e QR Code Pix rápido
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenTransferModal}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs"
            >
              <i className="fa-solid fa-right-left"></i> Transferir entre Contas
            </button>
            <button
              type="button"
              onClick={() => onOpenAccountModal()}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs"
            >
              <i className="fa-solid fa-plus"></i> Nova Conta
            </button>
          </div>
        </div>

        <div id="accountsGrid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {appState.accounts.length === 0 ? (
            <div className="col-span-full p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
              Nenhuma conta bancária cadastrada.
            </div>
          ) : (
            appState.accounts.map((acc) => {
              const bal = getAccountCurrentBalance(acc.id, appState.accounts, appState.transactions);
              const hasPix = !!(acc.pixKey && acc.pixKey.trim());

              return (
                <div
                  key={acc.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 relative overflow-hidden"
                >
                  <div className="absolute top-0 left-0 w-1.5 h-full" style={{ backgroundColor: acc.color }}></div>
                  <div className="flex items-start justify-between pl-2">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {acc.type}
                      </span>
                      <h3 className="font-bold text-base text-slate-900 dark:text-white mt-0.5">{acc.name}</h3>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenAccountModal(acc.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <i className="fa-solid fa-pen text-xs"></i>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAccount(acc.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <i className="fa-solid fa-trash text-xs"></i>
                      </button>
                    </div>
                  </div>
                  <div className="pl-2 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-400 block">Saldo Atual</span>
                      <span
                        className={`text-xl font-extrabold ${
                          bal >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'
                        }`}
                      >
                        {formatBRL(bal)}
                      </span>
                      {hasPix && (
                        <span
                          className="text-[10px] text-slate-400 block truncate mt-1 max-w-[160px]"
                          title={acc.pixKey}
                        >
                          <i className="fa-brands fa-pix text-teal-600 mr-1"></i>
                          {acc.pixKey}
                        </span>
                      )}
                    </div>

                    {hasPix ? (
                      <button
                        type="button"
                        onClick={() => onOpenPixZoomModal(acc)}
                        title={`Clique para ampliar ou copiar Chave Pix: ${acc.pixKey}`}
                        className="group flex flex-col items-center gap-1 p-1.5 rounded-xl bg-white border border-slate-200 dark:border-slate-700 shadow-xs hover:ring-2 hover:ring-teal-500 transition-all shrink-0"
                      >
                        <PixQrCanvas id={`qr_acc_${acc.id}`} pixKey={acc.pixKey!} accountName={acc.name} size={64} />
                        <span className="text-[9px] font-bold uppercase tracking-wider text-teal-600 group-hover:text-teal-700 flex items-center gap-0.5">
                          <i className="fa-brands fa-pix text-[9px]"></i> Pix
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenAccountModal(acc.id)}
                        title="Cadastrar chave Pix nesta conta"
                        className="w-[74px] h-[74px] rounded-xl border border-dashed border-slate-200 dark:border-slate-700 hover:border-teal-500 hover:bg-teal-50/40 dark:hover:bg-teal-950/20 flex flex-col items-center justify-center gap-1 text-[10px] text-slate-400 hover:text-teal-600 transition-colors shrink-0"
                      >
                        <i className="fa-solid fa-qrcode text-sm"></i>
                        <span className="font-medium leading-tight text-center">+ Pix QR</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Cartões de Crédito</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Controle de limite disponível, fechamento e fatura do mês selecionado
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenCardModal()}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs"
          >
            <i className="fa-solid fa-credit-card"></i> Novo Cartão
          </button>
        </div>

        <div id="cardsGrid" className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {appState.cards.length === 0 ? (
            <div className="col-span-full p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
              Nenhum cartão de crédito cadastrado.
            </div>
          ) : (
            appState.cards.map((card) => {
              const stats = getCardStats(card, appState.transactions, selectedMonth, selectedYear);
              const usedPct = card.limit > 0 ? Math.min(100, Math.round((stats.totalUsed / card.limit) * 100)) : 0;

              return (
                <div
                  key={card.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col"
                >
                  <div
                    className="p-5 text-white relative"
                    style={{ background: `linear-gradient(135deg, ${card.color}, #1e1b4b)` }}
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2.5">
                        <i className="fa-solid fa-credit-card text-lg opacity-90"></i>
                        <h3 className="font-bold text-base">{card.name}</h3>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenCardModal(card.id)}
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                        >
                          <i className="fa-solid fa-pen text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCard(card.id)}
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/80 text-white"
                        >
                          <i className="fa-solid fa-trash text-xs"></i>
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div>
                        <span className="opacity-75 block text-[11px]">Fatura do Mês Selecionado</span>
                        <span className="text-xl font-extrabold tracking-tight">{formatBRL(stats.monthInvoiceTotal)}</span>
                      </div>
                      <div className="text-right">
                        <span className="opacity-75 block text-[11px]">Limite Disponível</span>
                        <span className="text-base font-bold text-emerald-300">{formatBRL(stats.available)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                        <span>
                          Limite Utilizado: {formatBRL(stats.totalUsed)} ({usedPct}%)
                        </span>
                        <span>Total: {formatBRL(card.limit)}</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            usedPct >= 90 ? 'bg-rose-500' : 'bg-brand-600'
                          }`}
                          style={{ width: `${usedPct}%` }}
                        ></div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span>
                        <i className="fa-regular fa-calendar-xmark mr-1"></i> Fechamento:{' '}
                        <strong>Dia {String(card.closingDay).padStart(2, '0')}</strong>
                      </span>
                      <span>
                        <i className="fa-regular fa-calendar-check mr-1"></i> Vencimento:{' '}
                        <strong>Dia {String(card.dueDay).padStart(2, '0')}</strong>
                      </span>
                    </div>

                    <div className="pt-2 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Lançamentos nesta fatura ({stats.monthItems.length})
                        </p>
                        <span className="text-[10px] text-slate-400">
                          Após dia {String(card.closingDay).padStart(2, '0')} → próx. fatura
                        </span>
                      </div>
                      {stats.monthItems.length === 0 ? (
                        <p className="text-xs text-slate-400 italic">Sem compras nesta fatura.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                          {stats.monthItems.map((item) => (
                            <div
                              key={item.id}
                              className="flex justify-between items-center text-xs py-1 border-b border-slate-100 dark:border-slate-800/60 last:border-0"
                            >
                              <span className="truncate text-slate-700 dark:text-slate-300">
                                {formatDateBR(item.date).slice(0, 5)} - {item.description}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-white shrink-0 ml-2">
                                {formatBRL(item.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenCardInvoiceModal(card.id, selectedYear, selectedMonth)}
                          className="flex-1 min-w-[120px] px-3 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/15 dark:hover:bg-violet-500/25 text-violet-700 dark:text-violet-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <i className="fa-solid fa-file-invoice-dollar"></i> Ver Fatura
                        </button>

                        {stats.monthSummary && (
                          stats.isMonthPaid ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 text-xs font-semibold shrink-0">
                              <i className="fa-solid fa-circle-check"></i> Paga
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onPayCardInvoice(stats.monthSummary!)}
                              className="flex-1 min-w-[140px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                            >
                              <i className="fa-solid fa-check-double"></i> Pagar (
                              {formatBRL(stats.monthRemainingTotal)})
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
};
