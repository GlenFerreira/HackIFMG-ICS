import { Router } from 'express';
import type { DataRepository } from '../repositories/types.js';

export function createHealthRouter(repo: DataRepository): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const health = await repo.checkHealth();
      res.status(health.ok ? 200 : 503).json({
        status: health.ok ? 'ok' : 'degraded',
        timestamp: new Date().toISOString(),
        ...health,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
