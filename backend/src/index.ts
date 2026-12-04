import { createApp } from './app.js';
import { isSupabaseConfigured, loadEnv } from './config/env.js';
import { MemoryRepository } from './repositories/memory.repository.js';
import { SupabaseRepository } from './repositories/supabase.repository.js';
import type { DataRepository } from './repositories/types.js';

const env = loadEnv();

let repository: DataRepository;

if (env.DATA_PROVIDER === 'memory') {
  repository = new MemoryRepository({
    seedDemoUsers: true,
    threshold: env.FACE_MATCH_THRESHOLD,
    cooldownSeconds: env.ACCESS_COOLDOWN_SECONDS,
  });
  console.warn('[Backend] ATENÇÃO: Executando em modo DATA_PROVIDER=memory (dados não persistem no Supabase).');
} else {
  repository = new SupabaseRepository(env);
  if (!isSupabaseConfigured(env)) {
    console.warn(
      '[Backend] AVISO: Credenciais do Supabase ainda estão com valores de exemplo no .env.\n' +
        '          Configure SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY e rode database/schema.sql.',
    );
  }
}

const app = createApp({
  repository,
  corsOrigin: env.CORS_ORIGIN,
});

app.listen(env.PORT, () => {
  console.log(`[Backend] API de Reconhecimento Facial Escolar rodando em http://localhost:${env.PORT}`);
  console.log(`[Backend] Provedor de dados: ${repository.providerName}`);
});
