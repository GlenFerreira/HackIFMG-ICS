import { Router, type RequestHandler } from 'express';
import {
  canEnrollFaceForUser,
  enrollFaceSchema,
  hasPermission,
} from '@school-access/shared';
import { AppError } from '../lib/errors.js';
import type { DataRepository } from '../repositories/types.js';

export function createFacesRouter(repo: DataRepository, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);

  /**
   * Cadastra ou atualiza a biometria facial (embedding 128D de 1 foto).
   * - Alunos, professores, administrativos e porteiros: apenas para si mesmos.
   * - Admin: para si mesmo ou para qualquer usuário via `user_id`.
   */
  router.post('/enroll', async (req, res, next) => {
    try {
      const parsed = enrollFaceSchema.parse(req.body);
      const actor = req.user!;
      const targetUserId = parsed.user_id ?? actor.id;

      if (!canEnrollFaceForUser(actor.id, actor.role, targetUserId)) {
        throw new AppError(
          403,
          'Você só tem permissão para cadastrar ou atualizar a sua própria foto facial.',
          'FORBIDDEN_FACE_ENROLL',
        );
      }

      const targetUser = await repo.getUserById(targetUserId);
      if (!targetUser) {
        throw new AppError(404, 'Usuário de destino não encontrado.', 'USER_NOT_FOUND');
      }

      const saved = await repo.upsertFaceEmbedding({
        user_id: targetUserId,
        descriptor: parsed.descriptor,
        photo_base64: parsed.photo_base64 ?? null,
        quality_score: parsed.quality_score ?? null,
        model_version: parsed.model_version,
        enrolled_by: actor.id,
      });

      const refreshedUser = await repo.getUserById(targetUserId);

      res.status(201).json({
        enrolled: true,
        face: {
          id: saved.id,
          user_id: saved.user_id,
          photo_url: saved.photo_url,
          model_version: saved.model_version,
          quality_score: saved.quality_score,
          updated_at: saved.updated_at,
        },
        user: refreshedUser,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', async (req, res, next) => {
    try {
      const face = await repo.getFaceEmbeddingByUserId(req.user!.id);
      res.json({
        enrolled: Boolean(face),
        face: face
          ? {
              id: face.id,
              user_id: face.user_id,
              photo_url: face.photo_url,
              model_version: face.model_version,
              quality_score: face.quality_score,
              updated_at: face.updated_at,
            }
          : null,
      });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:userId', async (req, res, next) => {
    try {
      const targetUserId = String(req.params.userId);
      const actor = req.user!;

      if (actor.id !== targetUserId && !hasPermission(actor.role, 'faces:delete_any')) {
        throw new AppError(403, 'Você só pode remover a sua própria biometria facial.', 'FORBIDDEN');
      }

      await repo.deleteFaceEmbedding(targetUserId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
