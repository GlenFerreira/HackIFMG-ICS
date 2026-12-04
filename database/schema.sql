-- ============================================================================
-- SISTEMA ESCOLAR DE ACESSO POR RECONHECIMENTO FACIAL (RBAC + SUPABASE)
-- ============================================================================
-- Execute este script completo no SQL Editor do seu projeto Supabase:
-- Dashboard Supabase -> SQL Editor -> New Query -> Cole este arquivo -> Run
--
-- Perfis (RBAC):
--   - admin          : Administrativo gestor (controla todo o sistema, cadastra
--                      porteiros, alunos, professores e administrativos)
--   - portaria       : Porteiro (opera reconhecimento facial e vê todos os acessos)
--   - aluno          : Aluno (realiza e edita apenas o próprio cadastro e rosto)
--   - professor      : Professor (realiza e edita apenas o próprio cadastro e rosto)
--   - administrativo : Acesso administrativo/staff (realiza e edita apenas o
--                      próprio cadastro e rosto)
-- ============================================================================

-- 1. EXTENSÕES
create extension if not exists "pgcrypto";

-- 2. TIPOS ENUM (idempotentes)
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum (
      'admin',
      'portaria',
      'aluno',
      'professor',
      'administrativo'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'access_status') then
    create type public.access_status as enum (
      'granted',
      'denied'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'access_direction') then
    create type public.access_direction as enum (
      'entry',
      'exit'
    );
  end if;
end $$;

-- 3. TABELA DE PERFIS DE USUÁRIOS (vinculada ao Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  email text not null unique,
  role public.user_role not null default 'aluno',
  registration_code text unique,
  department_or_class text,
  phone text,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Perfis escolares vinculados ao auth.users com papel RBAC.';
comment on column public.profiles.registration_code is 'RA do aluno ou registro funcional do professor/administrativo/porteiro.';
comment on column public.profiles.department_or_class is 'Turma/série do aluno ou departamento/disciplina do servidor.';

-- 4. TABELA DE BIOMETRIA FACIAL (embedding 128D extraído de uma única foto)
create table if not exists public.face_embeddings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  descriptor double precision[] not null check (array_length(descriptor, 1) = 128),
  photo_url text,
  model_version text not null default 'face-api-resnet34-128d',
  quality_score double precision check (quality_score is null or (quality_score >= 0 and quality_score <= 1)),
  enrolled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.face_embeddings is 'Vetor biométrico facial de 128 dimensões gerado a partir de 1 foto do usuário.';

-- 5. TABELA DE LOGS DE ACESSO NA PORTARIA
create table if not exists public.access_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  matched_name text,
  matched_role public.user_role,
  registration_code text,
  status public.access_status not null,
  direction public.access_direction not null default 'entry',
  confidence double precision check (confidence is null or (confidence >= 0 and confidence <= 100)),
  distance double precision check (distance is null or distance >= 0),
  reason text not null default '',
  gate_operator_id uuid references public.profiles(id) on delete set null,
  gate_name text not null default 'Portaria Principal',
  snapshot_url text,
  created_at timestamptz not null default now()
);

comment on table public.access_logs is 'Registro auditável de todas as tentativas de acesso (liberadas ou negadas) na portaria.';

