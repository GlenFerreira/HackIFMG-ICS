import {
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  ScanFace,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ROLE_METADATA,
  USER_ROLES,
  type UserProfile,
  type UserRole,
} from '@school-access/shared';
import { FaceCaptureWidget } from '../components/FaceCaptureWidget';
import { RoleBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import type { ExtractedFaceData } from '../lib/faceEngine';

interface ModalFormState {
  mode: 'create' | 'edit';
  userId?: string;
  full_name: string;
  email: string;
  password: string;
  role: UserRole;
  registration_code: string;
  department_or_class: string;
  phone: string;
  is_active: boolean;
  existingAvatarUrl: string | null;
}

const EMPTY_CREATE_STATE: ModalFormState = {
  mode: 'create',
  full_name: '',
  email: '',
  password: '',
  role: 'aluno',
  registration_code: '',
  department_or_class: '',
  phone: '',
  is_active: true,
  existingAvatarUrl: null,
};

export function UsersAdminPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ModalFormState>(EMPTY_CREATE_STATE);
  const [capturedFace, setCapturedFace] = useState<ExtractedFaceData | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listUsers({
        role: roleFilter,
        search: search || undefined,
      });
      setUsers(res.users);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadUsers]);

  const openCreateModal = () => {
    setForm(EMPTY_CREATE_STATE);
    setCapturedFace(null);
    setFeedback(null);
    setModalOpen(true);
  };

  const openEditModal = (u: UserProfile) => {
    setForm({
      mode: 'edit',
      userId: u.id,
      full_name: u.full_name,
      email: u.email,
      password: '',
      role: u.role,
      registration_code: u.registration_code ?? '',
      department_or_class: u.department_or_class ?? '',
      phone: u.phone ?? '',
      is_active: u.is_active,
      existingAvatarUrl: u.avatar_url,
    });
    setCapturedFace(null);
    setFeedback(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      if (form.mode === 'create') {
        await api.createUser({
          full_name: form.full_name,
          email: form.email,
          password: form.password,
          role: form.role,
          registration_code: form.registration_code || null,
          department_or_class: form.department_or_class || null,
          phone: form.phone || null,
          is_active: form.is_active,
          face_descriptor: capturedFace?.descriptor,
          photo_base64: capturedFace?.photoBase64 ?? null,
          quality_score: capturedFace?.score ?? null,
        });
        setFeedback({ type: 'success', text: 'Usuário cadastrado com sucesso!' });
      } else if (form.userId) {
        await api.updateUser(form.userId, {
          full_name: form.full_name,
          role: form.role,
          registration_code: form.registration_code || null,
          department_or_class: form.department_or_class || null,
          phone: form.phone || null,
          is_active: form.is_active,
          password: form.password.trim().length > 0 ? form.password : undefined,
        });

        if (capturedFace) {
          await api.enrollFace({
            user_id: form.userId,
            descriptor: capturedFace.descriptor,
            photo_base64: capturedFace.photoBase64,
            quality_score: capturedFace.score,
          });
        }
        setFeedback({ type: 'success', text: 'Cadastro atualizado com sucesso!' });
      }

      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar usuário.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      await loadUsers();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Não foi possível alterar status.',
      });
    }
  };

  const handleDelete = async (u: UserProfile) => {
    if (!window.confirm(`Deseja realmente excluir o usuário "${u.full_name}"?`)) return;
    try {
      await api.deleteUser(u.id);
      await loadUsers();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao excluir usuário.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Gestão de Usuários & RBAC</h1>
          <p className="text-sm text-slate-500">
            Cadastre e gerencie porteiros, alunos, professores, administrativos e gestores.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Cadastrar Usuário
        </button>
      </div>

      {feedback && !modalOpen && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, e-mail, matrícula ou turma/setor..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              roleFilter === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todos
          </button>
          {USER_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setRoleFilter(role)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                roleFilter === role
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {ROLE_METADATA[role].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Usuário</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Matrícula / Setor</th>
                <th className="px-4 py-3">Biometria Facial</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-400">
                    {loading ? 'Carregando usuários...' : 'Nenhum usuário encontrado.'}
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {u.avatar_url ? (
                          <img
                            src={u.avatar_url}
                            alt={u.full_name}
                            className="h-10 w-10 rounded-full border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
                            {u.full_name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-slate-900">{u.full_name}</p>
                          <p className="text-xs text-slate-500">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <RoleBadge role={u.role} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p className="font-medium text-slate-800">{u.registration_code || '—'}</p>
                      <p className="text-slate-500">{u.department_or_class || '—'}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {u.has_face_enrolled ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Cadastrada
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                          <ScanFace className="h-3.5 w-3.5" />
                          Pendente
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.is_active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {u.is_active ? 'Ativo' : 'Bloqueado'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          title="Editar dados e biometria"
                          className="rounded-lg p-2 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        {u.id !== currentUser?.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(u)}
                              title={u.is_active ? 'Desativar acesso' : 'Reativar acesso'}
                              className="rounded-lg p-2 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                            >
                              {u.is_active ? (
                                <UserX className="h-4 w-4" />
                              ) : (
                                <UserCheck className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(u)}
                              title="Excluir usuário"
                              className="rounded-lg p-2 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Criar / Editar */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">
                {form.mode === 'create' ? 'Cadastrar Novo Usuário' : 'Editar Usuário & Biometria'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="grid gap-6 p-6 lg:grid-cols-2">
              <div className="space-y-4">
                {feedback?.type === 'error' && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {feedback.text}
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Perfil de Acesso (RBAC) *
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_METADATA[r].label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {ROLE_METADATA[form.role].description}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      E-mail *
                    </label>
                    <input
                      type="email"
                      required
                      disabled={form.mode === 'edit'}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {form.mode === 'create' ? 'Senha Inicial *' : 'Nova Senha (opcional)'}
                    </label>
                    <input
                      type="password"
                      required={form.mode === 'create'}
                      minLength={6}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder={form.mode === 'edit' ? 'Deixe vazio para manter' : 'Mín. 6 caracteres'}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {ROLE_METADATA[form.role].registrationLabel}
                    </label>
                    <input
                      type="text"
                      value={form.registration_code}
                      onChange={(e) => setForm({ ...form, registration_code: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {ROLE_METADATA[form.role].departmentLabel}
                    </label>
                    <input
                      type="text"
                      value={form.department_or_class}
                      onChange={(e) => setForm({ ...form, department_or_class: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Telefone
                    </label>
                    <input
                      type="text"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.is_active}
                        onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Acesso Ativo na Portaria
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Biometria Facial (Opcional — 1 Foto)
                  </p>
                  <FaceCaptureWidget
                    compact
                    existingPhotoUrl={form.existingAvatarUrl}
                    onCaptured={(data) => setCapturedFace(data)}
                  />
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {form.mode === 'create' ? 'Criar Usuário' : 'Salvar Alterações'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
