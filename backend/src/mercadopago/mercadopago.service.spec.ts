import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CustomerType,
  FairStatus,
  FilamentType,
  OrderStatus,
  PaymentMethod,
  QuoteStatus,
  ServiceType,
  TreasuryAccount,
} from '../common/enums';
import { AppConfigService } from '../config/app-config.service';
import { OrdersService } from '../orders/orders.service';
import { OrderTasksService } from '../print-jobs/order-tasks.service';
import { PrintJobsService } from '../print-jobs/print-jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuotesService } from '../quotes/quotes.service';
import { SalesService } from '../sales/sales.service';
import { CostCalculatorService } from '../settings/cost-calculator.service';
import {
  CustomerRepository,
  FairRepository,
  OrderRepository,
  ProductRepository,
  QuoteRepository,
  RetailSaleRepository,
} from '../store/repositories';
import { StoreChangeService } from '../store/store-change.service';
import { createEmptyState } from '../store/store.seed';
import { StoreService } from '../store/store.service';
import { UserAccessService } from '../users/user-access.service';
import { FakeMercadoPagoClient } from './fake-mercadopago.client';
import { MercadoPagoService } from './mercadopago.service';
import { MpPaymentInfo } from './mercadopago.types';

type Row = Record<string, unknown> & { id: string };

/** `paymentLink` de Prisma en memoria: solo lo que usa el servicio. */
class FakePaymentLinkTable {
  rows: Row[] = [];

  private matches(row: Row, where: Record<string, unknown> = {}): boolean {
    return Object.entries(where).every(([key, cond]) => {
      const value = row[key];
      if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
        const c = cond as Record<string, unknown>;
        if ('in' in c) return (c.in as unknown[]).includes(value);
        if ('not' in c) return value !== c.not;
        if ('gt' in c) return (value as Date) > (c.gt as Date);
        if ('lt' in c) return (value as Date) < (c.lt as Date);
      }
      return value === cond;
    });
  }

  create({ data }: { data: Row }): Promise<Row> {
    const row: Row = {
      status: 'pending',
      deposit: false,
      mpPreferenceId: null,
      mpOrderId: null,
      url: null,
      qrData: null,
      payload: null,
      paidAt: null,
      mpPaymentId: null,
      fee: null,
      resultRefId: null,
      error: null,
      createdByUserId: null,
      updatedAt: new Date(),
      ...data,
    };
    this.rows.push(row);
    return Promise.resolve(row);
  }

  findUnique({ where }: { where: { id: string } }): Promise<Row | null> {
    return Promise.resolve(this.rows.find((r) => r.id === where.id) ?? null);
  }

  findFirst({
    where,
  }: {
    where: Record<string, unknown>;
  }): Promise<Row | null> {
    return Promise.resolve(
      this.rows.find((r) => this.matches(r, where)) ?? null,
    );
  }

  findMany({ where }: { where?: Record<string, unknown> } = {}): Promise<
    Row[]
  > {
    return Promise.resolve(this.rows.filter((r) => this.matches(r, where)));
  }

  update({
    where,
    data,
  }: {
    where: { id: string };
    data: Record<string, unknown>;
  }): Promise<Row> {
    const row = this.rows.find((r) => r.id === where.id)!;
    Object.assign(row, data);
    return Promise.resolve(row);
  }

  updateMany({
    where,
    data,
  }: {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  }): Promise<{ count: number }> {
    const hits = this.rows.filter((r) => this.matches(r, where));
    if (
      typeof data.mpPaymentId === 'string' &&
      this.rows.some((r) => r.mpPaymentId === data.mpPaymentId)
    ) {
      return Promise.reject(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
    }
    hits.forEach((r) => Object.assign(r, data));
    return Promise.resolve({ count: hits.length });
  }
}

const BASE = 'https://odell.test';
const PAST = '2026-01-01T12:00:00.000Z';

function approved(
  id: string,
  externalReference: string,
  amount: number,
  net: number,
): MpPaymentInfo {
  return {
    id,
    status: 'approved',
    externalReference,
    transactionAmount: amount,
    netReceivedAmount: net,
    collectorFees: null,
    approvedAt: '2026-11-21T15:00:00.000Z',
  };
}

