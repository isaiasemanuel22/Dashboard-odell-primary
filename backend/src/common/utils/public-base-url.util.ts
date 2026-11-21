import type { Request } from 'express';

/**
 * URL pública del backend (sin barra final): `PUBLIC_BASE_URL` si está
 * (túnel local), si no el protocolo y host de la request (Heroku).
 */
export function publicBaseUrl(
  request: Pick<Request, 'get' | 'protocol'>,
  override?: string,
): string {
  if (override) return override.replace(/\/+$/, '');
  const proto =
    request.get('x-forwarded-proto')?.split(',')[0] ?? request.protocol;
  return `${proto}://${request.get('host')}`;
}
