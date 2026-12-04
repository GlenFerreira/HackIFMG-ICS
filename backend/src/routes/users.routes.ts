import { Router, type RequestHandler } from 'express';
import {
  adminCreateUserSchema,
  adminUpdateUserSchema,
  canEditTargetUser,
  hasPermission,
  updateSelfProfileSchema,
  userRoleSchema,
  type UserRole,
} from '@school-access/shared';
import { AppError } from '../lib/errors.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import type { DataRepository } from '../repositories/types.js';

export function createUsersRouter(repo: DataRepository, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);

  // Próprio perfil — todos os perfis autenticados (aluno, professor, administrativo, portaria, admin)
  router.get('/me', async (req, res, next) => {
    try {
      const profile = await repo.getUserById(req.user!.id);
      if (!profile) {
        throw new AppError(404, 'Perfil não encontrado.');
      }
      res.json({ user: profile });
    } catch (error) {
      next(error);
    }
  });

  // Edita APENAS o próprio cadastro (nunca aceita role ou is_active)
  router.patch('/me', requirePermission('users:edit_self'), async (req, res, next) => {
    try {
      if ('role' in req.body || 'is_active' in req.body) {
        throw new AppError(
          403,
          'Você não pode alterar seu próprio perfil (role) ou status de ativação.',
          'FORBIDDEN_FIELD',
        );
      }
      const parsed = updateSelfProfileSchema.parse(req.body);
      const updated = await repo.updateUser(req.user!.id, parsed);
      res.json({ user: updated });
    } catch (error) {
      next(error);
    }
  });

  // Listagem completa de usuários — SOMENTE ADMIN
  router.get('/', requirePermission('users:list'), async (req, res, next) => {
    try {
      let role: UserRole | undefined;
      if (typeof req.query.role === 'string' && req.query.role.length > 0 && req.query.role !== 'all') {
        role = userRoleSchema.parse(req.query.role);
      }

      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const active =
        req.query.active === 'true' ? true : req.query.active === 'false' ? false : undefined;

      const users = await repo.listUsers({ role, search, active });
      res.json({ users, total: users.length });
    } catch (error) {
      next(error);
    }
  });

  // Criar qualquer perfil (portaria, aluno, professor, administrativo, admin) — SOMENTE ADMIN
  router.post('/', requirePermission('users:create'), async (req, res, next) => {
    try {
      const parsed = adminCreateUserSchema.parse(req.body);
      const created = await repo.createUser({
        full_name: parsed.full_name,
        email: parsed.email,
        password: parsed.password,
        role: parsed.role,
        registration_code: parsed.registration_code ?? null,
        department_or_class: parsed.department_or_class ?? null,
        phone: parsed.phone ?? null,
        is_active: parsed.is_active,
      });

      if (parsed.face_descriptor) {
        await repo.upsertFaceEmbedding({
          user_id: created.id,
          descriptor: parsed.face_descriptor,
          photo_base64: parsed.photo_base64 ?? null,
          quality_score: parsed.quality_score ?? null,
          model_version: 'face-api-resnet34-128d',
          enrolled_by: req.user!.id,
        });
      }

      const refreshed = await repo.getUserById(created.id);
      res.status(201).json({ user: refreshed ?? created });
    } catch (error) {
      next(error);
    }
  });

  // Detalhe de usuário — ADMIN ou o próprio usuário
  router.get('/:id', async (req, res, next) => {
    try {
      const targetId = String(req.params.id);
      const actor = req.user!;

      if (actor.id !== targetId && !hasPermission(actor.role, 'users:list')) {
        throw new AppError(403, 'Você só pode visualizar o seu próprio cadastro.', 'FORBIDDEN');
      }

      const user = await repo.getUserById(targetId);
      if (!user) {
        throw new AppError(404, 'Usuário não encontrado.', 'USER_NOT_FOUND');
      }
      res.json({ user });
    } catch (error) {
      next(error);
    }
  });

  // Edição de usuário — ADMIN pode editar qualquer campo de qualquer pessoa;
  // demais perfis só podem editar o próprio cadastro (sem role/is_active)
  router.patch('/:id', async (req, res, next) => {
    try {
      const targetId = String(req.params.id);
      const actor = req.user!;

      if (!canEditTargetUser(actor.id, actor.role, targetId)) {
        throw new AppError(403, 'Você só tem permissão para editar o seu próprio cadastro.', 'FORBIDDEN');
      }

      if (hasPermission(actor.role, 'users:edit_any')) {
        const parsed = adminUpdateUserSchema.parse(req.body);
        if (actor.id === targetId && parsed.is_active === false) {
          throw new AppError(400, 'Um administrador não pode desativar a própria conta.');
        }
        const updated = await repo.updateUser(targetId, parsed);
        return res.json({ user: updated });
      }

      if ('role' in req.body || 'is_active' in req.body) {
        throw new AppError(403, 'Alteração de papel ou status permitida apenas para administradores.', 'FORBIDDEN_FIELD');
      }

      const parsed = updateSelfProfileSchema.parse(req.body);
      const updated = await repo.updateUser(targetId, parsed);
      return res.json({ user: updated });
    } catch (error) {
      next(error);
    }
  });

  // Exclusão de usuário — SOMENTE ADMIN
  router.delete('/:id', requirePermission('users:delete_any'), async (req, res, next) => {
    try {
      const targetId = String(req.params.id);
      if (targetId === req.user!.id) {
        throw new AppError(400, 'Não é permitido excluir a própria conta administrativa.', 'CANNOT_DELETE_SELF');
      }
      await repo.deleteUser(targetId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
