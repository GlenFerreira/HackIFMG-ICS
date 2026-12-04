import { Router, type RequestHandler } from 'express';
import {
  canViewAllAccessLogs,
  findBestFaceMatch,
  recognizeFaceSchema,
  userRoleSchema,
  type AccessDirection,
  type AccessStatus,
  type RecognitionResponse,
  type UserRole,
} from '@school-access/shared';
import { requirePermission } from '../middleware/rbac.middleware.js';
import type { DataRepository } from '../repositories/types.js';

export function createAccessRouter(repo: DataRepository, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);

  /**
   * Terminal da Portaria: identifica o rosto contra a base cadastrada e registra o acesso.
   * Permitido exclusivamente para perfis com `gate:operate` (portaria e admin).
   */
  router.post('/recognize', requirePermission('gate:operate'), async (req, res, next) => {
    try {
      const parsed = recognizeFaceSchema.parse(req.body);
      const operator = req.user!;
      const settings = await repo.getSettings();
      const candidates = await repo.getAllActiveFaceEmbeddings();

      const matchResult = findBestFaceMatch(
        parsed.descriptor,
        candidates.map((c) => ({
          userId: c.user.id,
          descriptor: c.embedding.descriptor,
        })),
        settings.match_threshold,
      );

      // Rosto não reconhecido na base
      if (!matchResult.matched || !matchResult.userId) {
        const deniedLog = await repo.createAccessLog({
          user_id: null,
          matched_name: 'Desconhecido',
          matched_role: null,
          registration_code: null,
          status: 'denied',
          direction: parsed.direction,
          confidence: matchResult.confidence,
          distance: matchResult.distance,
          reason:
            candidates.length === 0
              ? 'Nenhuma biometria facial cadastrada no sistema.'
              : 'Rosto não reconhecido na base escolar.',
          gate_operator_id: operator.id,
          gate_name: parsed.gate_name,
          snapshot_base64: parsed.snapshot_base64 ?? null,
        });

        const response: RecognitionResponse = {
          recognized: false,
          status: 'denied',
          reason: deniedLog.reason,
          confidence: matchResult.confidence,
          distance: matchResult.distance,
          threshold: settings.match_threshold,
          user: null,
          log: deniedLog,
        };
        return res.json(response);
      }

      const matchedEntry = candidates.find((c) => c.user.id === matchResult.userId)!;
      const matchedUser = matchedEntry.user;

      // Usuário reconhecido, mas bloqueado/inativo pela administração
      if (!matchedUser.is_active) {
        const blockedLog = await repo.createAccessLog({
          user_id: matchedUser.id,
          matched_name: matchedUser.full_name,
          matched_role: matchedUser.role,
          registration_code: matchedUser.registration_code,
          status: 'denied',
          direction: parsed.direction,
          confidence: matchResult.confidence,
          distance: matchResult.distance,
          reason: 'Cadastro inativo/bloqueado pela administração.',
          gate_operator_id: operator.id,
          gate_name: parsed.gate_name,
          snapshot_base64: parsed.snapshot_base64 ?? null,
        });

        const response: RecognitionResponse = {
          recognized: true,
          status: 'denied',
          reason: blockedLog.reason,
          confidence: matchResult.confidence,
          distance: matchResult.distance,
          threshold: settings.match_threshold,
          user: {
            id: matchedUser.id,
            full_name: matchedUser.full_name,
            email: matchedUser.email,
            role: matchedUser.role,
            registration_code: matchedUser.registration_code,
            department_or_class: matchedUser.department_or_class,
            avatar_url: matchedUser.avatar_url,
            is_active: matchedUser.is_active,
          },
          log: blockedLog,
        };
        return res.json(response);
      }

      // Evita registros duplicados em sequência (cooldown configurável)
      if (settings.cooldown_seconds > 0) {
        const lastLog = await repo.getLastGrantedLogForUser(matchedUser.id);
        if (lastLog) {
          const elapsedSeconds = (Date.now() - new Date(lastLog.created_at).getTime()) / 1000;
          if (elapsedSeconds < settings.cooldown_seconds && lastLog.direction === parsed.direction) {
            const response: RecognitionResponse = {
              recognized: true,
              status: 'granted',
              reason: `Acesso já registrado há ${Math.max(1, Math.round(elapsedSeconds))}s (cooldown ativo).`,
              cooldownSkipped: true,
              confidence: matchResult.confidence,
              distance: matchResult.distance,
              threshold: settings.match_threshold,
              user: {
                id: matchedUser.id,
                full_name: matchedUser.full_name,
                email: matchedUser.email,
                role: matchedUser.role,
                registration_code: matchedUser.registration_code,
                department_or_class: matchedUser.department_or_class,
                avatar_url: matchedUser.avatar_url,
                is_active: matchedUser.is_active,
              },
              log: lastLog,
            };
            return res.json(response);
          }
        }
      }

      const grantedLog = await repo.createAccessLog({
        user_id: matchedUser.id,
        matched_name: matchedUser.full_name,
        matched_role: matchedUser.role,
        registration_code: matchedUser.registration_code,
        status: 'granted',
        direction: parsed.direction,
        confidence: matchResult.confidence,
        distance: matchResult.distance,
        reason: 'Reconhecimento facial validado na portaria.',
        gate_operator_id: operator.id,
        gate_name: parsed.gate_name,
        snapshot_base64: parsed.snapshot_base64 ?? null,
      });

      const response: RecognitionResponse = {
        recognized: true,
        status: 'granted',
        reason: grantedLog.reason,
        confidence: matchResult.confidence,
        distance: matchResult.distance,
        threshold: settings.match_threshold,
        user: {
          id: matchedUser.id,
          full_name: matchedUser.full_name,
          email: matchedUser.email,
          role: matchedUser.role,
          registration_code: matchedUser.registration_code,
          department_or_class: matchedUser.department_or_class,
          avatar_url: matchedUser.avatar_url,
          is_active: matchedUser.is_active,
        },
        log: grantedLog,
      };
      return res.json(response);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Histórico de acessos:
   * - Portaria e Admin: veem TODOS os acessos da escola (com filtros).
   * - Aluno, Professor e Administrativo: veem APENAS seus próprios acessos.
   */
  router.get('/logs', async (req, res, next) => {
    try {
      const actor = req.user!;
      const canSeeAll = canViewAllAccessLogs(actor.role);

      const status =
        req.query.status === 'granted' || req.query.status === 'denied'
          ? (req.query.status as AccessStatus)
          : undefined;

      const direction =
        req.query.direction === 'entry' || req.query.direction === 'exit'
          ? (req.query.direction as AccessDirection)
          : undefined;

      let role: UserRole | undefined;
      if (canSeeAll && typeof req.query.role === 'string' && req.query.role.length > 0 && req.query.role !== 'all') {
        role = userRoleSchema.parse(req.query.role);
      }

      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const offset = req.query.offset ? Number(req.query.offset) : 0;
      const search = canSeeAll && typeof req.query.search === 'string' ? req.query.search : undefined;
      const from = typeof req.query.from === 'string' ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' ? req.query.to : undefined;

      const userIdFilter = canSeeAll
        ? typeof req.query.user_id === 'string' && req.query.user_id.length > 0
          ? req.query.user_id
          : undefined
        : actor.id;

      const result = await repo.listAccessLogs({
        user_id: userIdFilter,
        status,
        direction,
        role,
        search,
        from,
        to,
        limit: Number.isFinite(limit) ? limit : 50,
        offset: Number.isFinite(offset) ? offset : 0,
      });

      res.json({
        scope: canSeeAll ? 'all' : 'self',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/stats', async (req, res, next) => {
    try {
      const actor = req.user!;
      const canSeeAll = canViewAllAccessLogs(actor.role);
      const stats = await repo.getStats(canSeeAll ? undefined : actor.id);
      res.json({
        scope: canSeeAll ? 'all' : 'self',
        stats,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
