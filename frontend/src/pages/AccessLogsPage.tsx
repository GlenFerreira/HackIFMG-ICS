import { Download, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ROLE_METADATA,
  USER_ROLES,
  type AccessDirection,
  type AccessLog,
  type AccessStatus,
  type UserRole,
} from '@school-access/shared';
import {
  AccessStatusBadge,
  DirectionBadge,
  RoleBadge,
} from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export function AccessLogsPage() {
  const { can } = useAuth();
  const canViewAll = can('logs:view_all');

  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AccessStatus | 'all'>('all');
  const [directionFilter, setDirectionFilter] = useState<AccessDirection | 'all'>('all');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAccessLogs({
        search: canViewAll ? search || undefined : undefined,
        status: statusFilter,
        direction: directionFilter,
        role: canViewAll ? roleFilter : undefined,
        limit: 100,
      });
      setLogs(res.items);
      setTotal(res.total);
    } finally {
      setLoading(false);
    }
  }, [canViewAll, search, statusFilter, directionFilter, roleFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLogs();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadLogs]);

  const handleExportCsv = () => {
    const headers = [
      'Data/Hora',
      'Nome',
      'Perfil',
      'Matricula',
      'Sentido',
      'Status',
      'Confianca (%)',
      'Portaria',
      'Motivo',
    ];
    const rows = logs.map((l) => [
      new Date(l.created_at).toLocaleString('pt-BR'),
      l.matched_name ?? 'Desconhecido',
      l.matched_role ? ROLE_METADATA[l.matched_role].label : '-',
      l.registration_code ?? '-',
      l.direction === 'entry' ? 'Entrada' : 'Saída',
      l.status === 'granted' ? 'Liberado' : 'Negado',
      l.confidence !== null ? String(l.confidence) : '-',
      l.gate_name,
      l.reason,
    ]);

    const csv = [headers, ...rows]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
      .join('\n');

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `acessos-escolares-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {canViewAll ? 'Todos os Acessos da Escola' : 'Meus Acessos Registrados'}
          </h1>
          <p className="text-sm text-slate-500">
            {canViewAll
              ? `Exibindo registros auditáveis da portaria (${total} total).`
              : `Exibindo apenas os seus registros de entrada e saída (${total} total).`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          {canViewAll && logs.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </button>
          )}
        </div>
      </div>

      {/* Filtros */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-2 lg:grid-cols-4">
        {canViewAll && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, matrícula ou portaria..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        )}

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as AccessStatus | 'all')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
        >
          <option value="all">Todos os status</option>
          <option value="granted">Apenas Liberados</option>
          <option value="denied">Apenas Negados</option>
        </select>

        <select
          value={directionFilter}
          onChange={(e) => setDirectionFilter(e.target.value as AccessDirection | 'all')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
        >
          <option value="all">Entrada e Saída</option>
          <option value="entry">Somente Entradas</option>
          <option value="exit">Somente Saídas</option>
        </select>

        {canViewAll && (
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as UserRole | 'all')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="all">Todos os perfis</option>
            {USER_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_METADATA[r].label}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Tabela */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Data / Hora</th>
                <th className="px-4 py-3">Pessoa</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Sentido</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Confiança</th>
                <th className="px-4 py-3">Portaria / Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-400">
                    {loading ? 'Carregando acessos...' : 'Nenhum registro encontrado para os filtros aplicados.'}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {new Date(log.created_at).toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {log.snapshot_url ? (
                          <img
                            src={log.snapshot_url}
                            alt="Captura"
                            className="h-9 w-9 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-500">
                            {(log.matched_name ?? '?').slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-slate-900">
                            {log.matched_name ?? 'Desconhecido'}
                          </p>
                          {log.registration_code && (
                            <p className="text-xs text-slate-500">RA/Reg: {log.registration_code}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {log.matched_role ? (
                        <RoleBadge role={log.matched_role} />
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <DirectionBadge direction={log.direction} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <AccessStatusBadge status={log.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {log.confidence !== null ? `${log.confidence}%` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p className="font-medium text-slate-800">{log.gate_name}</p>
                      <p className="text-slate-500">{log.reason}</p>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
