import type {
  AccessLog,
  AccessStats,
  AuthSession,
  FaceEmbeddingRecord,
  SchoolSettings,
  UserProfile,
  UserRole,
} from '@school-access/shared';
import type { AppEnv } from '../config/env.js';
import { isSupabaseConfigured } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { createSupabaseClients, type SupabaseClients } from '../lib/supabase.js';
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

interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  registration_code: string | null;
  department_or_class: string | null;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  face_embeddings?:
    | Array<{ id: string; updated_at: string; photo_url: string | null }>
    | { id: string; updated_at: string; photo_url: string | null }
    | null;
}

interface FaceRow {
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

export class SupabaseRepository implements DataRepository {
  public readonly providerName = 'supabase' as const;
  private readonly env: AppEnv;
  private clients: SupabaseClients | null = null;

  constructor(env: AppEnv) {
    this.env = env;
    if (isSupabaseConfigured(env)) {
      this.clients = createSupabaseClients(env);
    }
  }

  private getClients(): SupabaseClients {
    if (!this.clients) {
      throw new AppError(
        503,
        'Supabase ainda não configurado. Preencha SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY no arquivo .env e reinicie o backend.',
        'SUPABASE_NOT_CONFIGURED',
      );
    }
    return this.clients;
  }

  private async resolvePhotoUrl(storedValue: string | null): Promise<string | null> {
    if (!storedValue) return null;
    if (storedValue.startsWith('http://') || storedValue.startsWith('https://') || storedValue.startsWith('data:image/')) {
      return storedValue;
    }

    const { admin } = this.getClients();
    const { data, error } = await admin.storage
      .from(this.env.SUPABASE_STORAGE_BUCKET)
      .createSignedUrl(storedValue, 60 * 60 * 12);

    if (error || !data?.signedUrl) {
      return null;
    }
    return data.signedUrl;
  }

  private async uploadPhotoIfPresent(
    folder: string,
    photoBase64?: string | null,
  ): Promise<string | null> {
    if (!photoBase64) return null;

    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(photoBase64);
    if (!match) {
      return null;
    }

    const mimeType = match[1]!.toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1]!.toLowerCase();
    const rawBase64 = match[2]!;
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(rawBase64, 'base64');
    const objectPath = `${folder}/${Date.now()}.${ext}`;

    const { admin } = this.getClients();
    const { error } = await admin.storage
      .from(this.env.SUPABASE_STORAGE_BUCKET)
      .upload(objectPath, buffer, {
        contentType: mimeType,
        upsert: true,
      });

    if (error) {
      // Fallback seguro: se o bucket ainda não foi criado, guarda a miniatura diretamente
      if (photoBase64.length <= 250_000) {
        return photoBase64;
      }
      return null;
    }

    return objectPath;
  }

