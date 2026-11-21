import { MpOrderInfo, MpPaymentInfo } from './mercadopago.types';

/** Token de inyección: el cliente real habla con la API; los tests usan un fake. */
export const MERCADO_PAGO_CLIENT = Symbol('MERCADO_PAGO_CLIENT');

export interface MpPreferenceRequest {
  /** Id del PaymentLink: va como `external_reference` y como clave de idempotencia. */
  linkId: string;
  title: string;
  amount: number;
  expiresAt: Date;
  notificationUrl: string;
}

export interface MpQrOrderRequest {
  linkId: string;
  amount: number;
  description: string;
  externalPosId: string;
}

export interface MpQrSetupResult {
  storeId: string;
  posExternalId: string;
}

export interface MercadoPagoClient {
  createPreference(
    request: MpPreferenceRequest,
  ): Promise<{ preferenceId: string; url: string }>;
  createQrOrder(
    request: MpQrOrderRequest,
  ): Promise<{ orderId: string; qrData: string }>;
  getPayment(paymentId: string): Promise<MpPaymentInfo>;
  getOrder(orderId: string): Promise<MpOrderInfo>;
  /** Solo sirve con la orden en estado `created`. */
  cancelOrder(orderId: string): Promise<void>;
  /** Crea (o encuentra) la sucursal y la caja para cobrar con QR. */
  setupQr(): Promise<MpQrSetupResult>;
}
