import crypto from 'node:crypto';
import type {
  AccessLog,
  AccessStats,
  AuthSession,
  FaceEmbeddingRecord,
  SchoolSettings,
  UserProfile,
  UserRole,
} from '@school-access/shared';
import { AppError } from '../lib/errors.js';
import type {
  ActiveFaceCandidate,
  CreateAccessLogInput,
  CreateUserInput,
  DataRepository,
  HealthCheckResult,
  ListAccessLogsFilters,
  ListUsersFilters,
  UpdateUserInput,
  UpsertFaceInput,
} from './types.js';

interface StoredUser extends Omit<UserProfile, 'has_face_enrolled' | 'face_updated_at'> {
  passwordHash: string;
}

/**
 * Repositório em memória usado para testes automatizados e modo demo local
 * (DATA_PROVIDER=memory). Em produção utiliza-se o SupabaseRepository.
 */
export class MemoryRepository implements DataRepository {
  public readonly providerName = 'memory' as const;
  private readonly secret = crypto.randomBytes(32).toString('hex');
  private readonly users = new Map<string, StoredUser>();
  private readonly faces = new Map<string, FaceEmbeddingRecord>();
  private readonly logs: AccessLog[] = [];
  private settings: SchoolSettings;

  constructor(options?: { seedDemoUsers?: boolean; threshold?: number; cooldownSeconds?: number }) {
    this.settings = {
      id: 1,
      school_name: 'Escola Modelo (Modo Local)',
      match_threshold: options?.threshold ?? 0.50,
      cooldown_seconds: options?.cooldownSeconds ?? 10,
      allow_self_registration: true,
      updated_at: new Date().toISOString(),
    };

    if (options?.seedDemoUsers) {
      this.seedDefaultAccounts();
    }
  }

  private hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyPassword(password: string, stored: string): boolean {
    const [salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  private signToken(userId: string): string {
    const payload = Buffer.from(
      JSON.stringify({ sub: userId, iat: Date.now() }),
      'utf8',
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', this.secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  private verifyToken(token: string): string | null {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', this.secret).update(payload).digest('base64url');
    if (sig !== expectedSig) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string };
      return parsed.sub ?? null;
    } catch {
      return null;
    }
  }

  private toPublicUser(user: StoredUser): UserProfile {
    const face = this.faces.get(user.id);
    return {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      registration_code: user.registration_code,
      department_or_class: user.department_or_class,
      phone: user.phone,
      avatar_url: user.avatar_url ?? face?.photo_url ?? null,
      is_active: user.is_active,
      has_face_enrolled: Boolean(face),
      face_updated_at: face?.updated_at ?? null,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  }

  private seedDefaultAccounts(): void {
    const defaults: CreateUserInput[] = [
      {
        full_name: 'Ana Diretora (Admin)',
        email: 'admin@escola.com',
        password: 'Password123!',
        role: 'admin',
        registration_code: 'ADM-001',
        department_or_class: 'Diretoria Geral',
        phone: '(11) 99999-0001',
      },
      {
        full_name: 'Carlos Porteiro',
        email: 'portaria@escola.com',
        password: 'Password123!',
        role: 'portaria',
        registration_code: 'POR-001',
        department_or_class: 'Portaria Principal - Manhã',
        phone: '(11) 99999-0002',
      },
      {
        full_name: 'Lucas Estudante',
        email: 'aluno@escola.com',
        password: 'Password123!',
        role: 'aluno',
        registration_code: 'RA-2026001',
        department_or_class: '3º Ano A - Ensino Médio',
        phone: '(11) 99999-0003',
      },
      {
        full_name: 'Prof. Mariana Silva',
        email: 'professor@escola.com',
        password: 'Password123!',
        role: 'professor',
        registration_code: 'DOC-104',
        department_or_class: 'Matemática e Física',
        phone: '(11) 99999-0004',
      },
      {
        full_name: 'João Secretaria',
        email: 'staff@escola.com',
        password: 'Password123!',
        role: 'administrativo',
        registration_code: 'SEC-012',
        department_or_class: 'Secretaria Escolar',
        phone: '(11) 99999-0005',
      },
    ];

    for (const item of defaults) {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      this.users.set(id, {
        id,
        full_name: item.full_name,
        email: item.email,
        role: item.role,
        registration_code: item.registration_code ?? null,
        department_or_class: item.department_or_class ?? null,
        phone: item.phone ?? null,
        avatar_url: null,
        is_active: true,
        created_at: now,
        updated_at: now,
        passwordHash: this.hashPassword(item.password),
      });
    }
  }

  async checkHealth(): Promise<HealthCheckResult> {
    return {
      ok: true,
      provider: 'memory',
      configured: true,
      message: 'Executando em modo memória local (DATA_PROVIDER=memory).',
    };
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const normalized = email.toLowerCase().trim();
    const user = Array.from(this.users.values()).find((u) => u.email === normalized);
    if (!user || !this.verifyPassword(password, user.passwordHash)) {
      throw new AppError(401, 'E-mail ou senha inválidos.', 'INVALID_CREDENTIALS');
    }
    if (!user.is_active) {
      throw new AppError(403, 'Usuário desativado pela administração escolar.', 'USER_INACTIVE');
    }

    const token = this.signToken(user.id);
    return {
      accessToken: token,
      refreshToken: token,
      user: this.toPublicUser(user),
    };
  }

  async refreshSession(refreshToken: string): Promise<AuthSession> {
    const userId = this.verifyToken(refreshToken);
    if (!userId) {
      throw new AppError(401, 'Sessão expirada.', 'SESSION_EXPIRED');
    }
    const user = this.users.get(userId);
    if (!user || !user.is_active) {
      throw new AppError(403, 'Usuário inativo ou não encontrado.', 'USER_INACTIVE');
    }
    const token = this.signToken(user.id);
    return {
      accessToken: token,
      refreshToken: token,
      user: this.toPublicUser(user),
    };
  }

  async verifyAccessToken(token: string): Promise<UserProfile | null> {
    const userId = this.verifyToken(token);
    if (!userId) return null;
    const user = this.users.get(userId);
    if (!user) return null;
    return this.toPublicUser(user);
  }

  async createUser(input: CreateUserInput): Promise<UserProfile> {
    const normalizedEmail = input.email.toLowerCase().trim();
    for (const existing of this.users.values()) {
      if (existing.email === normalizedEmail) {
        throw new AppError(409, 'Já existe um usuário cadastrado com este e-mail.', 'EMAIL_ALREADY_EXISTS');
      }
      if (input.registration_code && existing.registration_code === input.registration_code) {
        throw new AppError(409, 'Matrícula já cadastrada no sistema.', 'DUPLICATE_REGISTRATION');
      }
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const stored: StoredUser = {
      id,
      full_name: input.full_name,
      email: normalizedEmail,
      role: input.role,
      registration_code: input.registration_code || null,
      department_or_class: input.department_or_class || null,
      phone: input.phone || null,
      avatar_url: null,
      is_active: input.is_active ?? true,
      created_at: now,
      updated_at: now,
      passwordHash: this.hashPassword(input.password),
    };
    this.users.set(id, stored);
    return this.toPublicUser(stored);
  }

  async listUsers(filters: ListUsersFilters = {}): Promise<UserProfile[]> {
    let items = Array.from(this.users.values());
    if (filters.role) {
      items = items.filter((u) => u.role === filters.role);
    }
    if (typeof filters.active === 'boolean') {
      items = items.filter((u) => u.is_active === filters.active);
    }
    if (filters.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (u) =>
          u.full_name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.registration_code ?? '').toLowerCase().includes(q) ||
          (u.department_or_class ?? '').toLowerCase().includes(q),
      );
    }

    return items
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((u) => this.toPublicUser(u));
  }

