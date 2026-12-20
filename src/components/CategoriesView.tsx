import React from 'react';
import { AppState } from '../types';
import { formatBRL, getTransactionsForMonth } from '../utils/finance';

interface CategoriesViewProps {
  appState: AppState;
  selectedMonth: number;
  selectedYear: number;
  onOpenCategoryModal: (catId?: string) => void;
  onDeleteCategory: (catId: string) => void;
}

export const CategoriesView: React.FC<CategoriesViewProps> = ({
  appState,
  selectedMonth,
  selectedYear,
  onOpenCategoryModal,
  onDeleteCategory,
}) => {
  const monthTxs = getTransactionsForMonth(appState.transactions, selectedMonth, selectedYear);

  const totalByCat: Record<string, number> = {};
  monthTxs.forEach((tx) => {
    if (tx.isInstallmentParent || tx.isTransfer) return;
    totalByCat[tx.categoryId] = (totalByCat[tx.categoryId] || 0) + Number(tx.amount);
  });

  return (
    <section id="tab-categories" className="tab-content space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Categorias</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Gerencie suas categorias de receitas e despesas</p>
        </div>
        <button
          type="button"
          onClick={() => onOpenCategoryModal()}
          className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 self-start sm:self-auto shadow-xs"
        >
          <i className="fa-solid fa-plus"></i> Nova Categoria
        </button>
      </div>

      <div id="categoriesGrid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {appState.categories.length === 0 ? (
          <div className="col-span-full p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
            Nenhuma categoria cadastrada.
          </div>
        ) : (
          appState.categories.map((cat) => {
            const monthTotal = totalByCat[cat.id] || 0;
            const isIncome = cat.type === 'income';

            return (
              <div
                key={cat.id}
                className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm shadow-xs"
                      style={{ backgroundColor: cat.color }}
                    >
                      <i className={`fa-solid ${cat.icon}`}></i>
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">{cat.name}</h3>
                      <span
                        className={`text-[11px] font-medium ${
                          isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isIncome ? 'Receita' : 'Despesa'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenCategoryModal(cat.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <i className="fa-solid fa-pen text-xs"></i>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCategory(cat.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <i className="fa-solid fa-trash text-xs"></i>
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Movimentado no mês</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{formatBRL(monthTotal)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
