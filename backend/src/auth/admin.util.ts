import { ForbiddenException, Logger } from '@nestjs/common';
import type { Request } from 'express';
import type { UserAccessService } from '../users/user-access.service';

const logger = new Logger('Permisos');

/**
 * Solo un administrador logueado. Las llaves de agente nunca pasan.
 * En local sin Bearer (REQUIRE_AUTH=false) se trata como admin.
 */
export function assertAdmin(
  request: Pick<Request, 'user' | 'appUser' | 'apiKey'>,
  requireAuth: boolean,
): void {
  if (request.apiKey) {
    throw new ForbiddenException('Una llave de agente no puede hacer esto');
  }
  if (request.appUser?.isAdmin) return;
  if (!request.user && !requireAuth) return;
  throw new ForbiddenException(
    'Solo un administrador puede manejar las llaves de acceso',
  );
}

/**
 * Acciones de admin (§16.2, §22). Con REQUIRE_AUTH=false no se restringe.
 * Si la base no tiene ningún admin activo tampoco, para que nadie quede
 * bloqueado, y se deja un aviso en el log.
 */
export async function canActAsAdmin(
  request: Pick<Request, 'appUser' | 'apiKey'>,
  requireAuth: boolean,
  userAccess: Pick<UserAccessService, 'hasActiveAdmin'>,
): Promise<boolean> {
  if (request.apiKey) return false;
  if (!requireAuth || request.appUser?.isAdmin) return true;
  if (await userAccess.hasActiveAdmin()) return false;
  logger.warn(
    'No hay ningún administrador activo: las acciones de admin quedan abiertas a todos',
  );
  return true;
}
