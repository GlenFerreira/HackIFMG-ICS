import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { AppError } from './lib/errors.js';
import {
  createAuthMiddleware,
  createOptionalAuthMiddleware,
} from './middleware/auth.middleware.js';
import type { DataRepository } from './repositories/types.js';
import { createAccessRouter } from './routes/access.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createFacesRouter } from './routes/faces.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createSettingsRouter } from './routes/settings.routes.js';
import { createUsersRouter } from './routes/users.routes.js';

export interface CreateAppOptions {
  repository: DataRepository;
  corsOrigin?: string;
}

export function createApp({ repository, corsOrigin = '*' }: CreateAppOptions) {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((o) => o.trim()),
      credentials: true,
    }),
  );
  // Limite de 6MB para suportar miniaturas JPEG/WebP base64 junto do embedding 128D
  app.use(express.json({ limit: '6mb' }));

  const authenticate = createAuthMiddleware(repository);
  const optionalAuthenticate = createOptionalAuthMiddleware(repository);

  app.use('/api/health', createHealthRouter(repository));
  app.use('/api/auth', createAuthRouter(repository, authenticate));
  app.use('/api/users', createUsersRouter(repository, authenticate));
  app.use('/api/faces', createFacesRouter(repository, authenticate));
  app.use('/api/access', createAccessRouter(repository, authenticate));
  app.use('/api/settings', createSettingsRouter(repository, authenticate, optionalAuthenticate));

  app.use((_req, res) => {
    res.status(404).json({
      error: 'Rota não encontrada.',
      code: 'NOT_FOUND',
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      const firstIssue = err.issues[0];
      return res.status(400).json({
        error: firstIssue?.message ?? 'Dados de entrada inválidos.',
        code: 'VALIDATION_ERROR',
        issues: err.issues,
      });
    }

    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        details: err.details,
      });
    }

    console.error('[API Error]', err);
    return res.status(500).json({
      error: 'Erro interno inesperado no servidor.',
      code: 'INTERNAL_SERVER_ERROR',
    });
  });

  return app;
}
