import type {
  AccessDirection,
  AccessLog,
  AccessStats,
  AccessStatus,
  AuthSession,
  RecognitionResponse,
  SchoolSettings,
  SelfRegisterableRole,
  UserProfile,
  UserRole,
} from '@school-access/shared';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '/api';

const TOKEN_STORAGE_KEY = 'school_face_access_token';
const REFRESH_STORAGE_KEY = 'school_face_refresh_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredSession(accessToken: string, refreshToken?: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_STORAGE_KEY, refreshToken);
  }
}

export function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(REFRESH_STORAGE_KEY);
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (!options.skipAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() };

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error || 'Falha na comunicação com o servidor.',
      data?.code,
    );
  }

  return data as T;
}

export interface HealthResponse {
  ok: boolean;
  status: 'ok' | 'degraded';
  provider: 'supabase' | 'memory';
  configured: boolean;
  message: string;
  timestamp: string;
}

export const api = {
  // Health
  health: async (): Promise<HealthResponse> => {
    const res = await fetch(`${API_BASE}/health`);
    return res.json() as Promise<HealthResponse>;
  },

  // Auth
  login: (email: string, password: string) =>
    request<AuthSession>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    role: SelfRegisterableRole;
    registration_code?: string;
    department_or_class?: string;
    phone?: string;
    face_descriptor?: number[];
    photo_base64?: string | null;
    quality_score?: number | null;
  }) =>
    request<AuthSession>('/auth/register', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: UserProfile }>('/auth/me'),

  // Users
  updateMyProfile: (payload: {
    full_name?: string;
    registration_code?: string | null;
    department_or_class?: string | null;
    phone?: string | null;
  }) =>
    request<{ user: UserProfile }>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listUsers: (params?: { role?: UserRole | 'all'; search?: string; active?: string }) => {
    const qs = new URLSearchParams();
    if (params?.role && params.role !== 'all') qs.set('role', params.role);
    if (params?.search) qs.set('search', params.search);
    if (params?.active) qs.set('active', params.active);
    const query = qs.toString();
    return request<{ users: UserProfile[]; total: number }>(`/users${query ? `?${query}` : ''}`);
  },

  createUser: (payload: {
    full_name: string;
    email: string;
    password: string;
    role: UserRole;
    registration_code?: string | null;
    department_or_class?: string | null;
    phone?: string | null;
    is_active?: boolean;
    face_descriptor?: number[];
    photo_base64?: string | null;
    quality_score?: number | null;
  }) =>
    request<{ user: UserProfile }>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (
    userId: string,
    payload: {
      full_name?: string;
      role?: UserRole;
      registration_code?: string | null;
      department_or_class?: string | null;
      phone?: string | null;
      is_active?: boolean;
      password?: string;
    },
  ) =>
    request<{ user: UserProfile }>(`/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteUser: (userId: string) =>
    request<void>(`/users/${userId}`, {
      method: 'DELETE',
    }),

  // Faces
  enrollFace: (payload: {
    user_id?: string;
    descriptor: number[];
    photo_base64?: string | null;
    quality_score?: number | null;
  }) =>
    request<{
      enrolled: boolean;
      user: UserProfile | null;
      face: { id: string; user_id: string; photo_url: string | null; updated_at: string };
    }>('/faces/enroll', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteFace: (userId: string) =>
    request<void>(`/faces/${userId}`, {
      method: 'DELETE',
    }),

  // Access / Portaria
  recognizeFace: (payload: {
    descriptor: number[];
    direction: AccessDirection;
    gate_name?: string;
    snapshot_base64?: string | null;
  }) =>
    request<RecognitionResponse>('/access/recognize', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAccessLogs: (params?: {
    status?: AccessStatus | 'all';
    direction?: AccessDirection | 'all';
    role?: UserRole | 'all';
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.direction && params.direction !== 'all') qs.set('direction', params.direction);
    if (params?.role && params.role !== 'all') qs.set('role', params.role);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    const query = qs.toString();
    return request<{ scope: 'all' | 'self'; items: AccessLog[]; total: number }>(
      `/access/logs${query ? `?${query}` : ''}`,
    );
  },

  getStats: () => request<{ scope: 'all' | 'self'; stats: AccessStats }>('/access/stats'),

  // Settings
  getSettings: () => request<{ settings: Partial<SchoolSettings> }>('/settings'),

  updateSettings: (payload: {
    school_name?: string;
    match_threshold?: number;
    cooldown_seconds?: number;
    allow_self_registration?: boolean;
  }) =>
    request<{ settings: SchoolSettings }>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
