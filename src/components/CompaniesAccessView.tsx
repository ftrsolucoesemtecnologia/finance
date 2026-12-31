import React, { useMemo, useState } from 'react';
import {
  AuthorizedEmailRecord,
  CompanyRecord,
  PlatformAdminRecord,
  WorkspaceAccessRole,
} from '../types';
import { BOOTSTRAP_MASTER_EMAILS, normalizeEmail } from '../firebase';

interface CompaniesAccessViewProps {
  currentUserEmail: string;
  currentUserUid: string;
  activeWorkspaceUid: string;
  companies: CompanyRecord[];
  authorizedEmails: AuthorizedEmailRecord[];
  platformAdmins: PlatformAdminRecord[];
  onSwitchWorkspace: (workspaceUid: string, companyName: string | null) => void;
  onCreateCompany: (params: {
    name: string;
    adminEmail: string;
    adminName: string;
  }) => Promise<void>;
  onToggleCompanyStatus: (company: CompanyRecord) => Promise<void>;
  onDeleteCompany: (company: CompanyRecord) => Promise<void>;
  onUpsertAuthorizedEmail: (params: {
    email: string;
    name: string;
    companyId: string;
    role: WorkspaceAccessRole;
  }) => Promise<void>;
  onToggleAuthorizedEmailStatus: (entry: AuthorizedEmailRecord) => Promise<void>;
  onDeleteAuthorizedEmail: (entry: AuthorizedEmailRecord) => Promise<void>;
  onAddPlatformAdmin: (params: { email: string; name: string }) => Promise<void>;
  onDeletePlatformAdmin: (admin: PlatformAdminRecord) => Promise<void>;
  onShowToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const isValidEmail = (value: string): boolean => {
  const clean = normalizeEmail(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
};

export const CompaniesAccessView: React.FC<CompaniesAccessViewProps> = ({
  currentUserEmail,
  currentUserUid,
  activeWorkspaceUid,
  companies,
  authorizedEmails,
  platformAdmins,
  onSwitchWorkspace,
  onCreateCompany,
  onToggleCompanyStatus,
  onDeleteCompany,
  onUpsertAuthorizedEmail,
  onToggleAuthorizedEmailStatus,
  onDeleteAuthorizedEmail,
  onAddPlatformAdmin,
  onDeletePlatformAdmin,
  onShowToast,
}) => {
  // Card 1: Create Company
  const [companyName, setCompanyName] = useState('');
  const [companyAdminEmail, setCompanyAdminEmail] = useState('');
  const [companyAdminName, setCompanyAdminName] = useState('');
  const [isCreatingCompany, setIsCreatingCompany] = useState(false);

  // Card 2: Authorized Gmail by Company
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserCompanyId, setNewUserCompanyId] = useState<string>('');
  const [newUserRole, setNewUserRole] = useState<WorkspaceAccessRole>('secondary');
  const [isSavingUser, setIsSavingUser] = useState(false);

  // Card 3: Platform Masters
  const [newMasterEmail, setNewMasterEmail] = useState('');
  const [newMasterName, setNewMasterName] = useState('');
  const [isSavingMaster, setIsSavingMaster] = useState(false);

  const companyNameMap = useMemo(() => {
    const map = new Map<string, string>();
    companies.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [companies]);

  const filteredEmails = useMemo(() => {
    if (companyFilter === 'all') return authorizedEmails;
    if (companyFilter === 'individual') {
      return authorizedEmails.filter((item) => !item.companyId);
    }
    return authorizedEmails.filter((item) => item.companyId === companyFilter);
  }, [authorizedEmails, companyFilter]);

  const totalMasters = BOOTSTRAP_MASTER_EMAILS.length + platformAdmins.length;
  const isUsingMasterPersonal = activeWorkspaceUid === currentUserUid;

  const handleSubmitCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = companyName.trim();
    const trimmedEmail = normalizeEmail(companyAdminEmail);
    const trimmedAdminName = companyAdminName.trim();

    if (!trimmedName) {
      onShowToast('Informe o nome da empresa.', 'error');
      return;
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      onShowToast('Informe um e-mail Gmail válido para o administrador.', 'error');
      return;
    }

    setIsCreatingCompany(true);
    try {
      await onCreateCompany({
        name: trimmedName,
        adminEmail: trimmedEmail,
        adminName: trimmedAdminName,
      });
      setCompanyName('');
      setCompanyAdminEmail('');
      setCompanyAdminName('');
    } finally {
      setIsCreatingCompany(false);
    }
  };

  const handleSubmitAuthorizedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = normalizeEmail(newUserEmail);
    if (!isValidEmail(trimmedEmail)) {
      onShowToast('Informe um e-mail Gmail válido.', 'error');
      return;
    }

    setIsSavingUser(true);
    try {
      await onUpsertAuthorizedEmail({
        email: trimmedEmail,
        name: newUserName.trim(),
        companyId: newUserCompanyId,
        role: newUserRole,
      });
      setNewUserEmail('');
      setNewUserName('');
      setNewUserRole('secondary');
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleSubmitPlatformAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = normalizeEmail(newMasterEmail);
    if (!isValidEmail(trimmedEmail)) {
      onShowToast('Informe um e-mail Google válido para o novo Master.', 'error');
      return;
    }
    if ((BOOTSTRAP_MASTER_EMAILS as readonly string[]).includes(trimmedEmail)) {
      onShowToast('Este e-mail já é um proprietário Master permanente.', 'info');
      return;
    }

    setIsSavingMaster(true);
    try {
      await onAddPlatformAdmin({
        email: trimmedEmail,
        name: newMasterName.trim(),
      });
      setNewMasterEmail('');
      setNewMasterName('');
    } finally {
      setIsSavingMaster(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Empresas &amp; Controle de Acesso
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
          Novos clientes que entrarem com Google pela primeira vez criam seu próprio ambiente de Administrador automaticamente. Acompanhe, gerencie ou suspenda empresas e acessos abaixo.
        </p>
      </div>

      {/* Card 1: Empresas / Clientes (Bancos Isolados) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-building text-base"></i>
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Empresas / Clientes (Bancos Isolados)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Não é necessário pré-liberar clientes: o primeiro acesso já cria a empresa como Administrador. Você também pode criar ou ajustar empresas manualmente aqui.
              </p>
            </div>
          </div>
          <span className="self-start text-[11px] font-semibold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shrink-0">
            {companies.length} empresa(s)
          </span>
        </div>

        <form onSubmit={handleSubmitCompany} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Nome da empresa
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Nome da empresa (ex.: Empresa do Thales)"
              maxLength={100}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Gmail do Administrador Principal (opcional)
            </label>
            <input
              type="email"
              value={companyAdminEmail}
              onChange={(e) => setCompanyAdminEmail(e.target.value)}
              placeholder="Gmail do Administrador Principal (opcional)"
              maxLength={140}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Nome do Admin
            </label>
            <input
              type="text"
              value={companyAdminName}
              onChange={(e) => setCompanyAdminName(e.target.value)}
              placeholder="Nome do Admin"
              maxLength={100}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isCreatingCompany}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isCreatingCompany ? (
                <i className="fa-solid fa-spinner fa-spin"></i>
              ) : (
                <i className="fa-solid fa-plus text-xs"></i>
              )}
              <span>Criar Empresa</span>
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {/* Meu Ambiente Pessoal (Master) */}
          <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <i className="fa-solid fa-crown text-amber-500 text-sm shrink-0"></i>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  Meu Ambiente Pessoal (Master)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Exclusivo de {currentUserEmail} — invisível para clientes
                </p>
              </div>
            </div>
            {isUsingMasterPersonal ? (
              <span className="self-start sm:self-center text-[11px] font-semibold px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 shrink-0">
                Em uso agora
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onSwitchWorkspace(currentUserUid, null)}
                className="self-start sm:self-center text-xs font-semibold px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                Voltar ao meu ambiente
              </button>
            )}
          </div>

          {/* Lista de Empresas */}
          {companies.length === 0 ? (
            <div className="py-5 px-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/70 dark:border-slate-700/60 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma empresa criada ainda. Preencha o nome acima e o Gmail do administrador principal para começar.
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden">
              {companies.map((comp) => {
                const isActive = activeWorkspaceUid === comp.workspaceUid;
                const isSuspended = comp.status === 'suspended';
                return (
                  <div
                    key={comp.id}
                    className="p-4 bg-white dark:bg-slate-900 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isSuspended
                            ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
                            : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
                        }`}
                      >
                        <i className="fa-solid fa-building text-xs"></i>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                            {comp.name}
                          </p>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isSuspended
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            }`}
                          >
                            {isSuspended ? 'Suspensa' : 'Ativa'}
                          </span>
                          {isActive && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                              Em uso agora
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {comp.adminEmail
                            ? `Admin: ${comp.adminName ? `${comp.adminName} · ` : ''}${comp.adminEmail}`
                            : 'Sem e-mail de administrador vinculado'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSwitchWorkspace(comp.workspaceUid, comp.name)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <i className="fa-solid fa-arrow-right-to-bracket mr-1.5 text-[11px]"></i>
                          Acessar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onToggleCompanyStatus(comp)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          isSuspended
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                        }`}
                      >
                        {isSuspended ? 'Reativar' : 'Suspender'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteCompany(comp)}
                        title="Excluir registro da empresa"
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <i className="fa-solid fa-trash-can text-xs"></i>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Card 2: Usuários Gmail por Empresa */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-envelope-circle-check text-base"></i>
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Usuários Gmail por Empresa
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Vincule cada Gmail à empresa correta e defina se é Administrador Principal ou Usuário Secundário.
              </p>
            </div>
          </div>

          <select
            aria-label="Filtrar por empresa"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className="self-start sm:self-center px-3 py-1.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer"
          >
            <option value="all">Todas ({authorizedEmails.length})</option>
            <option value="individual">
              Individual ({authorizedEmails.filter((item) => !item.companyId).length})
            </option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({authorizedEmails.filter((item) => item.companyId === c.id).length})
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleSubmitAuthorizedEmail} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              E-mail Gmail
            </label>
            <input
              type="email"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="ex.: cliente@gmail.com"
              maxLength={140}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
          <div className="md:col-span-3 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Nome / identificação
            </label>
            <input
              type="text"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Nome / identificação"
              maxLength={100}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Empresa
            </label>
            <select
              value={newUserCompanyId}
              onChange={(e) => setNewUserCompanyId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 cursor-pointer"
            >
              <option value="">Individual</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Nível de Acesso
            </label>
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as WorkspaceAccessRole)}
              className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 cursor-pointer"
            >
              <option value="secondary">Secundário</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isSavingUser}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isSavingUser ? (
                <i className="fa-solid fa-spinner fa-spin"></i>
              ) : (
                <i className="fa-solid fa-plus text-xs"></i>
              )}
              <span>Liberar</span>
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {/* Bootstrap Master visibility row */}
          <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <i className="fa-solid fa-crown text-amber-500 text-sm shrink-0"></i>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  {BOOTSTRAP_MASTER_EMAILS[0]}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Proprietário Master (Bootstrap) — invisível nas listas dos clientes
                </p>
              </div>
            </div>
            <span className="self-start sm:self-center text-[11px] font-semibold px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 shrink-0">
              Master
            </span>
          </div>

          {filteredEmails.length === 0 ? (
            <div className="py-5 px-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/70 dark:border-slate-700/60 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhum e-mail encontrado neste filtro.
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden">
              {filteredEmails.map((entry) => {
                const isSuspended = entry.status === 'suspended';
                const linkedCompany = entry.companyId
                  ? companyNameMap.get(entry.companyId) || 'Empresa removida'
                  : 'Individual';
                return (
                  <div
                    key={entry.id}
                    className="p-4 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {entry.email}
                        </p>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            entry.role === 'admin'
                              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {entry.role === 'admin' ? 'Administrador' : 'Secundário'}
                        </span>
                        {isSuspended && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                            Suspenso
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {entry.name ? `${entry.name} · ` : ''}
                        {linkedCompany}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onToggleAuthorizedEmailStatus(entry)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          isSuspended
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                        }`}
                      >
                        {isSuspended ? 'Reativar' : 'Suspender'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteAuthorizedEmail(entry)}
                        title="Remover acesso deste e-mail"
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <i className="fa-solid fa-trash-can text-xs"></i>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Card 3: Administradores da Plataforma (Master) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-shield-halved text-base"></i>
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Administradores da Plataforma (Master)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Delegue acesso global de gestão da plataforma a sócios ou equipe técnica sem depender apenas da configuração inicial.
              </p>
            </div>
          </div>
          <span className="self-start text-[11px] font-semibold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shrink-0">
            {totalMasters} Master(s)
          </span>
        </div>

        <form onSubmit={handleSubmitPlatformAdmin} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              E-mail Google do novo Master
            </label>
            <input
              type="email"
              value={newMasterEmail}
              onChange={(e) => setNewMasterEmail(e.target.value)}
              placeholder="E-mail Google do novo Master"
              maxLength={140}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Nome / função (ex.: Sócio, CTO)
            </label>
            <input
              type="text"
              value={newMasterName}
              onChange={(e) => setNewMasterName(e.target.value)}
              placeholder="Nome / função (ex.: Sócio, CTO)"
              maxLength={100}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={isSavingMaster}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isSavingMaster ? (
                <i className="fa-solid fa-spinner fa-spin"></i>
              ) : (
                <i className="fa-solid fa-plus text-xs"></i>
              )}
              <span>Adicionar Master</span>
            </button>
          </div>
        </form>

        <div className="space-y-2.5">
          {BOOTSTRAP_MASTER_EMAILS.map((email) => (
            <div
              key={email}
              className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex items-center gap-3 min-w-0">
                <i className="fa-solid fa-crown text-amber-500 text-sm shrink-0"></i>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    {email}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Proprietário Bootstrap (permanente)
                  </p>
                </div>
              </div>
              <span className="self-start sm:self-center text-[11px] font-semibold px-3 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 shrink-0">
                Bootstrap
              </span>
            </div>
          ))}

          {platformAdmins.map((admin) => (
            <div
              key={admin.id}
              className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <i className="fa-solid fa-user-shield text-amber-600 dark:text-amber-400 text-sm shrink-0"></i>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    {admin.email}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {admin.name ? `${admin.name} · ` : ''}Adicionado por {admin.addedBy || 'Master'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-semibold px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30">
                  Master
                </span>
                <button
                  type="button"
                  onClick={() => void onDeletePlatformAdmin(admin)}
                  title="Remover administrador Master"
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <i className="fa-solid fa-trash-can text-xs"></i>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
