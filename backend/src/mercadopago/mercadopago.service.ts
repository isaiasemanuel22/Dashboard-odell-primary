import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PaymentLink as DbPaymentLink, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { CreateFairQrDto, CreatePaymentLinkDto } from '../common/dto';
import {
  FairStatus,
  OrderStatus,
  PaymentMethod,
  QuoteStatus,
  TreasuryAccount,
} from '../common/enums';
import { outstandingCents, toCents } from '../common/utils/money.util';
import { AppConfigService } from '../config/app-config.service';
import { OrdersService } from '../orders/orders.service';
import { toInputJson } from '../prisma/json.util';
import { PrismaService } from '../prisma/prisma.service';
import { resolveOrderResponsible } from '../quotes/quote-responsible.util';
import { isQuoteExpired } from '../quotes/quote-validity.util';
import { QuotesService } from '../quotes/quotes.service';
import { SalesService } from '../sales/sales.service';
import { FairRepository } from '../store/repositories';
import { StoreChangeService } from '../store/store-change.service';
import { StoreService } from '../store/store.service';
import { UserAccessService } from '../users/user-access.service';
import { MERCADO_PAGO_CLIENT } from './mercadopago.client';
import type { MercadoPagoClient } from './mercadopago.client';
import { computeMpFee } from './mercadopago-fee.util';
import {
  MercadoPagoStatusView,
  PaymentLinkKind,
  PaymentLinkStatus,
  PaymentLinkView,
} from './mercadopago.types';

/** Un link de pedido o presupuesto vence a los 7 días; el QR de feria a los 15 minutos. */
export const LINK_VALID_DAYS = 7;
export const QR_VALID_MINUTES = 15;

/** Estados en los que un pago aprobado todavía no se aplicó. */
const CLAIMABLE_STATUSES = ['pending', 'expired', 'cancelled'];

