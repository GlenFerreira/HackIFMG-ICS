import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { FACE_DESCRIPTOR_LENGTH } from '@school-access/shared';
import { createApp } from '../app.js';
import { MemoryRepository } from '../repositories/memory.repository.js';

function makeDescriptor(seed: number, noise = 0): number[] {
  return Array.from({ length: FACE_DESCRIPTOR_LENGTH }, (_, idx) => {
    const base = Math.sin((idx + 1) * seed) * 0.25;
    const jitter = noise ? Math.cos(idx * 5.7) * noise : 0;
    return Number((base + jitter).toFixed(6));
  });
}

describe('API de Controle de Acesso Escolar (RBAC + Reconhecimento Facial)', () => {
  let repo: MemoryRepository;
  let app: ReturnType<typeof createApp>;

  async function loginAs(email: string, password = 'Password123!') {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return {
      token: res.body.accessToken as string,
      user: res.body.user as { id: string; role: string; full_name: string },
    };
  }

  beforeEach(() => {
    repo = new MemoryRepository({ seedDemoUsers: true, threshold: 0.5, cooldownSeconds: 10 });
    app = createApp({ repository: repo });
  });

  it('expõe /api/health corretamente', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.provider).toBe('memory');
  });

  it('permite ao Admin cadastrar porteiro, aluno, professor e administrativo', async () => {
    const admin = await loginAs('admin@escola.com');

    const rolesToCreate = [
      { role: 'portaria', email: 'novo.porteiro@escola.com', name: 'Novo Porteiro' },
      { role: 'aluno', email: 'novo.aluno@escola.com', name: 'Novo Aluno' },
      { role: 'professor', email: 'novo.prof@escola.com', name: 'Novo Professor' },
      { role: 'administrativo', email: 'novo.staff@escola.com', name: 'Novo Administrativo' },
    ] as const;

    for (const item of rolesToCreate) {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          full_name: item.name,
          email: item.email,
          password: 'Password123!',
          role: item.role,
        });
      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe(item.role);
    }

    const listRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.users.length).toBeGreaterThanOrEqual(9);
  });

  it('bloqueia auto-cadastro como admin/portaria e permite auto-cadastro de aluno com rosto', async () => {
    const forbiddenAdmin = await request(app).post('/api/auth/register').send({
      full_name: 'Tentativa Admin',
      email: 'hack@escola.com',
      password: 'Password123!',
      role: 'admin',
    });
    expect(forbiddenAdmin.status).toBe(400);

    const alunoFace = makeDescriptor(3.2);
    const registerRes = await request(app).post('/api/auth/register').send({
      full_name: 'Beatriz Aluna',
      email: 'beatriz@escola.com',
      password: 'Password123!',
      role: 'aluno',
      registration_code: 'RA-9999',
      department_or_class: '1º Ano C',
      face_descriptor: alunoFace,
    });
    expect(registerRes.status).toBe(201);
    expect(registerRes.body.user.role).toBe('aluno');
    expect(registerRes.body.user.has_face_enrolled).toBe(true);
  });

  it('enforça RBAC rigoroso para aluno, professor e administrativo (editam apenas próprio cadastro)', async () => {
    const aluno = await loginAs('aluno@escola.com');
    const professor = await loginAs('professor@escola.com');
    const staff = await loginAs('staff@escola.com');

    for (const actor of [aluno, professor, staff]) {
      // Pode editar o próprio cadastro
      const selfEdit = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ phone: '(11) 98888-7777' });
      expect(selfEdit.status).toBe(200);
      expect(selfEdit.body.user.phone).toBe('(11) 98888-7777');

      // NÃO pode escalar o próprio role
      const roleEscalation = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ role: 'admin' });
      expect(roleEscalation.status).toBe(403);

      // NÃO pode listar todos os usuários
      const listUsers = await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${actor.token}`);
      expect(listUsers.status).toBe(403);

      // NÃO pode operar o terminal da portaria
      const gateCall = await request(app)
        .post('/api/access/recognize')
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ descriptor: makeDescriptor(1.1), direction: 'entry' });
      expect(gateCall.status).toBe(403);

      // NÃO pode alterar configurações
      const settingsCall = await request(app)
        .patch('/api/settings')
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ match_threshold: 0.6 });
      expect(settingsCall.status).toBe(403);
    }

    // Aluno NÃO pode editar o professor nem cadastrar o rosto do professor
    const editOther = await request(app)
      .patch(`/api/users/${professor.user.id}`)
      .set('Authorization', `Bearer ${aluno.token}`)
      .send({ full_name: 'Alterado Indevidamente' });
    expect(editOther.status).toBe(403);

    const enrollOtherFace = await request(app)
      .post('/api/faces/enroll')
      .set('Authorization', `Bearer ${aluno.token}`)
      .send({ user_id: professor.user.id, descriptor: makeDescriptor(5.5) });
    expect(enrollOtherFace.status).toBe(403);
  });

  it('executa fluxo completo: aluno cadastra 1 foto -> portaria reconhece -> logs respeitam RBAC -> bloqueio impede acesso', async () => {
    const admin = await loginAs('admin@escola.com');
    const portaria = await loginAs('portaria@escola.com');
    const aluno = await loginAs('aluno@escola.com');
    const professor = await loginAs('professor@escola.com');

    // Portaria NÃO pode criar ou listar usuários
    const portariaUsers = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${portaria.token}`);
    expect(portariaUsers.status).toBe(403);

    // 1. Aluno cadastra o próprio rosto com 1 foto (descriptor 128D)
    const alunoFace = makeDescriptor(2.7);
    const enrollRes = await request(app)
      .post('/api/faces/enroll')
      .set('Authorization', `Bearer ${aluno.token}`)
      .send({ descriptor: alunoFace, quality_score: 0.96 });
    expect(enrollRes.status).toBe(201);
    expect(enrollRes.body.enrolled).toBe(true);

    // 2. Na próxima vez, portaria reconhece o aluno somente pelo rosto (com leve variação real)
    const recognizeOk = await request(app)
      .post('/api/access/recognize')
      .set('Authorization', `Bearer ${portaria.token}`)
      .send({
        descriptor: makeDescriptor(2.7, 0.015),
        direction: 'entry',
        gate_name: 'Portaria Principal',
      });
    expect(recognizeOk.status).toBe(200);
    expect(recognizeOk.body.recognized).toBe(true);
    expect(recognizeOk.body.status).toBe('granted');
    expect(recognizeOk.body.user.id).toBe(aluno.user.id);
    expect(recognizeOk.body.cooldownSkipped).toBeUndefined();

    // 3. Leitura imediata seguinte aciona cooldown sem duplicar log
    const recognizeCooldown = await request(app)
      .post('/api/access/recognize')
      .set('Authorization', `Bearer ${portaria.token}`)
      .send({
        descriptor: makeDescriptor(2.7, 0.01),
        direction: 'entry',
      });
    expect(recognizeCooldown.status).toBe(200);
    expect(recognizeCooldown.body.cooldownSkipped).toBe(true);

    // 4. Rosto desconhecido na portaria é negado e registrado
    const recognizeUnknown = await request(app)
      .post('/api/access/recognize')
      .set('Authorization', `Bearer ${portaria.token}`)
      .send({
        descriptor: makeDescriptor(8.9),
        direction: 'entry',
      });
    expect(recognizeUnknown.status).toBe(200);
    expect(recognizeUnknown.body.recognized).toBe(false);
    expect(recognizeUnknown.body.status).toBe('denied');

    // 5. Portaria vê TODOS os acessos (liberado + negado = 2)
    const portariaLogs = await request(app)
      .get('/api/access/logs')
      .set('Authorization', `Bearer ${portaria.token}`);
    expect(portariaLogs.status).toBe(200);
    expect(portariaLogs.body.scope).toBe('all');
    expect(portariaLogs.body.total).toBe(2);

    // 6. Aluno vê APENAS seu próprio acesso (1); Professor vê 0
    const alunoLogs = await request(app)
      .get('/api/access/logs')
      .set('Authorization', `Bearer ${aluno.token}`);
    expect(alunoLogs.status).toBe(200);
    expect(alunoLogs.body.scope).toBe('self');
    expect(alunoLogs.body.total).toBe(1);

    const profLogs = await request(app)
      .get('/api/access/logs')
      .set('Authorization', `Bearer ${professor.token}`);
    expect(profLogs.status).toBe(200);
    expect(profLogs.body.scope).toBe('self');
    expect(profLogs.body.total).toBe(0);

    // 7. Admin desativa o aluno -> portaria reconhece o rosto mas NEGA o acesso
    const deactivate = await request(app)
      .patch(`/api/users/${aluno.user.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ is_active: false });
    expect(deactivate.status).toBe(200);

    const blockedRes = await request(app)
      .post('/api/access/recognize')
      .set('Authorization', `Bearer ${portaria.token}`)
      .send({
        descriptor: makeDescriptor(2.7, 0.01),
        direction: 'exit',
      });
    expect(blockedRes.status).toBe(200);
    expect(blockedRes.body.recognized).toBe(true);
    expect(blockedRes.body.status).toBe('denied');
    expect(blockedRes.body.reason).toContain('inativo');
  });
});
