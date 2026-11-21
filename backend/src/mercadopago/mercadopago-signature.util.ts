import { createHmac, timingSafeEqual } from 'node:crypto';

/** Parte `x-signature: ts=…,v1=…`. */
export function parseMpSignature(
  header: string | undefined,
): { ts: string; v1: string } | null {
  if (!header) return null;
  let ts = '';
  let v1 = '';
  for (const part of header.split(',')) {
    const [key, ...rest] = part.split('=');
    const value = rest.join('=').trim();
    if (key.trim() === 'ts') ts = value;
    if (key.trim() === 'v1') v1 = value;
  }
  return ts && v1 ? { ts, v1 } : null;
}

/**
 * Valida la firma del webhook de Mercado Pago: HMAC-SHA256 (hex) del manifest
 * `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` con el secreto del webhook.
 * Los pares sin valor se omiten; `data.id` alfanumérico va en minúsculas.
 */
export function verifyMercadoPagoSignature(params: {
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string | undefined;
  secret: string;
}): boolean {
  const parsed = parseMpSignature(params.signature);
  if (!parsed) return false;
  let manifest = '';
  if (params.dataId) {
    const id = /^[a-z0-9]+$/i.test(params.dataId)
      ? params.dataId.toLowerCase()
      : params.dataId;
    manifest += `id:${id};`;
  }
  if (params.requestId) manifest += `request-id:${params.requestId};`;
  manifest += `ts:${parsed.ts};`;
  const expected = Buffer.from(
    createHmac('sha256', params.secret).update(manifest).digest('hex'),
  );
  const received = Buffer.from(parsed.v1);
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  );
}
