import React from 'react';
import { AppState } from '../types';
import { formatDateBR, getTargetName, getTransactionsForMonth, toISODate } from '../utils/finance';

interface BackupViewProps {
  appState: AppState;
  selectedMonth: number;
  selectedYear: number;
  onRestoreState: (newState: AppState) => void;
  onShowToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  appState,
  selectedMonth,
  selectedYear,
  onRestoreState,
  onShowToast,
}) => {
  const handleExportCSV = (scope: 'month' | 'all') => {
    const list = (
      scope === 'month'
        ? getTransactionsForMonth(appState.transactions, selectedMonth, selectedYear)
        : [...appState.transactions].sort((a, b) => b.date.localeCompare(a.date))
    ).filter((t) => !t.isInstallmentParent && !(t.isTransfer && t.transferRole === 'destination'));

    if (list.length === 0) {
      onShowToast('Não há transações para exportar neste escopo.', 'info');
      return;
    }

    const headers = ['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta/Cartão', 'Status', 'Valor (R$)'];
    const rows = list.map((tx) => {
      if (tx.isTransfer) {
        const fromAcc = appState.accounts.find((a) => a.id === tx.targetId)?.name || 'Origem';
        const toAcc = appState.accounts.find((a) => a.id === tx.transferPeerAccountId)?.name || 'Destino';
        const valorFormatado = Number(tx.amount).toFixed(2).replace('.', ',');
        return [
          formatDateBR(tx.date),
          `"${tx.description.replace(/"/g, '""')}"`,
          'Transferência',
          '"Transferência entre Contas"',
          `"${fromAcc} -> ${toAcc}"`,
          'Concluída',
          valorFormatado,
        ].join(';');
      }

      const cat = appState.categories.find((c) => c.id === tx.categoryId)?.name || 'Outros';
      const target = getTargetName(tx, appState.accounts, appState.cards).replace('💳 ', '');
      const tipo = tx.type === 'income' ? 'Receita' : 'Despesa';
      const status = tx.status === 'paid' ? 'Pago/Recebido' : 'Pendente';
      const valorFormatado = Number(tx.amount).toFixed(2).replace('.', ',');
      return [
        formatDateBR(tx.date),
        `"${tx.description.replace(/"/g, '""')}"`,
        tipo,
        `"${cat}"`,
        `"${target}"`,
        status,
        valorFormatado,
      ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ftrfinance_${
      scope === 'month' ? `${selectedYear}_${String(selectedMonth + 1).padStart(2, '0')}` : 'completo'
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Planilha CSV exportada com sucesso!');
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_ftrfinance_${toISODate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Backup JSON baixado com sucesso!');
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(String(event.target?.result || ''));
        if (!parsed.accounts || !parsed.transactions || !parsed.categories) {
          throw new Error('Estrutura de arquivo inválida.');
        }
        onRestoreState({
          isSeedData: false,
          accounts: parsed.accounts || [],
          cards: parsed.cards || [],
          categories: (parsed.categories || []).map(({ budget: _budget, ...rest }: Record<string, unknown>) => rest),
          transactions: parsed.transactions || [],
        });
        onShowToast('Backup restaurado com sucesso!');
      } catch {
        onShowToast('Falha ao importar JSON: arquivo inválido.', 'error');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <section id="tab-backup" className="tab-content space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Exportação & Backup de Dados</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Exporte planilhas para Excel ou salve uma cópia de segurança completa do sistema
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xl mb-4">
              <i className="fa-solid fa-file-csv"></i>
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Exportar Planilha (CSV / Excel)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              Gera um arquivo <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">.csv</code> compatível
              com Microsoft Excel e Google Sheets (codificação UTF-8 BOM e separador ponto e vírgula).
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => handleExportCSV('month')}
              className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
            >
              <i className="fa-solid fa-download mr-1.5"></i> Exportar Mês Atual
            </button>
            <button
              type="button"
              onClick={() => handleExportCSV('all')}
              className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors"
            >
              <i className="fa-solid fa-table mr-1.5"></i> Exportar Tudo
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center text-xl mb-4">
              <i className="fa-solid fa-database"></i>
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Backup & Restauração (JSON)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              Salve todas as suas contas, cartões, categorias e transações em um arquivo JSON ou restaure um backup
              anterior.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleExportJSON}
              className="flex-1 py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition-colors"
            >
              <i className="fa-solid fa-cloud-arrow-down mr-1.5"></i> Baixar Backup JSON
            </button>
            <label className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors text-center cursor-pointer">
              <i className="fa-solid fa-cloud-arrow-up mr-1.5"></i> Restaurar JSON
              <input type="file" id="importJsonInput" accept=".json" onChange={handleImportJSON} className="hidden" />
            </label>
          </div>
        </div>
      </div>
    </section>
  );
};
