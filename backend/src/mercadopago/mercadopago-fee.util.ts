import { toCents } from '../common/utils/money.util';
import { MpPaymentInfo } from './mercadopago.types';

export interface MpFeeResult {
  /** Comisión en pesos (centavos redondeados). */
  fee: number;
  /** Por qué no se pudo saber la comisión real (se carga 0). */
  warning: string | null;
}

/**
 * Comisión real de Mercado Pago: `transaction_amount − net_received_amount`.
 * Si falta el neto, suma las comisiones a cargo del vendedor; si tampoco hay, 0.
 */
export function computeMpFee(
  payment: Pick<
    MpPaymentInfo,
    'transactionAmount' | 'netReceivedAmount' | 'collectorFees'
  >,
): MpFeeResult {
  if (payment.netReceivedAmount !== null) {
    const cents = Math.max(
      0,
      toCents(payment.transactionAmount) - toCents(payment.netReceivedAmount),
    );
    return { fee: cents / 100, warning: null };
  }
  if (payment.collectorFees !== null) {
    return {
      fee: Math.max(0, toCents(payment.collectorFees)) / 100,
      warning: null,
    };
  }
  return {
    fee: 0,
    warning:
      'Mercado Pago no informó la comisión: se cargó $0, corregila a mano en el pago',
  };
}
