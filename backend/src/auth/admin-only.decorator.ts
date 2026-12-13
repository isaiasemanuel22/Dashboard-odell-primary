import { SetMetadata } from '@nestjs/common';

export const ADMIN_ONLY_KEY = 'adminOnly';
/**
 * Cambios reservados a admin (§16.2, §22); las lecturas (GET) siguen abiertas.
 * `@AdminOnly(false)` en un método lo libera dentro de un controlador marcado.
 */
export const AdminOnly = (adminOnly = true) =>
  SetMetadata(ADMIN_ONLY_KEY, adminOnly);