-- 6. TABELA DE CONFIGURAÇÕES DO SISTEMA ESCOLAR (linha única id = 1)
create table if not exists public.school_settings (
  id integer primary key default 1 check (id = 1),
  school_name text not null default 'Escola Modelo',
  match_threshold double precision not null default 0.50 check (match_threshold >= 0.25 and match_threshold <= 0.80),
  cooldown_seconds integer not null default 10 check (cooldown_seconds >= 0 and cooldown_seconds <= 300),
  allow_self_registration boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.school_settings (id, school_name, match_threshold, cooldown_seconds, allow_self_registration)
values (1, 'Escola Modelo', 0.50, 10, true)
on conflict (id) do nothing;

-- 7. ÍNDICES DE PERFORMANCE
create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_active on public.profiles(is_active);
create index if not exists idx_profiles_registration on public.profiles(registration_code);
create index if not exists idx_face_embeddings_user_id on public.face_embeddings(user_id);
create index if not exists idx_access_logs_created_at on public.access_logs(created_at desc);
create index if not exists idx_access_logs_user_id on public.access_logs(user_id);
create index if not exists idx_access_logs_status on public.access_logs(status);
create index if not exists idx_access_logs_direction on public.access_logs(direction);

-- 8. TRIGGERS DE AUDITORIA E INTEGRIDADE
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_face_embeddings_updated_at on public.face_embeddings;
create trigger trg_face_embeddings_updated_at
  before update on public.face_embeddings
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_school_settings_updated_at on public.school_settings;
create trigger trg_school_settings_updated_at
  before update on public.school_settings
  for each row execute function public.handle_updated_at();

-- Impede que usuários não-admin alterem o próprio role ou is_active via client autenticado
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role public.user_role;
begin
  -- Permite alterações feitas via service_role (backend) ou SQL Editor (auth.uid() is null)
  if auth.uid() is null then
    return new;
  end if;

  select role into caller_role from public.profiles where id = auth.uid();

  if caller_role is distinct from 'admin' then
    if new.role is distinct from old.role then
      raise exception 'Apenas administradores podem alterar o perfil (role) de um usuário.';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'Apenas administradores podem ativar ou desativar usuários.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_columns on public.profiles;
create trigger trg_protect_profile_privileged_columns
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_columns();

-- Cria perfil automaticamente ao cadastrar usuário diretamente no auth.users
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  safe_role public.user_role := 'aluno';
begin
  requested_role := coalesce(new.raw_user_meta_data ->> 'role', 'aluno');

  if requested_role in ('admin', 'portaria', 'aluno', 'professor', 'administrativo') then
    safe_role := requested_role::public.user_role;
  end if;

  insert into public.profiles (
    id,
    full_name,
    email,
    role,
    registration_code,
    department_or_class,
    phone
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    safe_role,
    nullif(trim(new.raw_user_meta_data ->> 'registration_code'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'department_or_class'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 9. FUNÇÕES AUXILIARES DE RBAC PARA RLS (evita recursão em policies)
create or replace function public.get_my_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role = 'admin' and is_active from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_portaria_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role in ('admin', 'portaria') and is_active from public.profiles where id = auth.uid()), false);
$$;

-- 10. ROW LEVEL SECURITY (RLS)
alter table public.profiles enable row level security;
alter table public.face_embeddings enable row level security;
alter table public.access_logs enable row level security;
alter table public.school_settings enable row level security;

-- ---- Policies: profiles ----
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_select_admin_or_portaria" on public.profiles;
create policy "profiles_select_admin_or_portaria"
  on public.profiles for select
  to authenticated
  using (public.is_portaria_or_admin());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all"
  on public.profiles for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---- Policies: face_embeddings ----
drop policy if exists "faces_select_self_or_gate" on public.face_embeddings;
create policy "faces_select_self_or_gate"
  on public.face_embeddings for select
  to authenticated
  using (auth.uid() = user_id or public.is_portaria_or_admin());

drop policy if exists "faces_upsert_self" on public.face_embeddings;
create policy "faces_upsert_self"
  on public.face_embeddings for insert
  to authenticated
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "faces_update_self_or_admin" on public.face_embeddings;
create policy "faces_update_self_or_admin"
  on public.face_embeddings for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "faces_delete_self_or_admin" on public.face_embeddings;
create policy "faces_delete_self_or_admin"
  on public.face_embeddings for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- ---- Policies: access_logs ----
drop policy if exists "logs_select_portaria_or_admin" on public.access_logs;
create policy "logs_select_portaria_or_admin"
  on public.access_logs for select
  to authenticated
  using (public.is_portaria_or_admin());

drop policy if exists "logs_select_own" on public.access_logs;
create policy "logs_select_own"
  on public.access_logs for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "logs_insert_portaria_or_admin" on public.access_logs;
create policy "logs_insert_portaria_or_admin"
  on public.access_logs for insert
  to authenticated
  with check (public.is_portaria_or_admin());

-- ---- Policies: school_settings ----
drop policy if exists "settings_select_authenticated" on public.school_settings;
create policy "settings_select_authenticated"
  on public.school_settings for select
  to authenticated
  using (true);

drop policy if exists "settings_update_admin" on public.school_settings;
create policy "settings_update_admin"
  on public.school_settings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 11. SUPABASE STORAGE BUCKET PARA FOTOS FACIAIS
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'face-photos',
  'face-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "face_photos_authenticated_select" on storage.objects;
create policy "face_photos_authenticated_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'face-photos'
    and (
      public.is_portaria_or_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "face_photos_owner_or_admin_write" on storage.objects;
create policy "face_photos_owner_or_admin_write"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'face-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "face_photos_owner_or_admin_update" on storage.objects;
create policy "face_photos_owner_or_admin_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'face-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

-- ============================================================================
-- PRÓXIMO PASSO APÓS RODAR ESTE SQL:
-- 1. Preencha o arquivo .env na raiz do projeto com SUPABASE_URL,
--    SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY.
-- 2. Execute no terminal: `npm run seed:admin` para criar o primeiro
--    usuário Administrativo automaticamente.
--    (Ou cadastre-se pela tela de registro e execute manualmente:
--     UPDATE public.profiles SET role = 'admin' WHERE email = 'seu@email.com';)
-- ============================================================================
