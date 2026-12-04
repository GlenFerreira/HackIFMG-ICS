import type { UserRole } from './types.js';

export type Permission =
  | 'users:list'
  | 'users:create'
  | 'users:edit_any'
  | 'users:delete_any'
  | 'users:edit_self'
  | 'faces:enroll_self'
  | 'faces:enroll_any'
  | 'faces:delete_any'
  | 'gate:operate'
  | 'logs:view_all'
  | 'logs:view_self'
  | 'settings:manage';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  /**
   * Administrativo (Gestor): controla todo o sistema, cadastra porteiros,
   * alunos, professores e administrativos, vê todos os acessos e configurações.
   */
  admin: [
    'users:list',
    'users:create',
    'users:edit_any',
    'users:delete_any',
    'users:edit_self',
    'faces:enroll_self',
    'faces:enroll_any',
    'faces:delete_any',
    'gate:operate',
    'logs:view_all',
    'logs:view_self',
    'settings:manage',
  ],

  /**
   * Portaria: opera o terminal de reconhecimento facial e vê todos os acessos.
   * Pode editar apenas o próprio cadastro.
   */
  portaria: [
    'users:edit_self',
    'faces:enroll_self',
    'gate:operate',
    'logs:view_all',
    'logs:view_self',
  ],

  /**
   * Aluno: realiza e edita apenas o próprio cadastro e biometria facial.
   */
  aluno: [
    'users:edit_self',
    'faces:enroll_self',
    'logs:view_self',
  ],

  /**
   * Professor: realiza e edita apenas o próprio cadastro e biometria facial.
   */
  professor: [
    'users:edit_self',
    'faces:enroll_self',
    'logs:view_self',
  ],

  /**
   * Administrativo (Acesso funcionário/staff): realiza e edita apenas o próprio cadastro e biometria.
   */
  administrativo: [
    'users:edit_self',
    'faces:enroll_self',
    'logs:view_self',
  ],
};

export interface RoleMetadata {
  label: string;
  shortLabel: string;
  description: string;
  departmentLabel: string;
  registrationLabel: string;
}

export const ROLE_METADATA: Record<UserRole, RoleMetadata> = {
  admin: {
    label: 'Administrativo (Gestor)',
    shortLabel: 'Admin',
    description: 'Controla todo o sistema e cadastra porteiros, alunos, professores e administrativos.',
    departmentLabel: 'Setor / Cargo',
    registrationLabel: 'Registro Funcional',
  },
  portaria: {
    label: 'Portaria',
    shortLabel: 'Portaria',
    description: 'Opera o terminal de reconhecimento facial e acompanha todos os acessos da escola.',
    departmentLabel: 'Posto / Turno',
    registrationLabel: 'Registro do Porteiro',
  },
  aluno: {
    label: 'Aluno',
    shortLabel: 'Aluno',
    description: 'Gerencia apenas o próprio cadastro escolar e sua biometria facial.',
    departmentLabel: 'Turma / Série',
    registrationLabel: 'Matrícula (RA)',
  },
  professor: {
    label: 'Professor',
    shortLabel: 'Professor',
    description: 'Gerencia apenas o próprio cadastro docente e sua biometria facial.',
    departmentLabel: 'Disciplina / Área',
    registrationLabel: 'Registro Docente',
  },
  administrativo: {
    label: 'Acesso Administrativo',
    shortLabel: 'Administrativo',
    description: 'Servidor administrativo com edição apenas do próprio cadastro e biometria facial.',
    departmentLabel: 'Departamento / Setor',
    registrationLabel: 'Registro Funcional',
  },
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasAnyRole(role: UserRole, allowedRoles: readonly UserRole[]): boolean {
  return allowedRoles.includes(role);
}

export function canEditTargetUser(actorId: string, actorRole: UserRole, targetUserId: string): boolean {
  if (hasPermission(actorRole, 'users:edit_any')) {
    return true;
  }
  return actorId === targetUserId && hasPermission(actorRole, 'users:edit_self');
}

export function canEnrollFaceForUser(actorId: string, actorRole: UserRole, targetUserId: string): boolean {
  if (hasPermission(actorRole, 'faces:enroll_any')) {
    return true;
  }
  return actorId === targetUserId && hasPermission(actorRole, 'faces:enroll_self');
}

export function canViewAllAccessLogs(role: UserRole): boolean {
  return hasPermission(role, 'logs:view_all');
}

export function canOperateGate(role: UserRole): boolean {
  return hasPermission(role, 'gate:operate');
}

export function getDefaultRouteForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/dashboard';
    case 'portaria':
      return '/portaria';
    case 'aluno':
    case 'professor':
    case 'administrativo':
      return '/meu-cadastro';
  }
}
