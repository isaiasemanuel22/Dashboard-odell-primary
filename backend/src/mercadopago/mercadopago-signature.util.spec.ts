import { createHmac } from 'node:crypto';
import {
  parseMpSignature,
  verifyMercadoPagoSignature,
} from './mercadopago-signature.util';

function sign(manifest: string, secret: string): string {
  return createHmac('sha256', secret).update(manifest).digest('hex');
}

describe('verifyMercadoPagoSignature', () => {
  const secret = 'whsec';

  it('acepta la firma válida (id en minúsculas, request-id y ts)', () => {
    const v1 = sign('id:abc123;request-id:req-1;ts:1700000000;', secret);
    expect(
      verifyMercadoPagoSignature({
        signature: `ts=1700000000,v1=${v1}`,
        requestId: 'req-1',
        dataId: 'ABC123',
        secret,
      }),
    ).toBe(true);
  });

  it('omite los pares sin valor', () => {
    const v1 = sign('ts:1700000000;', secret);
    expect(
      verifyMercadoPagoSignature({
        signature: `ts=1700000000,v1=${v1}`,
        requestId: undefined,
        dataId: undefined,
        secret,
      }),
    ).toBe(true);
  });

  it('rechaza una firma inválida, otro secreto o sin cabecera', () => {
    const v1 = sign('id:1;request-id:r;ts:5;', secret);
    const base = { requestId: 'r', dataId: '1' };
    expect(
      verifyMercadoPagoSignature({
        ...base,
        signature: `ts=5,v1=${v1}`,
        secret: 'otro',
      }),
    ).toBe(false);
    expect(
      verifyMercadoPagoSignature({
        ...base,
        signature: `ts=5,v1=${'0'.repeat(64)}`,
        secret,
      }),
    ).toBe(false);
    expect(
      verifyMercadoPagoSignature({ ...base, signature: undefined, secret }),
    ).toBe(false);
    expect(parseMpSignature('basura')).toBeNull();
  });
});
