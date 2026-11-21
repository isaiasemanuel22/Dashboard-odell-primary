import {
  MercadoPagoClient,
  MpPreferenceRequest,
  MpQrOrderRequest,
  MpQrSetupResult,
} from './mercadopago.client';
import { MpOrderInfo, MpPaymentInfo } from './mercadopago.types';

/** Cliente falso para tests: no llama a la red. */
export class FakeMercadoPagoClient implements MercadoPagoClient {
  readonly preferences: MpPreferenceRequest[] = [];
  readonly qrOrders: MpQrOrderRequest[] = [];
  readonly cancelledOrders: string[] = [];
  payments = new Map<string, MpPaymentInfo>();
  orders = new Map<string, MpOrderInfo>();
  failCreate = false;

  createPreference(
    request: MpPreferenceRequest,
  ): Promise<{ preferenceId: string; url: string }> {
    if (this.failCreate) return Promise.reject(new Error('MP caído'));
    this.preferences.push(request);
    return Promise.resolve({
      preferenceId: `pref-${request.linkId}`,
      url: `https://mp.test/pay/${request.linkId}`,
    });
  }

  createQrOrder(
    request: MpQrOrderRequest,
  ): Promise<{ orderId: string; qrData: string }> {
    if (this.failCreate) return Promise.reject(new Error('MP caído'));
    this.qrOrders.push(request);
    return Promise.resolve({
      orderId: `mporder-${request.linkId}`,
      qrData: `000201-${request.linkId}`,
    });
  }

  getPayment(paymentId: string): Promise<MpPaymentInfo> {
    const payment = this.payments.get(paymentId);
    return payment
      ? Promise.resolve(payment)
      : Promise.reject(new Error(`Pago ${paymentId} no existe`));
  }

  getOrder(orderId: string): Promise<MpOrderInfo> {
    const order = this.orders.get(orderId);
    return order
      ? Promise.resolve(order)
      : Promise.reject(new Error(`Orden ${orderId} no existe`));
  }

  cancelOrder(orderId: string): Promise<void> {
    this.cancelledOrders.push(orderId);
    return Promise.resolve();
  }

  setupQr(): Promise<MpQrSetupResult> {
    return Promise.resolve({ storeId: '123', posExternalId: 'ODELLFERIA1' });
  }
}
