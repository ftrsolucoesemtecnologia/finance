import { Account, AppState, Category, CreditCard, Transaction } from '../types';
import { toISODate } from './finance';

export function createSeedData(): AppState {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  const helperDate = (monthOffset: number, day: number) => {
    const d = new Date(y, m + monthOffset, Math.min(day, 28));
    return toISODate(d);
  };

  const categories: Category[] = [
    { id: 'cat_sal', name: 'Salário', type: 'income', icon: 'fa-money-bill-wave', color: '#10b981' },
    { id: 'cat_inv', name: 'Investimentos', type: 'income', icon: 'fa-chart-line', color: '#06b6d4' },
    { id: 'cat_ali', name: 'Alimentação', type: 'expense', icon: 'fa-utensils', color: '#f97316' },
    { id: 'cat_mor', name: 'Moradia', type: 'expense', icon: 'fa-house', color: '#0284c7' },
    { id: 'cat_tra', name: 'Transporte', type: 'expense', icon: 'fa-car', color: '#3b82f6' },
    { id: 'cat_laz', name: 'Lazer', type: 'expense', icon: 'fa-gamepad', color: '#ec4899' },
    { id: 'cat_sau', name: 'Saúde', type: 'expense', icon: 'fa-heart-pulse', color: '#ef4444' },
    { id: 'cat_edu', name: 'Educação', type: 'expense', icon: 'fa-graduation-cap', color: '#8b5cf6' },
  ];

  const accounts: Account[] = [
    { id: 'acc_nu', name: 'Conta Digital Nubank', type: 'Conta Corrente', initialBalance: 3200.0, pixKey: 'contato@ftrfinance.com.br', color: '#8b5cf6' },
    { id: 'acc_itau', name: 'Itaú Personalité', type: 'Conta Corrente', initialBalance: 4850.0, pixKey: '+5538999999999', color: '#f97316' },
    { id: 'acc_cart', name: 'Carteira Física', type: 'Carteira', initialBalance: 350.0, pixKey: '', color: '#10b981' },
    { id: 'acc_xp', name: 'Corretora XP', type: 'Investimentos', initialBalance: 15400.0, pixKey: '', color: '#0ea5e9' },
  ];

  const cards: CreditCard[] = [
    { id: 'card_nu', name: 'Nubank Mastercard', limit: 6500.0, closingDay: 25, dueDay: 5, color: '#7c3aed' },
    { id: 'card_visa', name: 'Visa Infinite', limit: 12000.0, closingDay: 18, dueDay: 28, color: '#1e293b' },
  ];

  const transactions: Transaction[] = [
    { id: 'tx_1', description: 'Salário Mensal CLT', amount: 6800.0, type: 'income', date: helperDate(0, 5), categoryId: 'cat_sal', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
    { id: 'tx_2', description: 'Dividendos FIIs', amount: 420.5, type: 'income', date: helperDate(0, 15), categoryId: 'cat_inv', targetType: 'account', targetId: 'acc_xp', status: 'paid' },
    { id: 'tx_3', description: 'Aluguel + Condomínio', amount: 1850.0, type: 'expense', date: helperDate(0, 10), categoryId: 'cat_mor', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
    { id: 'tx_4', description: 'Supermercado Mensal', amount: 780.4, type: 'expense', date: helperDate(0, 8), categoryId: 'cat_ali', targetType: 'card', targetId: 'card_nu', status: 'paid' },
    { id: 'tx_5', description: 'Restaurante Fim de Semana', amount: 245.0, type: 'expense', date: helperDate(0, 14), categoryId: 'cat_ali', targetType: 'card', targetId: 'card_nu', status: 'paid' },
    { id: 'tx_6', description: 'Combustível & Estacionamento', amount: 380.0, type: 'expense', date: helperDate(0, 12), categoryId: 'cat_tra', targetType: 'card', targetId: 'card_visa', status: 'paid' },
    { id: 'tx_7', description: 'Academia & Suplementos', amount: 290.0, type: 'expense', date: helperDate(0, 7), categoryId: 'cat_sau', targetType: 'card', targetId: 'card_nu', status: 'paid' },
    { id: 'tx_8', description: 'Curso Pós-Graduação', amount: 390.0, type: 'expense', date: helperDate(0, 18), categoryId: 'cat_edu', targetType: 'account', targetId: 'acc_nu', status: 'paid' },
    { id: 'tx_9', description: 'Cinema e Streaming', amount: 165.9, type: 'expense', date: helperDate(0, 16), categoryId: 'cat_laz', targetType: 'card', targetId: 'card_nu', status: 'paid' },
    { id: 'tx_10', description: 'Conta de Energia Elétrica', amount: 235.8, type: 'expense', date: toISODate(new Date(y, m, Math.min(now.getDate() + 2, 28))), categoryId: 'cat_mor', targetType: 'account', targetId: 'acc_nu', status: 'pending' },
    { id: 'tx_11', description: 'Internet Fibra 600MB', amount: 119.9, type: 'expense', date: toISODate(new Date(y, m, Math.min(now.getDate() + 4, 28))), categoryId: 'cat_mor', targetType: 'account', targetId: 'acc_nu', status: 'pending' },

    { id: 'tx_m1_1', description: 'Salário Mensal', amount: 6800.0, type: 'income', date: helperDate(-1, 5), categoryId: 'cat_sal', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
    { id: 'tx_m1_2', description: 'Despesas Gerais Mês Anterior', amount: 4620.0, type: 'expense', date: helperDate(-1, 15), categoryId: 'cat_mor', targetType: 'account', targetId: 'acc_itau', status: 'paid' },

    { id: 'tx_m2_1', description: 'Salário + Freela', amount: 7450.0, type: 'income', date: helperDate(-2, 5), categoryId: 'cat_sal', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
    { id: 'tx_m2_2', description: 'Despesas Gerais', amount: 4980.0, type: 'expense', date: helperDate(-2, 12), categoryId: 'cat_ali', targetType: 'account', targetId: 'acc_nu', status: 'paid' },

    { id: 'tx_m3_1', description: 'Salário Mensal', amount: 6500.0, type: 'income', date: helperDate(-3, 5), categoryId: 'cat_sal', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
    { id: 'tx_m3_2', description: 'Despesas Gerais', amount: 4310.0, type: 'expense', date: helperDate(-3, 18), categoryId: 'cat_tra', targetType: 'account', targetId: 'acc_nu', status: 'paid' },

    { id: 'tx_m4_1', description: 'Salário Mensal', amount: 6500.0, type: 'income', date: helperDate(-4, 5), categoryId: 'cat_sal', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
    { id: 'tx_m4_2', description: 'Despesas Gerais', amount: 5290.0, type: 'expense', date: helperDate(-4, 20), categoryId: 'cat_laz', targetType: 'account', targetId: 'acc_itau', status: 'paid' },

    { id: 'tx_m5_1', description: 'Salário Mensal', amount: 6500.0, type: 'income', date: helperDate(-5, 5), categoryId: 'cat_sal', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
    { id: 'tx_m5_2', description: 'Despesas Gerais', amount: 4150.0, type: 'expense', date: helperDate(-5, 14), categoryId: 'cat_mor', targetType: 'account', targetId: 'acc_itau', status: 'paid' },
  ];

  return {
    isSeedData: true,
    accounts,
    cards,
    categories,
    transactions,
  };
}
