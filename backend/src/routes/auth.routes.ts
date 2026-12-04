import { Router } from 'express';
import { loginSchema, selfRegisterSchema } from '@school-access/shared';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import type { DataRepository } from '../repositories/types.js';
import type { RequestHandler } from 'express';

const refreshSchema = z.object({
  refreshToken: z.string().min(10, 'Refresh token inválido.'),
});

export function createAuthRouter(repo: DataRepository, authenticate: RequestHandler): Router {
  const router = Router();

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const session = await repo.login(parsed.email, parsed.password);
      res.json(session);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Auto-cadastro permitido apenas para: aluno, professor ou administrativo.
   * Permite já cadastrar o rosto (1 foto -> descriptor 128D) no mesmo fluxo!
   */
  router.post('/register', async (req, res, next) => {
    try {
      const settings = await repo.getSettings();
      if (!settings.allow_self_registration) {
        throw new AppError(
          403,
          'O auto-cadastro está desativado. Solicite o cadastro ao setor administrativo.',
          'SELF_REGISTRATION_DISABLED',
        );
      }

      const parsed = selfRegisterSchema.parse(req.body);

      const createdUser = await repo.createUser({
        full_name: parsed.full_name,
        email: parsed.email,
        password: parsed.password,
        role: parsed.role,
        registration_code: parsed.registration_code ?? null,
        department_or_class: parsed.department_or_class ?? null,
        phone: parsed.phone ?? null,
        is_active: true,
      });

      if (parsed.face_descriptor) {
        await repo.upsertFaceEmbedding({
          user_id: createdUser.id,
          descriptor: parsed.face_descriptor,
          photo_base64: parsed.photo_base64 ?? null,
          quality_score: parsed.quality_score ?? null,
          model_version: 'face-api-resnet34-128d',
          enrolled_by: createdUser.id,
        });
      }

      const session = await repo.login(parsed.email, parsed.password);
      res.status(201).json(session);
    } catch (error) {
      next(error);
    }
  });

  router.post('/refresh', async (req, res, next) => {
    try {
      const parsed = refreshSchema.parse(req.body);
      const session = await repo.refreshSession(parsed.refreshToken);
      res.json(session);
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', authenticate, async (req, res, next) => {
    try {
      const freshUser = await repo.getUserById(req.user!.id);
      if (!freshUser) {
        throw new AppError(404, 'Usuário não encontrado.');
      }
      res.json({ user: freshUser });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
