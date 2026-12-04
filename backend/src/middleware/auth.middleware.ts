import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '@school-access/shared';
import type { DataRepository } from '../repositories/types.js';
import { AppError } from '../lib/errors.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
      accessToken?: string;
    }
  }
}

export function createAuthMiddleware(repo: DataRepository) {
  return async function authenticate(req: Request, _res: Response, next: NextFunction) {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        throw new AppError(401, 'Token de autenticação não informado.', 'MISSING_TOKEN');
      }

      const token = header.slice('Bearer '.length).trim();
      if (!token) {
        throw new AppError(401, 'Token de autenticação inválido.', 'INVALID_TOKEN');
      }

      const user = await repo.verifyAccessToken(token);
      if (!user) {
        throw new AppError(401, 'Sessão inválida ou expirada. Faça login novamente.', 'INVALID_TOKEN');
      }

      if (!user.is_active) {
        throw new AppError(403, 'Sua conta está desativada. Procure o setor administrativo.', 'USER_INACTIVE');
      }

      req.user = user;
      req.accessToken = token;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createOptionalAuthMiddleware(repo: DataRepository) {
  return async function optionalAuthenticate(req: Request, _res: Response, next: NextFunction) {
    try {
      const header = req.headers.authorization;
      if (header && header.startsWith('Bearer ')) {
        const token = header.slice('Bearer '.length).trim();
        if (token) {
          const user = await repo.verifyAccessToken(token);
          if (user && user.is_active) {
            req.user = user;
            req.accessToken = token;
          }
        }
      }
      next();
    } catch {
      next();
    }
  };
}
