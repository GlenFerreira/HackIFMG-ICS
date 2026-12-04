import type { NextFunction, Request, Response } from 'express';
import {
  hasAnyRole,
  hasPermission,
  type Permission,
  type UserRole,
} from '@school-access/shared';
import { AppError } from '../lib/errors.js';

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'Autenticação necessária.', 'UNAUTHENTICATED'));
    }
    if (!hasAnyRole(req.user.role, roles)) {
      return next(
        new AppError(
          403,
          'Você não tem permissão para acessar este recurso.',
          'FORBIDDEN_ROLE',
        ),
      );
    }
    return next();
  };
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'Autenticação necessária.', 'UNAUTHENTICATED'));
    }
    if (!hasPermission(req.user.role, permission)) {
      return next(
        new AppError(
          403,
          `Acesso negado: permissão insuficiente (${permission}).`,
          'FORBIDDEN_PERMISSION',
        ),
      );
    }
    return next();
  };
}
