import {
  Camera,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ROLE_METADATA,
  USER_ROLES,
  type AccessLog,
  type AccessStats,
} from '@school-access/shared';
import {
  AccessStatusBadge,
  DirectionBadge,
  RoleBadge,
} from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export function DashboardPage() {
  const { can } = useAuth();
  const [stats, setStats] = useState<AccessStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<AccessLog[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsRes, logsRes] = await Promise.all([
        api.getStats(),
        api.listAccessLogs({ limit: 8 }),
      ]);
      setStats(statsRes.stats);
      setRecentLogs(logsRes.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const enrollmentRate =
    stats && stats.totalUsers > 0
      ? Math.round((stats.enrolledFaces / stats.totalUsers) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Visão Geral da Portaria</h1>
          <p className="text-sm text-slate-500">
            Acompanhe biometrias cadastradas e acessos escolares em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          {can('gate:operate') && (
            <Link
              to="/portaria"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Camera className="h-4 w-4" />
              Abrir Terminal da Portaria
            </Link>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Usuários Cadastrados
            </span>
            <Users className="h-5 w-5 text-indigo-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">{stats?.totalUsers ?? '—'}</p>
          <p className="mt-1 text-xs text-slate-500">Comunidade escolar ativa</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Biometrias Faciais
            </span>
            <ScanFace className="h-5 w-5 text-sky-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">{stats?.enrolledFaces ?? '—'}</p>
          <p className="mt-1 text-xs text-slate-500">{enrollmentRate}% da base com rosto cadastrado</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Liberados Hoje
            </span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-emerald-700">
            {stats?.todayGranted ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Total hoje: {stats?.todayTotal ?? 0} registros
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Negados Hoje
            </span>
            <ShieldAlert className="h-5 w-5 text-rose-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-rose-700">{stats?.todayDenied ?? '—'}</p>
          <p className="mt-1 text-xs text-slate-500">Rostos desconhecidos ou bloqueados</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Distribuição por RBAC */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Perfis (RBAC)</h2>
            {can('users:list') && (
              <Link to="/usuarios" className="text-xs font-semibold text-indigo-600 hover:underline">
                Gerenciar
              </Link>
            )}
          </div>
          <div className="space-y-3">
            {USER_ROLES.map((role) => {
              const count = stats?.byRole[role] ?? 0;
              const pct =
                stats && stats.totalUsers > 0 ? Math.round((count / stats.totalUsers) * 100) : 0;
              return (
                <div key={role} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {ROLE_METADATA[role].label}
                    </span>
                    <span className="font-semibold text-slate-900">{count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Últimos acessos */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Últimos Acessos Registrados</h2>
            <Link
              to="/acessos"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Ver histórico completo
            </Link>
          </div>

          {recentLogs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
              Nenhum acesso registrado até o momento. Abra o Terminal da Portaria para iniciar.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {log.matched_name ?? 'Desconhecido'}
                      </p>
                      {log.matched_role && <RoleBadge role={log.matched_role} />}
                    </div>
                    <p className="text-xs text-slate-500">
                      {log.gate_name} · {log.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <DirectionBadge direction={log.direction} />
                    <AccessStatusBadge status={log.status} />
                    <span className="text-xs text-slate-400">
                      {new Date(log.created_at).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
