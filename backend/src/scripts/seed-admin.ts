import { isSupabaseConfigured, loadEnv } from '../config/env.js';
import { SupabaseRepository } from '../repositories/supabase.repository.js';

async function main() {
  const env = loadEnv();

  if (!isSupabaseConfigured(env)) {
    console.error(
      'Erro: Configure SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY no arquivo .env antes de executar seed:admin.',
    );
    process.exit(1);
  }

  const repo = new SupabaseRepository(env);
  const health = await repo.checkHealth();
  if (!health.ok) {
    console.error(`Erro na verificação do Supabase: ${health.message}`);
    process.exit(1);
  }

  const existingUsers = await repo.listUsers({ search: env.INITIAL_ADMIN_EMAIL });
  const found = existingUsers.find(
    (u) => u.email.toLowerCase() === env.INITIAL_ADMIN_EMAIL.toLowerCase(),
  );

  if (found) {
    if (found.role !== 'admin') {
      await repo.updateUser(found.id, { role: 'admin', is_active: true });
      console.log(`Usuário ${found.email} promovido para o perfil 'admin'.`);
    } else {
      console.log(`Administrador inicial ${found.email} já existe no Supabase.`);
    }
    return;
  }

  const created = await repo.createUser({
    full_name: env.INITIAL_ADMIN_NAME,
    email: env.INITIAL_ADMIN_EMAIL,
    password: env.INITIAL_ADMIN_PASSWORD,
    role: 'admin',
    registration_code: 'ADM-001',
    department_or_class: 'Diretoria / Administração',
    is_active: true,
  });

  console.log('Primeiro usuário Administrativo criado com sucesso no Supabase:');
  console.log(`  Nome : ${created.full_name}`);
  console.log(`  Email: ${created.email}`);
  console.log(`  Perfil: ${created.role}`);
}

main().catch((err) => {
  console.error('Falha ao criar administrador inicial:', err);
  process.exit(1);
});