function toView(row: DbPaymentLink): PaymentLinkView {
  return {
    id: row.id,
    kind: row.kind as PaymentLinkKind,
    refId: row.refId,
    amount: row.amount,
    deposit: row.deposit,
    status: row.status as PaymentLinkStatus,
    url: row.url,
    qrData: row.qrData,
    expiresAt: row.expiresAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    mpPaymentId: row.mpPaymentId,
    fee: row.fee,
    resultRefId: row.resultRefId,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Cobro con Mercado Pago (§29.6): links de pago, QR de feria y aviso de pago. */
@Injectable()
export class MercadoPagoService {
  private readonly logger = new Logger(MercadoPagoService.name);

  constructor(
    private readonly prismaService: PrismaService,
    @Inject(MERCADO_PAGO_CLIENT) private readonly client: MercadoPagoClient,
    private readonly config: AppConfigService,
    private readonly orders: OrdersService,
    private readonly quotes: QuotesService,
    private readonly sales: SalesService,
    private readonly fairs: FairRepository,
    private readonly store: StoreService,
    private readonly storeChange: StoreChangeService,
    private readonly userAccess: UserAccessService,
  ) {}

  // ---------------------------------------------------------------- estado

  getStatus(baseUrl: string): MercadoPagoStatusView {
    const accessTokenConfigured = !!this.config.mpAccessToken;
    const webhookSecretConfigured = !!this.config.mpWebhookSecret;
    const databaseConfigured = this.prismaService.isConfigured();
    return {
      // Mercado Pago solo avisa a una URL https pública (en local, un túnel).
      connected:
        accessTokenConfigured &&
        webhookSecretConfigured &&
        databaseConfigured &&
        baseUrl.startsWith('https://'),
      accessTokenConfigured,
      webhookSecretConfigured,
      databaseConfigured,
      qrReady: !!this.qrPosExternalId(),
      webhookUrl: `${baseUrl}/api/mercadopago/webhook`,
    };
  }

  private qrPosExternalId(): string | undefined {
    return this.store.generalSettings?.integrations?.mercadoPago
      ?.qrPosExternalId;
  }

  private assertConnected(baseUrl: string): void {
    if (!this.getStatus(baseUrl).connected) {
      throw new ServiceUnavailableException(
        'Mercado Pago no está conectado: faltan credenciales o una URL pública (https)',
      );
    }
  }

  private db(): PrismaService['prisma'] {
    if (!this.prismaService.isConfigured()) {
      throw new ServiceUnavailableException(
        'Los cobros con Mercado Pago requieren DATABASE_URL configurada',
      );
    }
    return this.prismaService.prisma;
  }

  /** Prepara (una vez) la sucursal y la caja para cobrar con QR. */
  async setupQr(baseUrl: string): Promise<MercadoPagoStatusView> {
    if (!this.config.mpAccessToken) {
      throw new ServiceUnavailableException('Falta MP_ACCESS_TOKEN');
    }
    const result = await this.client.setupQr();
    const integrations = this.store.generalSettings.integrations;
    integrations.mercadoPago = {
      ...integrations.mercadoPago,
      qrPosExternalId: result.posExternalId,
      qrStoreId: result.storeId,
    };
    this.storeChange.recordChange({
      collections: ['settings'],
      realtime: { scopes: ['settings'], action: 'update', entity: 'settings' },
    });
    return this.getStatus(baseUrl);
  }

  // ----------------------------------------------------------------- links

  async list(kind: string, refId: string): Promise<PaymentLinkView[]> {
    if (!['order', 'quote', 'fair_sale'].includes(kind) || !refId) {
      throw new BadRequestException('Indicá kind (order|quote) y refId');
    }
    await this.markExpired({ kind, refId });
    const rows = await this.db().paymentLink.findMany({
      where: { kind, refId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toView);
  }

  async get(id: string): Promise<PaymentLinkView> {
    await this.markExpired({ id });
    return toView(await this.require(id));
  }

  /** El link pendiente y vigente de un pedido o presupuesto (para WhatsApp). */
  async findActiveLink(
    kind: 'order' | 'quote',
    refId: string,
  ): Promise<PaymentLinkView | null> {
    if (!this.prismaService.isConfigured()) return null;
    const row = await this.db().paymentLink.findFirst({
      where: {
        kind,
        refId,
        status: 'pending',
        expiresAt: { gt: new Date() },
        url: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toView(row) : null;
  }

  async create(
    data: CreatePaymentLinkDto,
    baseUrl: string,
    userId?: string,
  ): Promise<PaymentLinkView> {
    this.assertConnected(baseUrl);
    const amountCents = toCents(data.amount);
    if (amountCents < 100) {
      throw new BadRequestException('El monto debe ser de al menos $1');
    }
    let title: string;
    if (data.kind === 'order') {
      const order = this.orders.findOne(data.refId);
      if (order.status === OrderStatus.CANCELADO) {
        throw new BadRequestException('No se puede cobrar un pedido cancelado');
      }
      if (amountCents > outstandingCents(order)) {
        throw new BadRequestException('El monto supera el saldo pendiente');
      }
      title = `Pedido ${order.id} - Odell`;
    } else {
      const quote = this.quotes.findOne(data.refId);
      if (
        quote.status !== QuoteStatus.BORRADOR &&
        quote.status !== QuoteStatus.ENVIADO
      ) {
        throw new BadRequestException(
          'Solo se puede cobrar un presupuesto borrador o enviado',
        );
      }
      if (!quote.customerId) {
        throw new BadRequestException(
          'El presupuesto necesita un cliente para cobrar la seña',
        );
      }
      if (!quote.items?.length) {
        throw new BadRequestException('El presupuesto no tiene líneas');
      }
      if (isQuoteExpired(quote)) {
        throw new BadRequestException(
          'El presupuesto está vencido: renovalo antes de generar el link',
        );
      }
      if (amountCents > toCents(quote.total)) {
        throw new BadRequestException(
          'El monto supera el total del presupuesto',
        );
      }
      title = `Seña presupuesto ${quote.id} - Odell`;
    }

    await this.cancelPending({ kind: data.kind, refId: data.refId });

    const now = new Date();
    const id = `pl-${randomUUID()}`;
    const expiresAt = new Date(
      now.getTime() + LINK_VALID_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.db().paymentLink.create({
      data: {
        id,
        kind: data.kind,
        refId: data.refId,
        amount: amountCents / 100,
        deposit: data.deposit ?? data.kind === 'quote',
        status: 'pending',
        expiresAt,
        createdByUserId: userId ?? null,
        createdAt: now,
      },
    });
    try {
      const preference = await this.client.createPreference({
        linkId: id,
        title,
        amount: amountCents / 100,
        expiresAt,
        notificationUrl: `${baseUrl}/api/mercadopago/webhook`,
      });
      const row = await this.db().paymentLink.update({
        where: { id },
        data: { mpPreferenceId: preference.preferenceId, url: preference.url },
      });
      return toView(row);
    } catch (error) {
      await this.db().paymentLink.update({
        where: { id },
        data: { status: 'cancelled', error: errorMessage(error).slice(0, 500) },
      });
      throw new BadGatewayException(
        `No se pudo generar el link en Mercado Pago: ${errorMessage(error)}`,
      );
    }
  }

  async createFairQr(
    data: CreateFairQrDto,
    baseUrl: string,
    userId?: string,
  ): Promise<PaymentLinkView> {
    this.assertConnected(baseUrl);
    const posExternalId = this.qrPosExternalId();
    if (!posExternalId) {
      throw new BadRequestException(
        'Falta preparar el cobro con QR: hacelo en Integraciones',
      );
    }
    const fair = this.fairs.findById(data.fairId);
    if (!fair) {
      throw new NotFoundException(`Feria ${data.fairId} no encontrada`);
    }
    if (fair.status !== FairStatus.OPEN) {
      throw new BadRequestException('La feria no está abierta');
    }
    const { total } = this.sales.previewRetail({
      ...data,
      method: PaymentMethod.MERCADO_PAGO,
    });
    if (toCents(total) < 100) {
      throw new BadRequestException('El total debe ser de al menos $1');
    }

    // Una caja cobra una orden a la vez: la anterior se anula.
    const previous = await this.db().paymentLink.findMany({
      where: { kind: 'fair_sale', status: 'pending' },
    });
    for (const row of previous) {
      if ((row.payload as { fairId?: string } | null)?.fairId === data.fairId) {
        await this.cancelRow(row);
      }
    }

    const now = new Date();
    const id = `pl-${randomUUID()}`;
    const expiresAt = new Date(now.getTime() + QR_VALID_MINUTES * 60 * 1000);
    const { fairId, ...rest } = data;
    await this.db().paymentLink.create({
      data: {
        id,
        kind: 'fair_sale',
        refId: fairId,
        amount: toCents(total) / 100,
        deposit: false,
        status: 'pending',
        payload: toInputJson({ ...rest, fairId }),
        expiresAt,
        createdByUserId: userId ?? null,
        createdAt: now,
      },
    });
    try {
      const qr = await this.client.createQrOrder({
        linkId: id,
        amount: toCents(total) / 100,
        description: `Venta en ${fair.name}`,
        externalPosId: posExternalId,
      });
      const row = await this.db().paymentLink.update({
        where: { id },
        data: { mpOrderId: qr.orderId, qrData: qr.qrData },
      });
      return toView(row);
    } catch (error) {
      await this.db().paymentLink.update({
        where: { id },
        data: { status: 'cancelled', error: errorMessage(error).slice(0, 500) },
      });
      throw new BadGatewayException(
        `No se pudo generar el QR en Mercado Pago: ${errorMessage(error)}`,
      );
    }
  }

  async cancel(id: string): Promise<PaymentLinkView> {
    const row = await this.require(id);
    if (row.status === 'cancelled') return toView(row);
    if (row.status === 'paid') {
      throw new BadRequestException('El link ya se pagó: no se puede anular');
    }
    await this.cancelRow(row);
    return toView(await this.require(id));
  }

  private async require(id: string): Promise<DbPaymentLink> {
    const row = await this.db().paymentLink.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Link de pago ${id} no encontrado`);
    return row;
  }

  /** Marca vencidos los pendientes con `expiresAt` pasado. */
  private async markExpired(
    where: Prisma.PaymentLinkWhereInput,
  ): Promise<void> {
    await this.db().paymentLink.updateMany({
      where: { ...where, status: 'pending', expiresAt: { lt: new Date() } },
      data: { status: 'expired' },
    });
  }

  /** Anula los pendientes de un pedido o presupuesto (queda uno solo vigente). */
  private async cancelPending(where: {
    kind: string;
    refId: string;
  }): Promise<void> {
    const rows = await this.db().paymentLink.findMany({
      where: { ...where, status: 'pending' },
    });
    for (const row of rows) await this.cancelRow(row);
  }

  private async cancelRow(row: DbPaymentLink): Promise<void> {
    // Si el cobro ya se acreditó mientras tanto, no se pisa.
    const result = await this.db().paymentLink.updateMany({
      where: { id: row.id, status: { in: ['pending', 'expired'] } },
      data: { status: 'cancelled' },
    });
    if (result.count > 0 && row.mpOrderId) {
      try {
        await this.client.cancelOrder(row.mpOrderId);
      } catch (error) {
        this.logger.warn(
          `No se pudo cancelar la orden ${row.mpOrderId} en Mercado Pago: ${errorMessage(error)}`,
        );
      }
    }
  }

  // --------------------------------------------------------------- webhook

  /**
   * Aviso de Mercado Pago. La verdad sale siempre del GET con el token, nunca
   * del cuerpo del aviso. Lanza si la consulta falla (así Mercado Pago reintenta).
   */
  async handleNotification(type: string, dataId: string): Promise<void> {
    if (!dataId) return;
    if (type === 'payment') {
      const payment = await this.client.getPayment(dataId);
      if (payment.status !== 'approved' || !payment.externalReference) return;
      const { fee, warning } = computeMpFee(payment);
      await this.settle({
        linkId: payment.externalReference,
        mpPaymentId: payment.id,
        amount: payment.transactionAmount,
        fee,
        warning,
        paidAt: payment.approvedAt ? new Date(payment.approvedAt) : new Date(),
      });
      return;
    }
    if (type === 'order') {
      const order = await this.client.getOrder(dataId);
      if (order.status !== 'processed' || !order.externalReference) return;
      let fee = 0;
      let warning: string | null =
        'Mercado Pago no informó la comisión: se cargó $0, corregila a mano';
      let paidAt = new Date();
      const paymentRef = order.paymentIds[0];
      if (paymentRef) {
        try {
          const payment = await this.client.getPayment(paymentRef);
          ({ fee, warning } = computeMpFee(payment));
          if (payment.approvedAt) paidAt = new Date(payment.approvedAt);
        } catch (error) {
          this.logger.warn(
            `No se pudo leer el pago ${paymentRef}: ${errorMessage(error)}`,
          );
        }
      }
      await this.settle({
        linkId: order.externalReference,
        mpPaymentId: paymentRef ?? `order-${order.id}`,
        amount: order.totalAmount,
        fee,
        warning,
        paidAt,
      });
    }
  }

  private async settle(input: {
    linkId: string;
    mpPaymentId: string;
    amount: number;
    fee: number;
    warning: string | null;
    paidAt: Date;
  }): Promise<void> {
    const link = await this.db().paymentLink.findUnique({
      where: { id: input.linkId },
    });
    if (!link) {
      this.logger.warn(`Pago de Mercado Pago sin link: ${input.linkId}`);
      return;
    }
    // Reclamo atómico: dos avisos del mismo pago no lo aplican dos veces.
    let claimed: number;
    try {
      const result = await this.db().paymentLink.updateMany({
        where: {
          id: link.id,
          status: { in: CLAIMABLE_STATUSES },
          mpPaymentId: null,
        },
        data: {
          status: 'paid',
          paidAt: input.paidAt,
          mpPaymentId: input.mpPaymentId,
          fee: input.fee,
          error: input.warning,
        },
      });
      claimed = result.count;
    } catch (error) {
      if (isUniqueViolation(error)) return;
      throw error;
    }
    if (claimed === 0) return;

    try {
      const resultRefId = await this.apply(link, input);
      await this.db().paymentLink.update({
        where: { id: link.id },
        data: { resultRefId: resultRefId ?? null },
      });
    } catch (error) {
      // El pago sigue como cobrado; el aviso queda en el link para resolverlo a mano.
      this.logger.error(
        `No se pudo aplicar el cobro ${input.mpPaymentId} del link ${link.id}: ${errorMessage(error)}`,
      );
      const message = `No se pudo registrar el cobro: ${errorMessage(error)}`;
      await this.db().paymentLink.update({
        where: { id: link.id },
        data: {
          error: [input.warning, message]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 500),
        },
      });
    }
  }

  private async apply(
    link: DbPaymentLink,
    input: { mpPaymentId: string; amount: number; fee: number },
  ): Promise<string | undefined> {
    const payment = {
      amount: input.amount,
      method: PaymentMethod.MERCADO_PAGO,
      account: TreasuryAccount.MERCADO_PAGO,
      fee: Math.min(input.fee, Math.max(0, input.amount - 0.01)),
      mpPaymentId: input.mpPaymentId,
      paymentLinkId: link.id,
      allowOverpayment: true,
    };

    if (link.kind === 'order') {
      this.orders.addPayment(link.refId, { ...payment, deposit: link.deposit });
      this.recordOrderChange(link.refId);
      return link.refId;
    }

    if (link.kind === 'quote') {
      const quote = this.quotes.findOne(link.refId);
      let orderId = quote.orderId;
      if (
        quote.status === QuoteStatus.BORRADOR ||
        quote.status === QuoteStatus.ENVIADO
      ) {
        const responsible = await resolveOrderResponsible(
          link.createdByUserId ?? undefined,
          () => this.userAccess.listOrderResponsibles(),
        );
        const accepted = this.quotes.updateStatus(
          quote.id,
          QuoteStatus.ACEPTADO,
          responsible,
          undefined,
          { allowExpired: true },
        );
        orderId = accepted.orderId;
        this.storeChange.recordHttpMutation(
          `/api/quotes/${quote.id}/order`,
          'POST',
          {},
        );
      } else if (quote.status !== QuoteStatus.ACEPTADO) {
        throw new BadRequestException(
          `El presupuesto está ${quote.status}: no se pudo crear el pedido`,
        );
      }
      if (!orderId) {
        throw new BadRequestException('El presupuesto no tiene pedido');
      }
      this.orders.addPayment(orderId, { ...payment, deposit: true });
      this.recordOrderChange(orderId);
      return orderId;
    }

    if (link.kind === 'fair_sale') {
      const saleData = link.payload as unknown as CreateFairQrDto;
      const sale = this.sales.createRetail({
        ...saleData,
        method: PaymentMethod.MERCADO_PAGO,
        account: TreasuryAccount.MERCADO_PAGO,
        fee: payment.fee,
      });
      this.storeChange.recordHttpMutation('/api/sales/retail', 'POST', sale);
      return sale.id;
    }
    return undefined;
  }

  private recordOrderChange(orderId: string): void {
    this.storeChange.recordHttpMutation(
      `/api/orders/${orderId}/payments`,
      'POST',
      {},
    );
  }
}
