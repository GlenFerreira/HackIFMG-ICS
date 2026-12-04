import type {
  AccessDirection,
  AccessLog,
  AccessStats,
  AccessStatus,
  AuthSession,
  FaceEmbeddingRecord,
  SchoolSettings,
  UserProfile,
  UserRole,
} from '@school-access/shared';

export interface CreateUserInput {
  full_name: string;
  email: string;
  password: string;
  role: UserRole;
  registration_code?: string | null;
  department_or_class?: string | null;
  phone?: string | null;
  is_active?: boolean;
}

export interface UpdateUserInput {
  full_name?: string;
  role?: UserRole;
  registration_code?: string | null;
  department_or_class?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  is_active?: boolean;
  password?: string;
}

export interface ListUsersFilters {
  role?: UserRole;
  search?: string;
  active?: boolean;
}

export interface UpsertFaceInput {
  user_id: string;
  descriptor: number[];
  photo_base64?: string | null;
  quality_score?: number | null;
  model_version: string;
  enrolled_by: string | null;
}

export interface ActiveFaceCandidate {
  user: UserProfile;
  embedding: FaceEmbeddingRecord;
}

export interface CreateAccessLogInput {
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
  gate_name: string;
  snapshot_base64?: string | null;
}

export interface ListAccessLogsFilters {
  user_id?: string;
  status?: AccessStatus;
  direction?: AccessDirection;
  role?: UserRole;
  search?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface HealthCheckResult {
  ok: boolean;
  provider: 'supabase' | 'memory';
  configured: boolean;
  message: string;
}

export interface DataRepository {
  readonly providerName: 'supabase' | 'memory';

  checkHealth(): Promise<HealthCheckResult>;

  // Auth
  login(email: string, password: string): Promise<AuthSession>;
  refreshSession(refreshToken: string): Promise<AuthSession>;
  verifyAccessToken(token: string): Promise<UserProfile | null>;

  // Users
  createUser(input: CreateUserInput): Promise<UserProfile>;
  listUsers(filters?: ListUsersFilters): Promise<UserProfile[]>;
  getUserById(id: string): Promise<UserProfile | null>;
  updateUser(id: string, input: UpdateUserInput): Promise<UserProfile>;
  deleteUser(id: string): Promise<void>;

  // Face Embeddings
  upsertFaceEmbedding(input: UpsertFaceInput): Promise<FaceEmbeddingRecord>;
  getFaceEmbeddingByUserId(userId: string): Promise<FaceEmbeddingRecord | null>;
  deleteFaceEmbedding(userId: string): Promise<void>;
  getAllActiveFaceEmbeddings(): Promise<ActiveFaceCandidate[]>;

  // Access Logs & Stats
  createAccessLog(input: CreateAccessLogInput): Promise<AccessLog>;
  getLastGrantedLogForUser(userId: string): Promise<AccessLog | null>;
  listAccessLogs(filters?: ListAccessLogsFilters): Promise<{ items: AccessLog[]; total: number }>;
  getStats(scopeUserId?: string): Promise<AccessStats>;

  // Settings
  getSettings(): Promise<SchoolSettings>;
  updateSettings(input: Partial<Pick<SchoolSettings, 'school_name' | 'match_threshold' | 'cooldown_seconds' | 'allow_self_registration'>>): Promise<SchoolSettings>;
}
