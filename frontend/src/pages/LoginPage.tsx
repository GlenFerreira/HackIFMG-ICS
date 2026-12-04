import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ScanFace,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getDefaultRouteForRole,
  ROLE_METADATA,
  SELF_REGISTERABLE_ROLES,
  type SelfRegisterableRole,
} from '@school-access/shared';
import { FaceCaptureWidget } from '../components/FaceCaptureWidget';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, type HealthResponse } from '../lib/api';
import type { ExtractedFaceData } from '../lib/faceEngine';

const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@escola.com', password: 'Password123!' },
  { label: 'Portaria', email: 'portaria@escola.com', password: 'Password123!' },
  { label: 'Aluno', email: 'aluno@escola.com', password: 'Password123!' },
  { label: 'Professor', email: 'professor@escola.com', password: 'Password123!' },
  { label: 'Administrativo', email: 'staff@escola.com', password: 'Password123!' },
];

export function LoginPage() {
  const { user, login, applySession, schoolName } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [allowSelfRegister, setAllowSelfRegister] = useState(true);

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<SelfRegisterableRole>('aluno');
  const [regCode, setRegCode] = useState('');
  const [regDept, setRegDept] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [capturedFace, setCapturedFace] = useState<ExtractedFaceData | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(getDefaultRouteForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    api
      .health()
      .then((res) => setHealth(res))
      .catch(() => setHealth(null));

    api
      .getSettings()
      .then(({ settings }) => {
        if (typeof settings.allow_self_registration === 'boolean') {
          setAllowSelfRegister(settings.allow_self_registration);
        }
      })
      .catch(() => undefined);
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const loggedUser = await login(email, password);
      navigate(getDefaultRouteForRole(loggedUser.role), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao entrar no sistema.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const session = await api.register({
        full_name: regName,
        email: regEmail,
        password: regPassword,
        role: regRole,
        registration_code: regCode || undefined,
        department_or_class: regDept || undefined,
        phone: regPhone || undefined,
        face_descriptor: capturedFace?.descriptor,
        photo_base64: capturedFace?.photoBase64 ?? null,
        quality_score: capturedFace?.score ?? null,
      });
      applySession(session);
      navigate(getDefaultRouteForRole(session.user.role), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível concluir o cadastro.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-4 py-10">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/30">
            <ScanFace className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {schoolName}
          </h1>
          <p className="mt-1 text-sm text-indigo-200">
            Sistema Escolar de Controle de Acesso por Reconhecimento Facial
          </p>
        </div>

        {health && !health.ok && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-400/40 bg-amber-500/15 p-4 text-sm text-amber-100">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div>
              <p className="font-semibold">Configuração do Supabase pendente</p>
              <p className="mt-1 text-xs text-amber-200/90">{health.message}</p>
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="grid border-b border-slate-200 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 py-4 text-sm font-semibold transition ${
                tab === 'login'
                  ? 'border-b-2 border-indigo-600 bg-indigo-50/40 text-indigo-700'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Acessar Minha Conta
            </button>
            <button
              type="button"
              disabled={!allowSelfRegister}
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 py-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                tab === 'register'
                  ? 'border-b-2 border-indigo-600 bg-indigo-50/40 text-indigo-700'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <UserPlus className="h-4 w-4" />
              Primeiro Cadastro (Aluno / Prof. / Admin)
            </button>
          </div>

          <div className="p-6 sm:p-8">
            {error && (
              <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {error}
              </div>
            )}

            {tab === 'login' ? (
              <div className="mx-auto max-w-md space-y-6">
                <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      E-mail Escolar
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu.nome@escola.com"
                        className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Senha
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Entrar no Sistema
                  </button>
                </form>

                {health?.provider === 'memory' && (
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4">
                    <p className="mb-2 text-xs font-semibold text-indigo-900">
                      Modo Local de Demonstração — Contas Rápidas:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {DEMO_ACCOUNTS.map((acc) => (
                        <button
                          key={acc.email}
                          type="button"
                          onClick={() => {
                            setEmail(acc.email);
                            setPassword(acc.password);
                          }}
                          className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-600 hover:text-white"
                        >
                          {acc.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={(e) => void handleRegister(e)} className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">1. Seus Dados Escolares</h2>
                    <p className="text-xs text-slate-500">
                      Cadastre seus dados e sua foto facial uma única vez para acessar a portaria somente com o rosto.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Tipo de Perfil
                    </label>
                    <select
                      value={regRole}
                      onChange={(e) => setRegRole(e.target.value as SelfRegisterableRole)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    >
                      {SELF_REGISTERABLE_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {ROLE_METADATA[role].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nome Completo *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Ex: Maria Clara Oliveira"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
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
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="email@escola.com"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Senha *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Mín. 6 caracteres"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        {ROLE_METADATA[regRole].registrationLabel}
                      </label>
                      <input
                        type="text"
                        value={regCode}
                        onChange={(e) => setRegCode(e.target.value)}
                        placeholder="Ex: RA-2026099"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        {ROLE_METADATA[regRole].departmentLabel}
                      </label>
                      <input
                        type="text"
                        value={regDept}
                        onChange={(e) => setRegDept(e.target.value)}
                        placeholder={regRole === 'aluno' ? 'Ex: 2º Ano B' : 'Ex: Biologia / Secretaria'}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="(11) 99999-9999"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                </div>

                <div className="flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-slate-900">
                        2. Cadastro do Rosto (1 Foto)
                      </h2>
                      {capturedFace && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pronto
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Tire 1 foto pela webcam ou envie uma foto frontal. Você poderá atualizar depois em &ldquo;Meu Cadastro&rdquo;.
                    </p>
                    <FaceCaptureWidget
                      compact
                      onCaptured={(data) => setCapturedFace(data)}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {capturedFace
                      ? 'Concluir Cadastro com Biometria Facial'
                      : 'Concluir Cadastro (Cadastrar Rosto Depois)'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