describe('MercadoPagoService', () => {
  let store: StoreService;
  let table: FakePaymentLinkTable;
  let client: FakeMercadoPagoClient;
  let orders: OrdersService;
  let sales: SalesService;
  let service: MercadoPagoService;

  beforeEach(() => {
    store = new StoreService();
    const state = createEmptyState();
    state.customers.push({
      id: 'cust-1',
      name: 'Cliente',
      email: 'a@test.com',
      phone: '123',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-10-21T12:00:00.000Z',
    });
    state.orders.push({
      id: 'ord-1',
      customerId: 'cust-1',
      customerName: 'Cliente',
      services: [ServiceType.IMPRESION_3D],
      items: [],
      status: OrderStatus.PENDIENTE,
      total: 1000,
      createdAt: '2026-11-01T10:00:00.000Z',
      dueDate: '2026-12-10T18:00:00.000Z',
    });
    state.quotes.push({
      id: 'quo-1',
      customerId: 'cust-1',
      customerName: 'Cliente',
      services: [ServiceType.IMPRESION_3D],
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productName: 'Mate nuevo',
          quantity: 1,
          unitPrice: 2000,
          grams: 40,
          printTimeHours: 2,
          filamentType: FilamentType.PLA,
        },
      ],
      status: QuoteStatus.ENVIADO,
      total: 2000,
      quotedAt: PAST,
      createdAt: PAST,
    });
    state.fairs.push({
      id: 'fair-1',
      name: 'Feria Plaza',
      date: '2026-11-21',
      recurring: false,
      calendarEntryId: null,
      status: FairStatus.OPEN,
      openedAt: '2026-11-21T12:00:00.000Z',
      openingFloat: 0,
      closedAt: null,
      countedCash: null,
      cashDifference: null,
      differenceReason: null,
      createdAt: '2026-11-20T12:00:00.000Z',
      updatedAt: '2026-11-20T12:00:00.000Z',
    });
    store.applyState(state);
    for (const order of state.orders) store.indexOrder(order);

    const orderTasks = new OrderTasksService(store);
    const printJobs = new PrintJobsService(store, orderTasks);
    const calculator = new CostCalculatorService(store);
    orders = new OrdersService(
      new OrderRepository(store),
      new CustomerRepository(store),
      new ProductRepository(store),
      orderTasks,
      printJobs,
      calculator,
      store,
    );
    const storeChange = {
      recordChange: jest.fn(),
      recordHttpMutation: jest.fn(),
    } as unknown as StoreChangeService;
    const quotes = new QuotesService(
      new QuoteRepository(store),
      new CustomerRepository(store),
      orders,
      new ProductRepository(store),
      store,
      storeChange,
    );
    const fairs = new FairRepository(store);
    sales = new SalesService(
      new RetailSaleRepository(store),
      new OrderRepository(store),
      new ProductRepository(store),
      {
        resolveCatalogUnitCost: () => 0,
        resolveCatalogUnitPrice: () => 100,
        resolveDesignUnitCost: () => 0,
        resolveOrderItemUnitCost: () => 40,
      } as unknown as CostCalculatorService,
      fairs,
    );
    table = new FakePaymentLinkTable();
    client = new FakeMercadoPagoClient();
    store.generalSettings.integrations.mercadoPago.qrPosExternalId =
      'ODELLFERIA1';
    service = new MercadoPagoService(
      {
        isConfigured: () => true,
        prisma: { paymentLink: table },
      } as unknown as PrismaService,
      client,
      {
        mpAccessToken: 'TEST-token',
        mpWebhookSecret: 'secret',
      } as unknown as AppConfigService,
      orders,
      quotes,
      sales,
      fairs,
      store,
      storeChange,
      {
        listOrderResponsibles: () =>
          Promise.resolve([{ firebaseUid: 'uid-1' }]),
      } as unknown as UserAccessService,
    );
  });

  async function orderLink(amount = 1000): Promise<string> {
    const link = await service.create(
      { kind: 'order', refId: 'ord-1', amount },
      BASE,
      'uid-1',
    );
    return link.id;
  }

  it('conectado exige token, secreto, base de datos y URL https', () => {
    expect(service.getStatus(BASE)).toMatchObject({
      connected: true,
      qrReady: true,
      webhookUrl: `${BASE}/api/mercadopago/webhook`,
    });
    expect(service.getStatus('http://localhost:3000').connected).toBe(false);
  });

  it('un link nuevo anula el pendiente anterior del mismo pedido', async () => {
    const first = await orderLink(400);
    const second = await orderLink(1000);
    const rows = await service.list('order', 'ord-1');
    expect(rows.find((r) => r.id === first)!.status).toBe('cancelled');
    expect(rows.find((r) => r.id === second)).toMatchObject({
      status: 'pending',
      url: `https://mp.test/pay/${second}`,
    });
    expect(client.preferences[1].notificationUrl).toBe(
      `${BASE}/api/mercadopago/webhook`,
    );
  });

  it('rechaza un monto mayor al saldo y un pedido cancelado', async () => {
    await expect(orderLink(1500)).rejects.toThrow(BadRequestException);
    store.orders[0].status = OrderStatus.CANCELADO;
    await expect(orderLink(500)).rejects.toThrow(/cancelado/);
  });

  it('si Mercado Pago falla, el link queda anulado con el error (502)', async () => {
    client.failCreate = true;
    await expect(orderLink(500)).rejects.toThrow(/MP caído/);
    expect(table.rows[0]).toMatchObject({ status: 'cancelled' });
    expect(String(table.rows[0].error)).toContain('MP caído');
  });

  it('presupuesto vencido: no se genera link', async () => {
    await expect(
      service.create({ kind: 'quote', refId: 'quo-1', amount: 1000 }, BASE),
    ).rejects.toThrow(/vencido/);
  });

  it('pago aprobado registra el cobro con la comisión real; el aviso repetido no duplica', async () => {
    const id = await orderLink(1000);
    client.payments.set('pay-1', approved('pay-1', id, 1000, 934.1));

    await service.handleNotification('payment', 'pay-1');
    await service.handleNotification('payment', 'pay-1');

    const order = orders.findOne('ord-1');
    expect(order.payments).toHaveLength(1);
    expect(order.payments![0]).toMatchObject({
      amount: 1000,
      fee: 65.9,
      method: PaymentMethod.MERCADO_PAGO,
      account: TreasuryAccount.MERCADO_PAGO,
      mpPaymentId: 'pay-1',
      paymentLinkId: id,
    });
    expect(order.activityHistory).toHaveLength(1);
    expect(order.activityHistory![0]).toMatchObject({ kind: 'payment' });
    expect(order.activityHistory![0].detail).toContain('comisión');
    expect(table.rows[0]).toMatchObject({
      status: 'paid',
      fee: 65.9,
      resultRefId: 'ord-1',
    });
  });

  it('dos avisos a la vez aplican el pago una sola vez', async () => {
    const id = await orderLink(1000);
    client.payments.set('pay-1', approved('pay-1', id, 1000, 950));
    await Promise.all([
      service.handleNotification('payment', 'pay-1'),
      service.handleNotification('payment', 'pay-1'),
    ]);
    expect(orders.findOne('ord-1').payments).toHaveLength(1);
  });

  it('un pago no aprobado no registra nada', async () => {
    const id = await orderLink(1000);
    client.payments.set('pay-1', {
      ...approved('pay-1', id, 1000, 950),
      status: 'pending',
    });
    await service.handleNotification('payment', 'pay-1');
    expect(orders.findOne('ord-1').payments ?? []).toHaveLength(0);
    expect(table.rows[0].status).toBe('pending');
  });

  it('si el pago excede el saldo, se registra completo y queda el aviso', async () => {
    const id = await orderLink(1000);
    // Mientras tanto se cobraron $300 por otro lado.
    orders.addPayment('ord-1', { amount: 300 });
    client.payments.set('pay-1', approved('pay-1', id, 1000, 950));

    await service.handleNotification('payment', 'pay-1');

    const order = orders.findOne('ord-1');
    expect(order.payments).toHaveLength(2);
    expect(order.payments![1].amount).toBe(1000);
    const details = (order.activityHistory ?? []).map((a) => a.detail);
    expect(details.some((d) => d.includes('excede el saldo'))).toBe(true);
    expect(table.rows[0].status).toBe('paid');
  });

  it('un pago que llega con el link vencido se registra igual', async () => {
    const id = await orderLink(1000);
    table.rows[0].expiresAt = new Date(Date.now() - 1000);
    expect((await service.get(id)).status).toBe('expired');
    client.payments.set('pay-1', approved('pay-1', id, 1000, 950));
    await service.handleNotification('payment', 'pay-1');
    expect(orders.findOne('ord-1').payments).toHaveLength(1);
  });

  it('presupuesto vencido pagado: queda aceptado, con pedido y la seña cargada', async () => {
    // Link generado cuando el presupuesto todavía estaba vigente.
    store.quotes[0].quotedAt = new Date().toISOString();
    const link = await service.create(
      { kind: 'quote', refId: 'quo-1', amount: 1000 },
      BASE,
      'uid-1',
    );
    expect(link.deposit).toBe(true);
    store.quotes[0].quotedAt = PAST;
    client.payments.set('pay-q', approved('pay-q', link.id, 1000, 940));

    await service.handleNotification('payment', 'pay-q');

    const quote = store.quotes[0];
    expect(quote.status).toBe(QuoteStatus.ACEPTADO);
    expect(quote.orderId).toBeTruthy();
    const order = orders.findOne(quote.orderId!);
    expect(order.payments).toHaveLength(1);
    expect(order.payments![0]).toMatchObject({
      amount: 1000,
      deposit: true,
      fee: 60,
      mpPaymentId: 'pay-q',
    });
    expect(table.rows[0]).toMatchObject({
      status: 'paid',
      resultRefId: quote.orderId,
    });
  });

  it('venta de feria por QR: se registra con la comisión real', async () => {
    const link = await service.createFairQr(
      {
        fairId: 'fair-1',
        items: [{ productName: 'Llavero', quantity: 2, unitPrice: 50 }],
      },
      BASE,
      'uid-1',
    );
    expect(link.amount).toBe(100);
    expect(link.qrData).toContain(link.id);
    expect(client.qrOrders[0]).toMatchObject({ externalPosId: 'ODELLFERIA1' });

    client.orders.set('mporder-1', {
      id: 'mporder-1',
      status: 'processed',
      statusDetail: 'accredited',
      externalReference: link.id,
      totalAmount: 100,
      paymentIds: ['pay-f'],
    });
    client.payments.set('pay-f', approved('pay-f', link.id, 100, 95.5));

    await service.handleNotification('order', 'mporder-1');
    await service.handleNotification('payment', 'pay-f');

    const retail = store.retailSales;
    expect(retail).toHaveLength(1);
    expect(retail[0]).toMatchObject({
      total: 100,
      fee: 4.5,
      method: PaymentMethod.MERCADO_PAGO,
      fairId: 'fair-1',
    });
    expect(table.rows[0]).toMatchObject({
      status: 'paid',
      fee: 4.5,
      resultRefId: retail[0].id,
    });
  });

  it('el QR de feria necesita la caja preparada y una feria abierta', async () => {
    store.generalSettings.integrations.mercadoPago.qrPosExternalId = undefined;
    const data = {
      fairId: 'fair-1',
      items: [{ productName: 'Llavero', quantity: 1, unitPrice: 50 }],
    };
    await expect(service.createFairQr(data, BASE)).rejects.toThrow(/QR/);
    store.generalSettings.integrations.mercadoPago.qrPosExternalId = 'X';
    store.fairs[0].status = FairStatus.CLOSED;
    await expect(service.createFairQr(data, BASE)).rejects.toThrow(
      /no está abierta/,
    );
  });

  it('anular un QR pendiente lo cancela también en Mercado Pago', async () => {
    const link = await service.createFairQr(
      {
        fairId: 'fair-1',
        items: [{ productName: 'Llavero', quantity: 1, unitPrice: 50 }],
      },
      BASE,
    );
    const cancelled = await service.cancel(link.id);
    expect(cancelled.status).toBe('cancelled');
    expect(client.cancelledOrders).toEqual([`mporder-${link.id}`]);
  });

  it('si no se puede aplicar el cobro, el pago queda cobrado con el error en el link', async () => {
    const id = await orderLink(1000);
    store.orders[0].status = OrderStatus.CANCELADO;
    client.payments.set('pay-1', approved('pay-1', id, 1000, 950));
    await service.handleNotification('payment', 'pay-1');
    expect(table.rows[0].status).toBe('paid');
    expect(String(table.rows[0].error)).toContain('No se pudo registrar');
  });
});
