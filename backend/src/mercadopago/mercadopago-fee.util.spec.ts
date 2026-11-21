import { computeMpFee } from './mercadopago-fee.util';

describe('computeMpFee', () => {
  it('comisión = monto − neto recibido, a centavos', () => {
    expect(
      computeMpFee({
        transactionAmount: 1000,
        netReceivedAmount: 934.1,
        collectorFees: null,
      }),
    ).toEqual({ fee: 65.9, warning: null });
  });

  it('sin neto, suma las comisiones del vendedor', () => {
    expect(
      computeMpFee({
        transactionAmount: 1000,
        netReceivedAmount: null,
        collectorFees: 70.25,
      }),
    ).toEqual({ fee: 70.25, warning: null });
  });

  it('sin datos: 0 con aviso', () => {
    const result = computeMpFee({
      transactionAmount: 1000,
      netReceivedAmount: null,
      collectorFees: null,
    });
    expect(result.fee).toBe(0);
    expect(result.warning).toContain('no informó la comisión');
  });
});