  async getUserById(id: string): Promise<UserProfile | null> {
    const user = this.users.get(id);
    return user ? this.toPublicUser(user) : null;
  }

  async updateUser(id: string, input: UpdateUserInput): Promise<UserProfile> {
    const user = this.users.get(id);
    if (!user) {
      throw new AppError(404, 'Usuário não encontrado.', 'USER_NOT_FOUND');
    }

    if (input.registration_code) {
      for (const other of this.users.values()) {
        if (other.id !== id && other.registration_code === input.registration_code) {
          throw new AppError(409, 'Matrícula já utilizada por outro usuário.', 'DUPLICATE_REGISTRATION');
        }
      }
    }

    const updated: StoredUser = {
      ...user,
      full_name: input.full_name ?? user.full_name,
      role: input.role ?? user.role,
      registration_code:
        input.registration_code !== undefined ? input.registration_code || null : user.registration_code,
      department_or_class:
        input.department_or_class !== undefined ? input.department_or_class || null : user.department_or_class,
      phone: input.phone !== undefined ? input.phone || null : user.phone,
      avatar_url: input.avatar_url !== undefined ? input.avatar_url : user.avatar_url,
      is_active: input.is_active ?? user.is_active,
      passwordHash: input.password ? this.hashPassword(input.password) : user.passwordHash,
      updated_at: new Date().toISOString(),
    };

    this.users.set(id, updated);
    return this.toPublicUser(updated);
  }

  async deleteUser(id: string): Promise<void> {
    if (!this.users.has(id)) {
      throw new AppError(404, 'Usuário não encontrado.', 'USER_NOT_FOUND');
    }
    this.users.delete(id);
    this.faces.delete(id);
  }

  async upsertFaceEmbedding(input: UpsertFaceInput): Promise<FaceEmbeddingRecord> {
    const user = this.users.get(input.user_id);
    if (!user) {
      throw new AppError(404, 'Usuário não encontrado para cadastro facial.', 'USER_NOT_FOUND');
    }

    const now = new Date().toISOString();
    const existing = this.faces.get(input.user_id);
    const record: FaceEmbeddingRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      user_id: input.user_id,
      descriptor: [...input.descriptor],
      photo_url: input.photo_base64 ?? existing?.photo_url ?? null,
      model_version: input.model_version,
      quality_score: input.quality_score ?? null,
      enrolled_by: input.enrolled_by,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };

