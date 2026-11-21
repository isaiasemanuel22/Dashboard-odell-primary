/** Cobro con Mercado Pago (§29.6). */
export type PaymentLinkKind = 'order' | 'quote' | 'fair_sale';
export type PaymentLinkStatus = 'pending' | 'paid' | 'expired' | 'cancelled';

export interface PaymentLinkView {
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
  fee: number | null;
  resultRefId: string | null;
  error: string | null;
  createdAt: string;
}

export interface MercadoPagoStatusView {
  connected: boolean;
  accessTokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  databaseConfigured: boolean;
  qrReady: boolean;
  webhookUrl: string;
}

/** Pago de Mercado Pago ya normalizado (`GET /v1/payments/{id}`). */
export interface MpPaymentInfo {
  id: string;
  status: string;
  externalReference: string | null;
  transactionAmount: number;
  /** `transaction_details.net_received_amount`; null si no vino. */
  netReceivedAmount: number | null;
  /** Comisiones a cargo del vendedor (`fee_details` con `fee_payer` collector). */
  collectorFees: number | null;
  approvedAt: string | null;
}

/** Orden de la Orders API (QR) ya normalizada (`GET /v1/orders/{id}`). */
export interface MpOrderInfo {
  id: string;
  status: string;
  statusDetail: string | null;
  externalReference: string | null;
  totalAmount: number;
  /** Ids de pago (`transactions.payments[].reference.id`). */
  paymentIds: string[];
}
