import { describe, expect, it } from 'vitest';
import {
  canEditTargetUser,
  canEnrollFaceForUser,
  canOperateGate,
  canViewAllAccessLogs,
  distanceToConfidence,
  euclideanDistance,
  FACE_DESCRIPTOR_LENGTH,
  findBestFaceMatch,
  hasPermission,
  isValidFaceDescriptor,
  selfRegisterSchema,
} from '../index.js';

function makeDescriptor(seed: number, noise = 0): number[] {
  return Array.from({ length: FACE_DESCRIPTOR_LENGTH }, (_, idx) => {
    const base = Math.sin((idx + 1) * seed) * 0.25;
    const jitter = noise ? Math.cos(idx * 7.3) * noise : 0;
    return Number((base + jitter).toFixed(6));
  });
}

describe('RBAC permissions matrix', () => {
  it('concede controle total ao admin', () => {
    expect(hasPermission('admin', 'users:list')).toBe(true);
    expect(hasPermission('admin', 'users:create')).toBe(true);
    expect(hasPermission('admin', 'users:edit_any')).toBe(true);
    expect(hasPermission('admin', 'users:delete_any')).toBe(true);
    expect(hasPermission('admin', 'faces:enroll_any')).toBe(true);
    expect(hasPermission('admin', 'gate:operate')).toBe(true);
    expect(hasPermission('admin', 'logs:view_all')).toBe(true);
    expect(hasPermission('admin', 'settings:manage')).toBe(true);
  });

  it('permite à portaria operar terminal e ver todos os acessos, mas não gerenciar usuários', () => {
    expect(canOperateGate('portaria')).toBe(true);
    expect(canViewAllAccessLogs('portaria')).toBe(true);
    expect(hasPermission('portaria', 'users:list')).toBe(false);
    expect(hasPermission('portaria', 'users:create')).toBe(false);
    expect(hasPermission('portaria', 'settings:manage')).toBe(false);
  });

  it('restringe aluno, professor e administrativo apenas ao próprio cadastro e biometria', () => {
    for (const role of ['aluno', 'professor', 'administrativo'] as const) {
      expect(canEditTargetUser('user-1', role, 'user-1')).toBe(true);
      expect(canEditTargetUser('user-1', role, 'user-2')).toBe(false);
      expect(canEnrollFaceForUser('user-1', role, 'user-1')).toBe(true);
      expect(canEnrollFaceForUser('user-1', role, 'user-2')).toBe(false);
      expect(canViewAllAccessLogs(role)).toBe(false);
      expect(canOperateGate(role)).toBe(false);
      expect(hasPermission(role, 'users:create')).toBe(false);
    }
  });

  it('impede auto-cadastro como admin ou portaria no schema Zod', () => {
    expect(
      selfRegisterSchema.safeParse({
        full_name: 'Teste',
        email: 'teste@escola.com',
        password: 'Password123',
        role: 'admin',
      }).success,
    ).toBe(false);

    expect(
      selfRegisterSchema.safeParse({
        full_name: 'Teste',
        email: 'teste@escola.com',
        password: 'Password123',
        role: 'portaria',
      }).success,
    ).toBe(false);

    expect(
      selfRegisterSchema.safeParse({
        full_name: 'Aluno Novo',
        email: 'aluno.novo@escola.com',
        password: 'Password123',
        role: 'aluno',
      }).success,
    ).toBe(true);
  });
});

describe('Face matching math (128D embeddings)', () => {
  it('valida descritores corretos e rejeita vetores inválidos ou zerados', () => {
    expect(isValidFaceDescriptor(makeDescriptor(1.5))).toBe(true);
    expect(isValidFaceDescriptor(new Array(128).fill(0))).toBe(false);
    expect(isValidFaceDescriptor([0.1, 0.2, 0.3])).toBe(false);
    expect(isValidFaceDescriptor(null)).toBe(false);
  });

  it('reconhece a mesma pessoa com variação leve e rejeita pessoas diferentes', () => {
    const alunoA = makeDescriptor(1.1);
    const alunoB = makeDescriptor(4.7);
    const probeMesmoAlunoA = makeDescriptor(1.1, 0.02);
    const probeDesconhecido = makeDescriptor(9.3);

    const candidates = [
      { userId: 'aluno-a', descriptor: alunoA },
      { userId: 'aluno-b', descriptor: alunoB },
    ];

    const matched = findBestFaceMatch(probeMesmoAlunoA, candidates, 0.5);
    expect(matched.matched).toBe(true);
    expect(matched.userId).toBe('aluno-a');
    expect(matched.distance).not.toBeNull();
    expect(matched.distance!).toBeLessThan(0.3);
    expect(matched.confidence).toBeGreaterThan(70);

    const denied = findBestFaceMatch(probeDesconhecido, candidates, 0.5);
    expect(denied.matched).toBe(false);
    expect(denied.userId).toBeNull();
  });

  it('calcula distância zero para vetores idênticos e confiança 100%', () => {
    const vec = makeDescriptor(2.3);
    const dist = euclideanDistance(vec, vec);
    expect(dist).toBe(0);
    expect(distanceToConfidence(dist)).toBe(100);
  });
});