    this.faces.set(input.user_id, record);
    if (input.photo_base64) {
      this.users.set(input.user_id, {
        ...user,
        avatar_url: input.photo_base64,
        updated_at: now,
      });
    }
    return record;
  }

  async getFaceEmbeddingByUserId(userId: string): Promise<FaceEmbeddingRecord | null> {
    return this.faces.get(userId) ?? null;
  }

  async deleteFaceEmbedding(userId: string): Promise<void> {
    this.faces.delete(userId);
  }

  async getAllActiveFaceEmbeddings(): Promise<ActiveFaceCandidate[]> {
    const results: ActiveFaceCandidate[] = [];
    for (const [userId, embedding] of this.faces.entries()) {
      const user = this.users.get(userId);
      if (!user) continue;
      results.push({
        user: this.toPublicUser(user),
        embedding,
      });
    }
    return results;
  }

  async createAccessLog(input: CreateAccessLogInput): Promise<AccessLog> {
    const operator = input.gate_operator_id ? this.users.get(input.gate_operator_id) : null;
    const log: AccessLog = {
      id: crypto.randomUUID(),
      user_id: input.user_id,
      matched_name: input.matched_name,
      matched_role: input.matched_role,
      registration_code: input.registration_code,
      status: input.status,
      direction: input.direction,
      confidence: input.confidence,
      distance: input.distance,
      reason: input.reason,
      gate_operator_id: input.gate_operator_id,
      gate_operator_name: operator?.full_name ?? null,
      gate_name: input.gate_name,
      snapshot_url: input.snapshot_base64 ?? null,
      created_at: new Date().toISOString(),
    };
    this.logs.unshift(log);
    return log;
  }

  async getLastGrantedLogForUser(userId: string): Promise<AccessLog | null> {
    return this.logs.find((l) => l.user_id === userId && l.status === 'granted') ?? null;
  }

  async listAccessLogs(filters: ListAccessLogsFilters = {}): Promise<{ items: AccessLog[]; total: number }> {
    let filtered = [...this.logs];
    if (filters.user_id) filtered = filtered.filter((l) => l.user_id === filters.user_id);
    if (filters.status) filtered = filtered.filter((l) => l.status === filters.status);
    if (filters.direction) filtered = filtered.filter((l) => l.direction === filters.direction);
    if (filters.role) filtered = filtered.filter((l) => l.matched_role === filters.role);
    if (filters.from) filtered = filtered.filter((l) => l.created_at >= filters.from!);
    if (filters.to) filtered = filtered.filter((l) => l.created_at <= filters.to!);
    if (filters.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      filtered = filtered.filter(
        (l) =>
          (l.matched_name ?? '').toLowerCase().includes(q) ||
          (l.registration_code ?? '').toLowerCase().includes(q) ||
          l.reason.toLowerCase().includes(q) ||
          l.gate_name.toLowerCase().includes(q),
      );
    }

    const total = filtered.length;
    const offset = Math.max(filters.offset ?? 0, 0);
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
    return {
      items: filtered.slice(offset, offset + limit),
      total,
    };
  }

  async getStats(scopeUserId?: string): Promise<AccessStats> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const dayIso = startOfDay.toISOString();

    const byRole: Record<UserRole, number> = {
      admin: 0,
      portaria: 0,
      aluno: 0,
      professor: 0,
      administrativo: 0,
    };

    if (scopeUserId) {
      const todayLogs = this.logs.filter((l) => l.user_id === scopeUserId && l.created_at >= dayIso);
      const todayGranted = todayLogs.filter((l) => l.status === 'granted').length;
      const todayDenied = todayLogs.filter((l) => l.status === 'denied').length;
      return {
        totalUsers: 1,
        enrolledFaces: this.faces.has(scopeUserId) ? 1 : 0,
        todayTotal: todayLogs.length,
        todayGranted,
        todayDenied,
        byRole,
      };
    }

    for (const user of this.users.values()) {
      byRole[user.role] += 1;
    }

    const todayLogs = this.logs.filter((l) => l.created_at >= dayIso);
    const todayGranted = todayLogs.filter((l) => l.status === 'granted').length;
    const todayDenied = todayLogs.filter((l) => l.status === 'denied').length;

    return {
      totalUsers: this.users.size,
      enrolledFaces: this.faces.size,
      todayTotal: todayLogs.length,
      todayGranted,
      todayDenied,
      byRole,
    };
  }

  async getSettings(): Promise<SchoolSettings> {
    return { ...this.settings };
  }

  async updateSettings(
    input: Partial<Pick<SchoolSettings, 'school_name' | 'match_threshold' | 'cooldown_seconds' | 'allow_self_registration'>>,
  ): Promise<SchoolSettings> {
    this.settings = {
      ...this.settings,
      ...input,
      updated_at: new Date().toISOString(),
    };
    return { ...this.settings };
  }
}
