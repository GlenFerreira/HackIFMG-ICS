import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carrega o .env da raiz do monorepo (ou da pasta atual como fallback)
const candidateEnvPaths = [
  path.resolve(__dirname, '../../../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env'),
];

for (const envPath of candidateEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

export interface AppEnv {
  PORT: number;
  NODE_ENV: string;
  CORS_ORIGIN: string;
  DATA_PROVIDER: 'supabase' | 'memory';
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  SUPABASE_STORAGE_BUCKET: string;
  FACE_MATCH_THRESHOLD: number;
  ACCESS_COOLDOWN_SECONDS: number;
  INITIAL_ADMIN_NAME: string;
  INITIAL_ADMIN_EMAIL: string;
  INITIAL_ADMIN_PASSWORD: string;
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function loadEnv(): AppEnv {
  const providerRaw = (process.env.DATA_PROVIDER ?? 'supabase').toLowerCase().trim();
  const DATA_PROVIDER: 'supabase' | 'memory' = providerRaw === 'memory' ? 'memory' : 'supabase';

  return {
    PORT: parseNumber(process.env.PORT, 3001),
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    DATA_PROVIDER,
    SUPABASE_URL: (process.env.SUPABASE_URL ?? '').trim(),
    SUPABASE_ANON_KEY: (process.env.SUPABASE_ANON_KEY ?? '').trim(),
    SUPABASE_SERVICE_ROLE_KEY: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
    SUPABASE_STORAGE_BUCKET: (process.env.SUPABASE_STORAGE_BUCKET ?? 'face-photos').trim(),
    FACE_MATCH_THRESHOLD: parseNumber(process.env.FACE_MATCH_THRESHOLD, 0.50),
    ACCESS_COOLDOWN_SECONDS: parseNumber(process.env.ACCESS_COOLDOWN_SECONDS, 10),
    INITIAL_ADMIN_NAME: (process.env.INITIAL_ADMIN_NAME ?? 'Administrador Escolar').trim(),
    INITIAL_ADMIN_EMAIL: (process.env.INITIAL_ADMIN_EMAIL ?? 'admin@escola.com').trim(),
    INITIAL_ADMIN_PASSWORD: (process.env.INITIAL_ADMIN_PASSWORD ?? 'Admin@123456').trim(),
  };
}

export function isSupabaseConfigured(env: AppEnv): boolean {
  const hasRealUrl =
    env.SUPABASE_URL.startsWith('https://') &&
    !env.SUPABASE_URL.includes('SEU-PROJETO');
  const hasAnon =
    env.SUPABASE_ANON_KEY.length > 20 &&
    !env.SUPABASE_ANON_KEY.includes('sua-chave-publica');
  const hasService =
    env.SUPABASE_SERVICE_ROLE_KEY.length > 20 &&
    !env.SUPABASE_SERVICE_ROLE_KEY.includes('sua-chave-secreta');

  return hasRealUrl && hasAnon && hasService;
}
