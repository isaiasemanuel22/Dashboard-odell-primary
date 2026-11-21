/** Cobro con Mercado Pago (§29.6). */
export type PaymentLinkKind = 'order' | 'quote' | 'fair_sale';
export type PaymentLinkStatus = 'pending' | 'paid' | 'expired' | 'cancelled';

export interface PaymentLink {
  id: string;
  kind: PaymentLinkKind;
  refId: string;
  amount: number;
  deposit: boolean;
  status: PaymentLinkStatus;
  url: string | null;
  qrData: string | null;
  expiresAt: string;
  paidAt: string | null;
  mpPaymentId: string | null;
  /** Comisión real que cobró Mercado Pago. */
  fee: number | null;
  /** Pedido (link de presupuesto) o venta (feria) creados al pagar. */
  resultRefId: string | null;
  error: string | null;
  createdAt: string;
}

export interface MercadoPagoStatus {
  connected: boolean;
  accessTokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  databaseConfigured: boolean;
  qrReady: boolean;
  webhookUrl: string;
}
