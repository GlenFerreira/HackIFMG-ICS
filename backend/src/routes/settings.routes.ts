import { Router, type RequestHandler } from 'express';
import { updateSettingsSchema } from '@school-access/shared';
import { requirePermission } from '../middleware/rbac.middleware.js';
import type { DataRepository } from '../repositories/types.js';

export function createSettingsRouter(
  repo: DataRepository,
  authenticate: RequestHandler,
  optionalAuthenticate: RequestHandler,
): Router {
  const router = Router();

  // Público recebe nome da escola e se auto-cadastro está aberto; admin/portaria recebe tudo
  router.get('/', optionalAuthenticate, async (req, res, next) => {
    try {
      const settings = await repo.getSettings();
      if (req.user && (req.user.role === 'admin' || req.user.role === 'portaria')) {
        return res.json({ settings });
      }
      return res.json({
        settings: {
          school_name: settings.school_name,
          allow_self_registration: settings.allow_self_registration,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/', authenticate, requirePermission('settings:manage'), async (req, res, next) => {
    try {
      const parsed = updateSettingsSchema.parse(req.body);
      const updated = await repo.updateSettings(parsed);
      res.json({ settings: updated });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
