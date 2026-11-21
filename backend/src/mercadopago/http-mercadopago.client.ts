import { BadGatewayException, Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import {
  MercadoPagoClient,
  MpPreferenceRequest,
  MpQrOrderRequest,
  MpQrSetupResult,
} from './mercadopago.client';
import { MpOrderInfo, MpPaymentInfo } from './mercadopago.types';

const MP_API_URL = 'https://api.mercadopago.com';
const REQUEST_TIMEOUT_MS = 15_000;

/** Sucursal y caja fijas de Odell para el QR dinámico (§29.6). */
const STORE_EXTERNAL_ID = 'ODELL';
export const QR_POS_EXTERNAL_ID = 'ODELLFERIA1';

type Json = Record<string, unknown>;

function asJson(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : {};
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asString(value: unknown): string | null {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number') return String(value);
  return null;
}

/** Busca `qr_data` en cualquier parte de la respuesta de la orden. */
function findQrData(value: unknown, depth = 0): string | null {
  if (depth > 5 || !value || typeof value !== 'object') return null;
  const record = value as Json;
  if (typeof record.qr_data === 'string' && record.qr_data) {
    return record.qr_data;
  }
  for (const child of Object.values(record)) {
    const found = findQrData(child, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Fecha con offset -03:00 (Argentina), como la pide Checkout Pro. */
export function formatArgentinaIso(date: Date): string {
  const shifted = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}.000-03:00`;
}

function money(amount: number): string {
  return (Math.round(amount * 100) / 100).toFixed(2);
}

/** Cliente de la API de Mercado Pago por `fetch` (sin SDK). */
@Injectable()
export class HttpMercadoPagoClient implements MercadoPagoClient {
  constructor(private readonly config: AppConfigService) {}

  async createPreference(
    request: MpPreferenceRequest,
  ): Promise<{ preferenceId: string; url: string }> {
    const data = await this.call('POST', '/checkout/preferences', {
      idempotencyKey: request.linkId,
      body: {
        items: [
          {
            id: request.linkId,
            title: request.title.slice(0, 250),
            quantity: 1,
            currency_id: 'ARS',
            unit_price: Math.round(request.amount * 100) / 100,
          },
        ],
        external_reference: request.linkId,
        notification_url: request.notificationUrl,
        expires: true,
        expiration_date_to: formatArgentinaIso(request.expiresAt),
      },
    });
    const preferenceId = asString(data.id);
    const url = asString(data.init_point);
    if (!preferenceId || !url) {
      throw new BadGatewayException('Mercado Pago no devolvió el link de pago');
    }
    return { preferenceId, url };
  }

  async createQrOrder(
    request: MpQrOrderRequest,
  ): Promise<{ orderId: string; qrData: string }> {
    const total = money(request.amount);
    const data = await this.call('POST', '/v1/orders', {
      idempotencyKey: request.linkId,
      body: {
        type: 'qr',
        total_amount: total,
        description: request.description.slice(0, 150),
        external_reference: request.linkId,
        expiration_time: 'PT15M',
        config: {
          qr: { external_pos_id: request.externalPosId, mode: 'dynamic' },
        },
        transactions: { payments: [{ amount: total }] },
        items: [
          {
            title: request.description.slice(0, 150),
            unit_price: total,
            quantity: 1,
            unit_measure: 'unit',
          },
        ],
      },
    });
    const orderId = asString(data.id);
    const qrData = findQrData(data.type_response) ?? findQrData(data);
    if (!orderId || !qrData) {
      throw new BadGatewayException('Mercado Pago no devolvió el código QR');
    }
    return { orderId, qrData };
  }

  async getPayment(paymentId: string): Promise<MpPaymentInfo> {
    const data = await this.call(
      'GET',
      `/v1/payments/${encodeURIComponent(paymentId)}`,
    );
    const details = asJson(data.transaction_details);
    const feeDetails = Array.isArray(data.fee_details) ? data.fee_details : [];
    const collectorFees = feeDetails
      .map(asJson)
      .filter((fee) => fee.fee_payer === 'collector')
      .map((fee) => asNumber(fee.amount) ?? 0);
    return {
      id: asString(data.id) ?? paymentId,
      status: asString(data.status) ?? '',
      externalReference: asString(data.external_reference),
      transactionAmount: asNumber(data.transaction_amount) ?? 0,
      netReceivedAmount: asNumber(details.net_received_amount),
      collectorFees: collectorFees.length
        ? collectorFees.reduce((sum, amount) => sum + amount, 0)
        : null,
      approvedAt: asString(data.date_approved),
    };
  }

  async getOrder(orderId: string): Promise<MpOrderInfo> {
    const data = await this.call(
      'GET',
      `/v1/orders/${encodeURIComponent(orderId)}`,
    );
    const transactions = asJson(data.transactions);
    const payments = Array.isArray(transactions.payments)
      ? transactions.payments.map(asJson)
      : [];
    return {
      id: asString(data.id) ?? orderId,
      status: asString(data.status) ?? '',
      statusDetail: asString(data.status_detail),
      externalReference: asString(data.external_reference),
      totalAmount: asNumber(data.total_amount) ?? 0,
      paymentIds: payments
        .map((payment) => asString(asJson(payment.reference).id))
        .filter((id): id is string => !!id),
    };
  }

  async cancelOrder(orderId: string): Promise<void> {
    await this.call(
      'POST',
      `/v1/orders/${encodeURIComponent(orderId)}/cancel`,
      {
        idempotencyKey: `cancel-${orderId}`,
        body: {},
      },
    );
  }

  async setupQr(): Promise<MpQrSetupResult> {
    const me = await this.call('GET', '/users/me');
    const userId = asString(me.id);
    if (!userId) {
      throw new BadGatewayException('Mercado Pago no devolvió la cuenta');
    }
    const storeId = await this.ensureStore(userId);
    await this.ensurePos(storeId);
    return { storeId, posExternalId: QR_POS_EXTERNAL_ID };
  }

  private async ensureStore(userId: string): Promise<string> {
    try {
      const created = await this.call('POST', `/users/${userId}/stores`, {
        body: {
          name: 'Odell',
          external_id: STORE_EXTERNAL_ID,
          location: {
            street_number: '1000',
            street_name: 'Avenida Independencia',
            city_name: 'Mar del Plata',
            state_name: 'Buenos Aires',
            latitude: -38.0055,
            longitude: -57.5426,
            reference: 'Odell',
          },
        },
      });
      const id = asString(created.id);
      if (id) return id;
    } catch {
      // Ya existe: se busca abajo.
    }
    const found = await this.call(
      'GET',
      `/users/${userId}/stores/search?external_id=${STORE_EXTERNAL_ID}`,
    );
    const first = Array.isArray(found.results) ? asJson(found.results[0]) : {};
    const id = asString(first.id);
    if (!id) {
      throw new BadGatewayException(
        'No se pudo crear ni encontrar la sucursal en Mercado Pago',
      );
    }
    return id;
  }

  private async ensurePos(storeId: string): Promise<void> {
    try {
      await this.call('POST', '/v2/pos', {
        body: {
          name: 'Odell feria',
          external_id: QR_POS_EXTERNAL_ID,
          store_id: Number.isNaN(Number(storeId)) ? storeId : Number(storeId),
          config: { qr: { operating_mode: 'pdv' } },
        },
      });
      return;
    } catch {
      // Ya existe: se confirma abajo.
    }
    const found = await this.call(
      'GET',
      `/pos?external_id=${QR_POS_EXTERNAL_ID}`,
    );
    if (!Array.isArray(found.results) || found.results.length === 0) {
      throw new BadGatewayException(
        'No se pudo crear ni encontrar la caja en Mercado Pago',
      );
    }
  }

  private async call(
    method: 'GET' | 'POST',
    path: string,
    options: { body?: unknown; idempotencyKey?: string } = {},
  ): Promise<Json> {
    const token = this.config.mpAccessToken;
    if (!token) {
      throw new BadGatewayException('Falta MP_ACCESS_TOKEN');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    if (options.idempotencyKey) {
      headers['X-Idempotency-Key'] = options.idempotencyKey;
    }
    let response: Response;
    try {
      response = await fetch(`${MP_API_URL}${path}`, {
        method,
        headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new BadGatewayException(
        `Mercado Pago no respondió: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const text = await response.text();
    let data: Json = {};
    try {
      data = text ? asJson(JSON.parse(text)) : {};
    } catch {
      data = {};
    }
    if (!response.ok) {
      const detail = asString(data.message) ?? asString(data.error) ?? text;
      throw new BadGatewayException(
        `Mercado Pago respondió ${response.status}: ${detail.slice(0, 300)}`,
      );
    }
    return data;
  }
}
