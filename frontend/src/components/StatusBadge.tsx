import {
  ROLE_METADATA,
  type AccessDirection,
  type AccessStatus,
  type UserRole,
} from '@school-access/shared';

const ROLE_STYLES: Record<UserRole, string> = {
  admin: 'bg-purple-100 text-purple-800 border-purple-200',
  portaria: 'bg-sky-100 text-sky-800 border-sky-200',
  aluno: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  professor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  administrativo: 'bg-amber-100 text-amber-800 border-amber-200',
};

export function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ROLE_STYLES[role]}`}
    >
      {ROLE_METADATA[role].shortLabel}
    </span>
  );
}

export function AccessStatusBadge({ status }: { status: AccessStatus }) {
  if (status === 'granted') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Liberado
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
      Negado
    </span>
  );
}

export function DirectionBadge({ direction }: { direction: AccessDirection }) {
  if (direction === 'entry') {
    return (
      <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
        Entrada
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-700">
      Saída
    </span>
  );
}
