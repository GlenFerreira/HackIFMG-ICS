export const USER_ROLES = [
  'admin',
  'portaria',
  'aluno',
  'professor',
  'administrativo',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

/**
 * Perfis que podem se auto-cadastrar quando o auto-cadastro está habilitado.
 * 'admin' e 'portaria' só podem ser criados pelo Administrativo (admin).
 */
export const SELF_REGISTERABLE_ROLES = [
  'aluno',
  'professor',
  'administrativo',
] as const;

export type SelfRegisterableRole = (typeof SELF_REGISTERABLE_ROLES)[number];

export type AccessStatus = 'granted' | 'denied';
export type AccessDirection = 'entry' | 'exit';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  registration_code: string | null;
  department_or_class: string | null;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  has_face_enrolled: boolean;
  face_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FaceEmbeddingRecord {
  id: string;
  user_id: string;
  descriptor: number[];
  photo_url: string | null;
  model_version: string;
  quality_score: number | null;
  enrolled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccessLog {
  id: string;
  user_id: string | null;
  matched_name: string | null;
  matched_role: UserRole | null;
  registration_code: string | null;
  status: AccessStatus;
  direction: AccessDirection;
  confidence: number | null;
  distance: number | null;
  reason: string;
  gate_operator_id: string | null;
  gate_operator_name?: string | null;
  gate_name: string;
  snapshot_url: string | null;
  created_at: string;
}

export interface SchoolSettings {
  id: number;
  school_name: string;
  match_threshold: number;
  cooldown_seconds: number;
  allow_self_registration: boolean;
  updated_at: string;
}

export interface RecognitionResponse {
  recognized: boolean;
  status: AccessStatus;
  reason: string;
  cooldownSkipped?: boolean;
  confidence: number | null;
  distance: number | null;
  threshold: number;
  user: Pick<
    UserProfile,
    'id' | 'full_name' | 'email' | 'role' | 'registration_code' | 'department_or_class' | 'avatar_url' | 'is_active'
  > | null;
  log: AccessLog | null;
}

export interface AccessStats {
  totalUsers: number;
  enrolledFaces: number;
  todayTotal: number;
  todayGranted: number;
  todayDenied: number;
  byRole: Record<UserRole, number>;
}

export interface AuthSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  user: UserProfile;
}