  private async mapProfileRow(row: ProfileRow): Promise<UserProfile> {
    const faceEntry = Array.isArray(row.face_embeddings)
      ? row.face_embeddings[0]
      : row.face_embeddings ?? undefined;
    const rawPhoto = row.avatar_url ?? faceEntry?.photo_url ?? null;
    const resolvedAvatar = await this.resolvePhotoUrl(rawPhoto);

    return {
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      role: row.role,
      registration_code: row.registration_code,
      department_or_class: row.department_or_class,
      phone: row.phone,
      avatar_url: resolvedAvatar,
      is_active: row.is_active,
      has_face_enrolled: Boolean(faceEntry),
      face_updated_at: faceEntry?.updated_at ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async checkHealth(): Promise<HealthCheckResult> {
    if (!this.clients) {
      return {
        ok: false,
        provider: 'supabase',
        configured: false,
        message: 'Preencha SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY no arquivo .env.',
      };
    }

    const { error } = await this.clients.admin
      .from('school_settings')
      .select('id')
      .limit(1);

    if (error) {
      return {
        ok: false,
        provider: 'supabase',
        configured: true,
        message: `Conectado ao Supabase, mas verifique se o script database/schema.sql já foi executado: ${error.message}`,
      };
    }

    return {
      ok: true,
      provider: 'supabase',
      configured: true,
      message: 'Supabase online conectado e tabelas prontas.',
    };
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const { createAnonClient } = this.getClients();
    const anonClient = createAnonClient();

    const { data, error } = await anonClient.auth.signInWithPassword({
      email: email.toLowerCase().trim(),
      password,
    });

    if (error || !data.session || !data.user) {
      throw new AppError(401, 'E-mail ou senha inválidos.', 'INVALID_CREDENTIALS');
    }

    const profile = await this.getUserById(data.user.id);
    if (!profile) {
      throw new AppError(404, 'Perfil escolar não encontrado para esta conta.', 'PROFILE_NOT_FOUND');
    }

    if (!profile.is_active) {
      throw new AppError(403, 'Usuário desativado pela administração escolar.', 'USER_INACTIVE');
    }

    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      user: profile,
    };
  }

  async refreshSession(refreshToken: string): Promise<AuthSession> {
    const { createAnonClient } = this.getClients();
    const anonClient = createAnonClient();

    const { data, error } = await anonClient.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session || !data.user) {
      throw new AppError(401, 'Sessão expirada. Faça login novamente.', 'SESSION_EXPIRED');
    }

    const profile = await this.getUserById(data.user.id);
    if (!profile || !profile.is_active) {
      throw new AppError(403, 'Usuário inativo ou não encontrado.', 'USER_INACTIVE');
    }

    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      user: profile,
    };
  }

  async verifyAccessToken(token: string): Promise<UserProfile | null> {
    const { admin } = this.getClients();
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }
    return this.getUserById(data.user.id);
  }

  async createUser(input: CreateUserInput): Promise<UserProfile> {
    const { admin } = this.getClients();
    const normalizedEmail = input.email.toLowerCase().trim();

    const { data: authData, error: authError } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.full_name,
        role: input.role,
        registration_code: input.registration_code ?? null,
        department_or_class: input.department_or_class ?? null,
        phone: input.phone ?? null,
      },
    });

    if (authError || !authData.user) {
      const msg = authError?.message ?? 'Erro ao criar usuário no Supabase Auth.';
      if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('registered')) {
        throw new AppError(409, 'Já existe um usuário cadastrado com este e-mail.', 'EMAIL_ALREADY_EXISTS');
      }
      throw new AppError(400, msg, 'AUTH_CREATE_FAILED');
    }

    const userId = authData.user.id;
    const { error: profileError } = await admin.from('profiles').upsert(
      {
        id: userId,
        full_name: input.full_name,
        email: normalizedEmail,
        role: input.role,
        registration_code: input.registration_code || null,
        department_or_class: input.department_or_class || null,
        phone: input.phone || null,
        is_active: input.is_active ?? true,
      },
      { onConflict: 'id' },
    );

    if (profileError) {
      // Rollback do usuário Auth caso a matrícula já exista ou ocorra erro de validação
      await admin.auth.admin.deleteUser(userId);
      if (profileError.code === '23505') {
        throw new AppError(409, 'Matrícula ou e-mail já cadastrado no sistema.', 'DUPLICATE_RECORD');
      }
      throw new AppError(400, `Erro ao salvar perfil: ${profileError.message}`, 'PROFILE_CREATE_FAILED');
    }

    const created = await this.getUserById(userId);
    if (!created) {
      throw new AppError(500, 'Usuário criado, mas não foi possível carregar o perfil.');
    }
    return created;
  }

  async listUsers(filters: ListUsersFilters = {}): Promise<UserProfile[]> {
    const { admin } = this.getClients();
    let query = admin
      .from('profiles')
      .select('*, face_embeddings:face_embeddings!face_embeddings_user_id_fkey(id, updated_at, photo_url)')
      .order('created_at', { ascending: false });

    if (filters.role) {
      query = query.eq('role', filters.role);
    }
    if (typeof filters.active === 'boolean') {
      query = query.eq('is_active', filters.active);
    }
    if (filters.search && filters.search.trim().length > 0) {
      const term = filters.search.trim().replace(/,/g, ' ');
      query = query.or(
        `full_name.ilike.%${term}%,email.ilike.%${term}%,registration_code.ilike.%${term}%,department_or_class.ilike.%${term}%`,
      );
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, `Erro ao listar usuários: ${error.message}`);
    }

    const rows = (data ?? []) as ProfileRow[];
    return Promise.all(rows.map((row) => this.mapProfileRow(row)));
  }

  async getUserById(id: string): Promise<UserProfile | null> {
    const { admin } = this.getClients();
    const { data, error } = await admin
      .from('profiles')
      .select('*, face_embeddings:face_embeddings!face_embeddings_user_id_fkey(id, updated_at, photo_url)')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      throw new AppError(500, `Erro ao buscar usuário: ${error.message}`);
    }
    if (!data) return null;

    return this.mapProfileRow(data as ProfileRow);
  }

  async updateUser(id: string, input: UpdateUserInput): Promise<UserProfile> {
    const { admin } = this.getClients();

    if (input.password) {
      const { error: pwdError } = await admin.auth.admin.updateUserById(id, {
        password: input.password,
      });
      if (pwdError) {
        throw new AppError(400, `Erro ao atualizar senha: ${pwdError.message}`);
      }
    }

    const updatePayload: Record<string, unknown> = {};
    if (input.full_name !== undefined) updatePayload.full_name = input.full_name;
    if (input.role !== undefined) updatePayload.role = input.role;
    if (input.registration_code !== undefined) updatePayload.registration_code = input.registration_code || null;
    if (input.department_or_class !== undefined) updatePayload.department_or_class = input.department_or_class || null;
    if (input.phone !== undefined) updatePayload.phone = input.phone || null;
    if (input.avatar_url !== undefined) updatePayload.avatar_url = input.avatar_url;
    if (input.is_active !== undefined) updatePayload.is_active = input.is_active;

    if (Object.keys(updatePayload).length > 0) {
      const { error } = await admin
        .from('profiles')
        .update(updatePayload)
        .eq('id', id);

      if (error) {
        if (error.code === '23505') {
          throw new AppError(409, 'Matrícula já utilizada por outro usuário.', 'DUPLICATE_REGISTRATION');
        }
        throw new AppError(400, `Erro ao atualizar usuário: ${error.message}`);
      }
    }

    const updated = await this.getUserById(id);
    if (!updated) {
      throw new AppError(404, 'Usuário não encontrado.', 'USER_NOT_FOUND');
    }
    return updated;
  }

  async deleteUser(id: string): Promise<void> {
    const { admin } = this.getClients();
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) {
      throw new AppError(400, `Erro ao remover usuário: ${error.message}`);
    }
  }

  async upsertFaceEmbedding(input: UpsertFaceInput): Promise<FaceEmbeddingRecord> {
    const { admin } = this.getClients();
    const storedPhotoPath = await this.uploadPhotoIfPresent(input.user_id, input.photo_base64);

    const payload: Record<string, unknown> = {
      user_id: input.user_id,
      descriptor: input.descriptor,
      model_version: input.model_version,
      quality_score: input.quality_score ?? null,
      enrolled_by: input.enrolled_by,
    };

    if (storedPhotoPath) {
      payload.photo_url = storedPhotoPath;
    }

    const { data, error } = await admin
      .from('face_embeddings')
      .upsert(payload, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(400, `Erro ao salvar biometria facial: ${error?.message ?? 'desconhecido'}`);
    }

    if (storedPhotoPath) {
      await admin.from('profiles').update({ avatar_url: storedPhotoPath }).eq('id', input.user_id);
    }

    const row = data as FaceRow;
    return {
      ...row,
      photo_url: await this.resolvePhotoUrl(row.photo_url),
    };
  }

  async getFaceEmbeddingByUserId(userId: string): Promise<FaceEmbeddingRecord | null> {
    const { admin } = this.getClients();
    const { data, error } = await admin
      .from('face_embeddings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw new AppError(500, `Erro ao buscar biometria: ${error.message}`);
    }
    if (!data) return null;

    const row = data as FaceRow;
    return {
      ...row,
      photo_url: await this.resolvePhotoUrl(row.photo_url),
    };
  }

  async deleteFaceEmbedding(userId: string): Promise<void> {
    const { admin } = this.getClients();
    const { error } = await admin.from('face_embeddings').delete().eq('user_id', userId);
    if (error) {
      throw new AppError(400, `Erro ao remover biometria: ${error.message}`);
    }
  }

  async getAllActiveFaceEmbeddings(): Promise<ActiveFaceCandidate[]> {
    const { admin } = this.getClients();

    const { data, error } = await admin
      .from('face_embeddings')
      .select('*, profile:profiles!face_embeddings_user_id_fkey(*)');

    if (error) {
      throw new AppError(500, `Erro ao carregar base biométrica: ${error.message}`);
    }

    const rows = (data ?? []) as Array<FaceRow & { profile: ProfileRow | null }>;
    const results: ActiveFaceCandidate[] = [];

    for (const row of rows) {
      if (!row.profile) continue;
      const mappedUser = await this.mapProfileRow({
        ...row.profile,
        face_embeddings: [{ id: row.id, updated_at: row.updated_at, photo_url: row.photo_url }],
      });
      results.push({
        user: mappedUser,
        embedding: {
          id: row.id,
          user_id: row.user_id,
          descriptor: row.descriptor,
          photo_url: mappedUser.avatar_url,
          model_version: row.model_version,
          quality_score: row.quality_score,
          enrolled_by: row.enrolled_by,
          created_at: row.created_at,
          updated_at: row.updated_at,
        },
      });
    }

    return results;
  }

  async createAccessLog(input: CreateAccessLogInput): Promise<AccessLog> {
    const { admin } = this.getClients();
    const snapshotPath = await this.uploadPhotoIfPresent(
      input.user_id ? `snapshots/${input.user_id}` : 'snapshots/unknown',
      input.snapshot_base64,
    );

    const { data, error } = await admin
      .from('access_logs')
      .insert({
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
        gate_name: input.gate_name,
        snapshot_url: snapshotPath,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(500, `Erro ao registrar acesso: ${error?.message ?? 'desconhecido'}`);
    }

    const log = data as AccessLog;
    return {
      ...log,
      snapshot_url: await this.resolvePhotoUrl(log.snapshot_url),
    };
  }

  async getLastGrantedLogForUser(userId: string): Promise<AccessLog | null> {
    const { admin } = this.getClients();
    const { data, error } = await admin
      .from('access_logs')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'granted')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return null;
    }
    return (data as AccessLog | null) ?? null;
  }

  async listAccessLogs(filters: ListAccessLogsFilters = {}): Promise<{ items: AccessLog[]; total: number }> {
    const { admin } = this.getClients();
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
    const offset = Math.max(filters.offset ?? 0, 0);

    let query = admin
      .from('access_logs')
      .select('*, operator:profiles!access_logs_gate_operator_id_fkey(full_name)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (filters.user_id) query = query.eq('user_id', filters.user_id);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.direction) query = query.eq('direction', filters.direction);
    if (filters.role) query = query.eq('matched_role', filters.role);
    if (filters.from) query = query.gte('created_at', filters.from);
    if (filters.to) query = query.lte('created_at', filters.to);
    if (filters.search && filters.search.trim().length > 0) {
      const term = filters.search.trim().replace(/,/g, ' ');
      query = query.or(
        `matched_name.ilike.%${term}%,registration_code.ilike.%${term}%,reason.ilike.%${term}%,gate_name.ilike.%${term}%`,
      );
    }

    const { data, error, count } = await query;
    if (error) {
      throw new AppError(500, `Erro ao buscar logs de acesso: ${error.message}`);
    }

    const items = await Promise.all(
      ((data ?? []) as Array<AccessLog & { operator?: { full_name: string } | null }>).map(async (row) => ({
        id: row.id,
        user_id: row.user_id,
        matched_name: row.matched_name,
        matched_role: row.matched_role,
        registration_code: row.registration_code,
        status: row.status,
        direction: row.direction,
        confidence: row.confidence,
        distance: row.distance,
        reason: row.reason,
        gate_operator_id: row.gate_operator_id,
        gate_operator_name: row.operator?.full_name ?? null,
        gate_name: row.gate_name,
        snapshot_url: await this.resolvePhotoUrl(row.snapshot_url),
        created_at: row.created_at,
      })),
    );

    return { items, total: count ?? items.length };
  }

  async getStats(scopeUserId?: string): Promise<AccessStats> {
    const { admin } = this.getClients();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const byRole: Record<UserRole, number> = {
      admin: 0,
      portaria: 0,
      aluno: 0,
      professor: 0,
      administrativo: 0,
    };

    if (scopeUserId) {
      const { data: logs } = await admin
        .from('access_logs')
        .select('status')
        .eq('user_id', scopeUserId)
        .gte('created_at', startOfDay.toISOString());

      const todayGranted = (logs ?? []).filter((l) => l.status === 'granted').length;
      const todayDenied = (logs ?? []).filter((l) => l.status === 'denied').length;
      const face = await this.getFaceEmbeddingByUserId(scopeUserId);

      return {
        totalUsers: 1,
        enrolledFaces: face ? 1 : 0,
        todayTotal: todayGranted + todayDenied,
        todayGranted,
        todayDenied,
        byRole,
      };
    }

    const [{ data: profiles }, { count: enrolledFaces }, { data: todayLogs }] = await Promise.all([
      admin.from('profiles').select('role'),
      admin.from('face_embeddings').select('id', { count: 'exact', head: true }),
      admin
        .from('access_logs')
        .select('status')
        .gte('created_at', startOfDay.toISOString()),
    ]);

    for (const p of (profiles ?? []) as Array<{ role: UserRole }>) {
      if (p.role in byRole) {
        byRole[p.role] += 1;
      }
    }

    const todayGranted = (todayLogs ?? []).filter((l) => l.status === 'granted').length;
    const todayDenied = (todayLogs ?? []).filter((l) => l.status === 'denied').length;

    return {
      totalUsers: (profiles ?? []).length,
      enrolledFaces: enrolledFaces ?? 0,
      todayTotal: todayGranted + todayDenied,
      todayGranted,
      todayDenied,
      byRole,
    };
  }

  async getSettings(): Promise<SchoolSettings> {
    const { admin } = this.getClients();
    const { data, error } = await admin
      .from('school_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      return {
        id: 1,
        school_name: 'Escola Modelo',
        match_threshold: this.env.FACE_MATCH_THRESHOLD,
        cooldown_seconds: this.env.ACCESS_COOLDOWN_SECONDS,
        allow_self_registration: true,
        updated_at: new Date().toISOString(),
      };
    }

    return data as SchoolSettings;
  }

  async updateSettings(
    input: Partial<Pick<SchoolSettings, 'school_name' | 'match_threshold' | 'cooldown_seconds' | 'allow_self_registration'>>,
  ): Promise<SchoolSettings> {
    const { admin } = this.getClients();
    const { data, error } = await admin
      .from('school_settings')
      .upsert({ id: 1, ...input }, { onConflict: 'id' })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(400, `Erro ao atualizar configurações: ${error?.message ?? 'desconhecido'}`);
    }

    return data as SchoolSettings;
  }
}
