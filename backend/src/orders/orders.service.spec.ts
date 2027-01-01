import {
  CustomerType,
  FilamentType,
  OrderStatus,
  PaymentMethod,
  PriceType,
  PrintJobStatus,
  ProductType,
  SalesChannel,
  ServiceType,
  SupplyCategory,
  TaskType,
  TreasuryAccount,
} from '../common/enums';
import { OrderTasksService } from '../print-jobs/order-tasks.service';
import { PrintJobsService } from '../print-jobs/print-jobs.service';
import { CostCalculatorService } from '../settings/cost-calculator.service';
import {
  CustomerRepository,
  OrderRepository,
  ProductRepository,
} from '../store/repositories';
import { StoreService } from '../store/store.service';
import { createEmptyState } from '../store/store.seed';
import { paidCents } from '../common/utils/money.util';
import { OrdersService } from './orders.service';

function futureDueDate(daysAhead = 7): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return `${date.toISOString().slice(0, 10)}T18:00:00.000Z`;
}

describe('OrdersService.getOverview', () => {
  let store: StoreService;
  let service: OrdersService;

  beforeEach(() => {
    store = new StoreService();
    const state = createEmptyState();
    state.customers.push({
      id: 'cust-1',
      name: 'Cliente',
      email: 'a@test.com',
      phone: '123',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-07-01T10:00:00.000Z',
    });
    state.products.push({
      id: 'prod-1',
      name: 'Pieza',
      type: ProductType.FDM,
      images: [],
      attachments: [],
      updatedAt: '2026-07-01T10:00:00.000Z',
      price: 100,
      cost: 50,
      profit: 50,
      categoryIds: [],
      size: '10 cm',
      published: true,
      components: [],
      assemblyTimeHours: 0,
      includesPieces: false,
      grams: 10,
      printTimeHours: 1,
      workTimeHours: 0,
      stock: 2,
    });
    state.orders.push({
      id: 'ord-1',
      customerId: 'cust-1',
      customerName: 'Cliente',
      services: [ProductType.FDM as never],
      items: [],
      status: OrderStatus.PENDIENTE,
      total: 0,
      createdAt: '2026-07-01T10:00:00.000Z',
      dueDate: '2026-07-10T18:00:00.000Z',
    });
    store.applyState(state);
    store.indexOrder(state.orders[0]);

    const orderTasks = new OrderTasksService(store);
    const printJobs = new PrintJobsService(store, orderTasks);
    const orders = new OrderRepository(store);
    const customers = new CustomerRepository(store);
    const products = new ProductRepository(store);
    service = new OrdersService(
      orders,
      customers,
      products,
      orderTasks,
      printJobs,
      {
        resolveOrderUnitPrice: (_s: unknown, _p: unknown, price: number) =>
          price,
        resolveOrderItemUnitCost: () => 0,
        productSalePrice: (product: { price: number }) => product.price,
        resolveOrderItemLineCost: (item: { quantity: number }) =>
          0 * item.quantity,
      } as unknown as CostCalculatorService,
      store,
    );
  });

  it('devuelve pedido y tareas en una sola respuesta', () => {
    const overview = service.getOverview('ord-1');

    expect(overview.order.id).toBe('ord-1');
    expect(overview).not.toHaveProperty('customers');
    expect(overview).not.toHaveProperty('products');
    expect(Array.isArray(overview.tasks)).toBe(true);
  });

  it('devuelve el presupuesto de origen si algún quote guarda ese orderId', () => {
    expect(service.getOverview('ord-1').sourceQuote).toBeUndefined();
    store.quotes.push({ id: 'quo-7', orderId: 'ord-1' } as never);
    expect(service.getOverview('ord-1').sourceQuote).toEqual({ id: 'quo-7' });
  });

  it('registra entrega parcial y descuenta solo stock reservado', () => {
    const order = store.orders[0];
    order.items = [
      {
        serviceType: ProductType.FDM as never,
        productId: 'prod-1',
        productName: 'Pieza',
        quantity: 3,
        unitPrice: 100,
        reservedQuantity: 2,
        producedQuantity: 1,
        deliveredQuantity: 0,
        productionRequiredQuantity: 1,
        deliveredFromProductionQuantity: 0,
      },
    ];

    service.deliver(order.id, [{ orderItemIndex: 0, quantity: 1 }]);

    expect(order.items[0].deliveredQuantity).toBe(1);
    expect(order.items[0].reservedQuantity).toBe(1);
    expect(store.products[0].stock).toBe(1);
    expect(order.status).toBe(OrderStatus.PARCIALMENTE_ENTREGADO);
    expect(order.deliveryHistory).toHaveLength(1);
  });

  it('rechaza una fecha de entrega de hoy o anterior', () => {
    const now = new Date();
    const day = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');

    expect(() =>
      service.create({
        customerId: 'cust-1',
        items: [],
        dueDate: `${day}T18:00:00.000Z`,
      }),
    ).toThrow(/posterior a hoy/);
  });

  it('mantiene el total hasta actualizar el precio del producto', () => {
    const order = store.orders[0];
    order.items = [
      {
        serviceType: ProductType.FDM as never,
        productId: 'prod-1',
        productName: 'Pieza',
        quantity: 2,
        unitPrice: 80,
      },
    ];
    order.total = 160;
    store.products[0].price = 100;

    const kept = service.keepCatalogPrices(order.id);
    expect(kept.total).toBe(160);
    expect(kept.items[0].unitPrice).toBe(80);
    expect(service.getOverview(order.id).priceNotices).toEqual([]);

    store.products[0].price = 120;
    const applied = service.applyCatalogPrices(order.id);
    expect(applied.items[0].unitPrice).toBe(120);
    expect(applied.total).toBe(240);
  });

  it('registra pagos sin superar el saldo pendiente', () => {
    const order = store.orders[0];
    order.total = 100;

    service.addPayment(order.id, { amount: 40, deposit: true });
    expect(order.payments).toHaveLength(1);
    expect(order.payments![0].deposit).toBe(true);

    expect(() => service.addPayment(order.id, { amount: 60.01 })).toThrow(
      /supera el saldo pendiente/,
    );
    service.addPayment(order.id, { amount: 60 });
    expect(order.payments).toHaveLength(2);
  });

  it('anula un pago con motivo y libera el saldo (U-16)', () => {
    const order = store.orders[0];
    order.total = 100;
    service.addPayment(order.id, { amount: 100 });
    const id = order.payments![0].id;

    expect(() => service.voidPayment(order.id, id, '  ')).toThrow(/motivo/);
    expect(() => service.voidPayment(order.id, 'nope', 'error')).toThrow(
      /no encontrado/,
    );
    service.voidPayment(order.id, id, 'monto mal cargado');
    expect(order.payments![0].voidedAt).toBeTruthy();
    expect(order.payments![0].voidReason).toBe('monto mal cargado');
    expect(() => service.voidPayment(order.id, id, 'otra vez')).toThrow(
      /ya está anulado/,
    );
    expect(paidCents(order)).toBe(0);
    service.addPayment(order.id, { amount: 100 });
    expect(order.payments).toHaveLength(2);
  });

  it('rechaza pagos con monto cero o negativo (A-1)', () => {
    const order = store.orders[0];
    order.total = 100;
    expect(() => service.addPayment(order.id, { amount: -500 })).toThrow(
      /mayor a cero/,
    );
    expect(() => service.addPayment(order.id, { amount: 0 })).toThrow(
      /mayor a cero/,
    );
    expect(order.payments ?? []).toHaveLength(0);
  });

  it('no deja bajar el total por debajo de lo cobrado y registra el descuento (A-2, M-6)', () => {
    const order = store.orders[0];
    order.total = 100;
    order.items = [{ ...order.items[0], quantity: 1, unitPrice: 100 }];
    service.addPayment(order.id, { amount: 80 });

    expect(() => service.update(order.id, { discountPercent: 50 })).toThrow(
      /Ya se cobraron \$80; el total no puede ser menor/,
    );

    const updated = service.update(order.id, { discountPercent: 10 });
    expect(updated.total).toBe(90);
    const entry = updated.priceHistory!.find(
      (e) => e.trigger === 'discount_change',
    );
    expect(entry?.previousDiscountLabel).toBe('Sin descuento');
    expect(entry?.newDiscountLabel).toBe('10 %');
    expect(entry?.previousOrderTotal).toBe(100);
    expect(entry?.newOrderTotal).toBe(90);
  });

  it('registra medio, cuenta y comisión; rechaza comisión inválida', () => {
    const order = store.orders[0];
    order.total = 100;
    order.payments = [];

    const withFee = service.addPayment(order.id, {
      amount: 50,
      method: PaymentMethod.MERCADO_PAGO,
      fee: 5,
    });
    expect(withFee.payments![0]).toMatchObject({
      amount: 50,
      method: PaymentMethod.MERCADO_PAGO,
      account: TreasuryAccount.MERCADO_PAGO,
      fee: 5,
    });

    expect(() =>
      service.addPayment(order.id, {
        amount: 20,
        fee: 21,
      }),
    ).toThrow(/comisión no puede superar el monto/);
    expect(() => service.addPayment(order.id, { amount: 20, fee: -1 })).toThrow(
      /comisión no puede ser negativa/,
    );

    const fullFee = service.addPayment(order.id, { amount: 20, fee: 20 });
    expect(fullFee.payments![1]).toMatchObject({ amount: 20, fee: 20 });

    const cash = service.addPayment(order.id, { amount: 20 });
    expect(cash.payments![2]).toMatchObject({
      method: PaymentMethod.EFECTIVO,
      account: TreasuryAccount.CAJA,
      fee: 0,
    });
  });

  it('no permite cobrar un pedido cancelado', () => {
    const order = store.orders[0];
    order.total = 100;
    service.updateStatus(order.id, OrderStatus.CANCELADO);

    expect(() => service.addPayment(order.id, { amount: 10 })).toThrow(
      /cancelado/,
    );
  });

  it('solo permite cancelar o reabrir manualmente (§13)', () => {
    const order = store.orders[0];

    expect(() => service.updateStatus(order.id, OrderStatus.TERMINADO)).toThrow(
      /cancelar o reabrir/,
    );

    service.updateStatus(order.id, OrderStatus.CANCELADO);
    expect(order.status).toBe(OrderStatus.CANCELADO);

    service.updateStatus(order.id, OrderStatus.PENDIENTE);
    expect(order.status).toBe(OrderStatus.PENDIENTE);
    expect(order.statusHistory?.map((entry) => entry.toStatus)).toEqual([
      OrderStatus.CANCELADO,
      OrderStatus.PENDIENTE,
    ]);
  });

  it('al reabrir, «Preparar pedido» vuelve a quedar en espera (§13)', () => {
    const order = store.orders[0];
    order.items = [
      {
        productId: 'prod-1',
        productName: 'Pieza',
        serviceType: ServiceType.IMPRESION_3D,
        quantity: 1,
        unitPrice: 100,
      },
    ];
    service.updateStatus(order.id, OrderStatus.CANCELADO);
    service.updateStatus(order.id, OrderStatus.PENDIENTE);
    const prepare = () =>
      store.printJobs.find(
        (job) =>
          job.orderId === order.id && job.taskType === TaskType.PREPARE_ORDER,
      );
    expect(prepare()?.status).toBe(PrintJobStatus.BLOQUEADO);

    service.updateStatus(order.id, OrderStatus.CANCELADO);
    expect(prepare()?.status).toBe(PrintJobStatus.CANCELADO);
    service.updateStatus(order.id, OrderStatus.PENDIENTE);
    expect(prepare()?.status).toBe(PrintJobStatus.BLOQUEADO);
  });

  it('entrega insumo suelto vinculado y descuenta stock', () => {
    store.supplies.push({
      id: 'sup-polimero',
      name: 'Polímero',
      category: SupplyCategory.GENERAL,
      unit: 'u',
      quantity: 10,
      minStock: 0,
      unitPrice: 800,
      priceFromSettings: false,
      updatedAt: '2026-07-01T10:00:00.000Z',
    });
    const order = store.orders[0];
    order.items = [
      {
        serviceType: ServiceType.INSUMO,
        productName: 'Polímero',
        quantity: 3,
        unitPrice: 800,
        unitCost: 800,
        deliveredQuantity: 0,
        estampadoSupplies: [
          { id: 'l1', supplyId: 'sup-polimero', quantity: 3 },
        ],
      },
    ];
    order.total = 2400;

    service.deliver(order.id, [{ orderItemIndex: 0, quantity: 3 }]);

    expect(order.items[0].deliveredQuantity).toBe(3);
    expect(order.status).toBe(OrderStatus.ENTREGADO);
    expect(store.supplies[0].quantity).toBe(7);
    expect(store.supplyMovements).toEqual([
      expect.objectContaining({
        supplyId: 'sup-polimero',
        delta: -3,
        reason: 'delivery',
      }),
    ]);
  });

  describe('packaging al entregar (§27.5)', () => {
    const baseSupply = {
      category: SupplyCategory.PACKAGING,
      unit: 'unidad',
      minStock: 0,
      unitPrice: 100,
      priceFromSettings: false,
      updatedAt: '2026-07-01T10:00:00.000Z',
    };

    it('descuenta packaging por cada entrega parcial y no antes', () => {
      store.supplies.push({
        ...baseSupply,
        id: 'sup-caja',
        name: 'Caja',
        quantity: 10,
      });
      const order = store.orders[0];
      order.items = [
        {
          serviceType: ProductType.FDM as never,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 3,
          unitPrice: 100,
          reservedQuantity: 3,
          deliveredQuantity: 0,
          packagingSupplies: [{ id: 'k1', supplyId: 'sup-caja', quantity: 2 }],
        },
      ];
      store.products[0].stock = 3;

      expect(store.supplies[0].quantity).toBe(10);
      service.deliver(order.id, [{ orderItemIndex: 0, quantity: 1 }]);
      expect(store.supplies[0].quantity).toBe(8);
      service.deliver(order.id, [{ orderItemIndex: 0, quantity: 2 }]);
      expect(store.supplies[0].quantity).toBe(4);
      expect(store.supplyMovements).toHaveLength(2);
      expect(store.supplyMovements[0]).toEqual(
        expect.objectContaining({
          supplyId: 'sup-caja',
          delta: -2,
          reason: 'delivery',
        }),
      );
    });

    it('stock insuficiente: baja hasta 0 sin bloquear la entrega', () => {
      store.supplies.push({
        ...baseSupply,
        id: 'sup-caja',
        name: 'Caja',
        quantity: 1,
      });
      const order = store.orders[0];
      order.items = [
        {
          serviceType: ProductType.FDM as never,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 2,
          unitPrice: 100,
          reservedQuantity: 2,
          deliveredQuantity: 0,
          packagingSupplies: [{ id: 'k1', supplyId: 'sup-caja', quantity: 1 }],
        },
      ];
      service.deliver(order.id, [{ orderItemIndex: 0, quantity: 2 }]);
      expect(order.items[0].deliveredQuantity).toBe(2);
      expect(store.supplies[0].quantity).toBe(0);
    });

    it('combo con sumPiecesPackaging descuenta también el de las piezas', () => {
      store.supplies.push(
        { ...baseSupply, id: 'sup-caja', name: 'Caja', quantity: 10 },
        { ...baseSupply, id: 'sup-bolsa', name: 'Bolsa', quantity: 20 },
      );
      store.products[0].packagingSupplies = [
        { id: 'b1', supplyId: 'sup-bolsa', quantity: 1 },
      ];
      const combo = {
        ...store.products[0],
        id: 'prod-combo',
        name: 'Combo',
        type: ProductType.COMBO,
        includesPieces: true,
        sumPiecesPackaging: true,
        packagingSupplies: [{ id: 'k1', supplyId: 'sup-caja', quantity: 1 }],
        components: [{ productId: 'prod-1', quantity: 3 }],
        stock: 2,
      } as never;
      store.products.push(combo);
      store.indexProduct(combo);
      const order = store.orders[0];
      order.items = [
        {
          serviceType: ProductType.COMBO as never,
          productId: 'prod-combo',
          productName: 'Combo',
          quantity: 2,
          unitPrice: 100,
          reservedQuantity: 2,
          deliveredQuantity: 0,
          packagingSupplies: [{ id: 'k1', supplyId: 'sup-caja', quantity: 1 }],
        },
      ];
      service.deliver(order.id, [{ orderItemIndex: 0, quantity: 2 }]);
      expect(store.supplies[0].quantity).toBe(8);
      // 1 bolsa × 3 piezas × 2 combos.
      expect(store.supplies[1].quantity).toBe(14);
    });

    it('sin sumPiecesPackaging no toca el packaging de las piezas', () => {
      store.supplies.push({
        ...baseSupply,
        id: 'sup-bolsa',
        name: 'Bolsa',
        quantity: 20,
      });
      store.products[0].packagingSupplies = [
        { id: 'b1', supplyId: 'sup-bolsa', quantity: 1 },
      ];
      const combo = {
        ...store.products[0],
        id: 'prod-combo',
        type: ProductType.COMBO,
        includesPieces: true,
        sumPiecesPackaging: false,
        packagingSupplies: [],
        components: [{ productId: 'prod-1', quantity: 3 }],
        stock: 1,
      } as never;
      store.products.push(combo);
      store.indexProduct(combo);
      const order = store.orders[0];
      order.items = [
        {
          serviceType: ProductType.COMBO as never,
          productId: 'prod-combo',
          productName: 'Combo',
          quantity: 1,
          unitPrice: 100,
          reservedQuantity: 1,
          deliveredQuantity: 0,
        },
      ];
      service.deliver(order.id, [{ orderItemIndex: 0, quantity: 1 }]);
      expect(store.supplies[0].quantity).toBe(20);
    });
  });

  it('entrega insumo suelto sin vínculo sin tocar stock', () => {
    store.supplies.push({
      id: 'sup-otro',
      name: 'Otro',
      category: SupplyCategory.GENERAL,
      unit: 'u',
      quantity: 5,
      minStock: 0,
      unitPrice: 100,
      priceFromSettings: false,
      updatedAt: '2026-07-01T10:00:00.000Z',
    });
    const order = store.orders[0];
    order.items = [
      {
        serviceType: ServiceType.INSUMO,
        productName: 'Cinta texto libre',
        quantity: 2,
        unitPrice: 50,
        unitCost: 50,
        deliveredQuantity: 0,
      },
    ];
    order.total = 100;

    service.deliver(order.id, [{ orderItemIndex: 0, quantity: 2 }]);

    expect(order.items[0].deliveredQuantity).toBe(2);
    expect(order.status).toBe(OrderStatus.ENTREGADO);
    expect(store.supplies[0].quantity).toBe(5);
    expect(store.supplyMovements).toHaveLength(0);
  });

  it('deliverAll entrega todo aunque haya tarea sin terminar', () => {
    const order = store.orders[0];
    order.items = [
      {
        serviceType: ServiceType.IMPRESION_3D,
        productId: 'prod-1',
        productName: 'Pieza',
        quantity: 2,
        unitPrice: 100,
        reservedQuantity: 0,
        producedQuantity: 0,
        deliveredQuantity: 0,
        productionRequiredQuantity: 2,
        deliveredFromProductionQuantity: 0,
      },
      {
        serviceType: ServiceType.INSUMO,
        productName: 'Polímero',
        quantity: 1,
        unitPrice: 800,
        unitCost: 800,
        deliveredQuantity: 0,
        estampadoSupplies: [
          { id: 'l1', supplyId: 'sup-polimero', quantity: 1 },
        ],
      },
    ];
    order.total = 1000;
    store.supplies.push({
      id: 'sup-polimero',
      name: 'Polímero',
      category: SupplyCategory.GENERAL,
      unit: 'u',
      quantity: 4,
      minStock: 0,
      unitPrice: 800,
      priceFromSettings: false,
      updatedAt: '2026-07-01T10:00:00.000Z',
    });
    store.printJobs.push({
      id: 'job-open',
      orderId: order.id,
      orderItemIndex: 0,
      customerName: order.customerName,
      productName: 'Hacer 2 Pieza',
      type: ServiceType.IMPRESION_3D,
      taskType: TaskType.PRODUCTION,
      quantity: 2,
      status: PrintJobStatus.POR_HACER,
      active: true,
      archived: false,
      priority: 1,
      machine: 'FDM',
      estimatedHours: 1,
      dueDate: order.dueDate,
    });

    service.deliverAll(order.id);

    expect(order.items[0].deliveredQuantity).toBe(2);
    expect(order.items[1].deliveredQuantity).toBe(1);
    expect(order.status).toBe(OrderStatus.ENTREGADO);
    expect(store.printJobs[0].archived).toBe(true);
    expect(store.supplies[0].quantity).toBe(3);
    expect(order.deliveryHistory).toHaveLength(1);
  });

  function setupFilamentProduct(stock: number) {
    store.products[0] = {
      ...store.products[0],
      stock,
      filamentType: FilamentType.PLA,
      grams: 100,
    } as (typeof store.products)[number];
    store.supplies.push({
      id: 'sup-pla',
      name: 'PLA',
      category: SupplyCategory.FDM,
      unit: 'kg',
      quantity: 1,
      minStock: 0,
      unitPrice: 10000,
      priceFromSettings: false,
      filamentType: FilamentType.PLA,
      updatedAt: '2026-07-01T10:00:00.000Z',
    });
    const order = store.orders[0];
    order.items = [
      {
        serviceType: ServiceType.IMPRESION_3D,
        productId: 'prod-1',
        productName: 'Pieza',
        quantity: 2,
        unitPrice: 100,
        reservedQuantity: 0,
        producedQuantity: 0,
        deliveredQuantity: 0,
        productionRequiredQuantity: 0,
        deliveredFromProductionQuantity: 0,
      },
    ];
    order.total = 200;
    return order;
  }

  it('entrega sin producción y sin reserva descuenta stock terminado y no insumos', () => {
    const order = setupFilamentProduct(2);

    service.deliverAll(order.id);

    expect(store.products[0].stock).toBe(0);
    expect(store.supplies[0].quantity).toBe(1);
  });

  it('entrega sin stock descuenta los insumos de la receta', () => {
    const order = setupFilamentProduct(1);

    service.deliverAll(order.id);

    expect(store.products[0].stock).toBe(0);
    // 1 unidad sin stock = 100 g de PLA
    expect(store.supplies[0].quantity).toBeCloseTo(0.9, 5);
  });

  it('entrega con tarea de producción abierta la da por hecha y descuenta insumos una sola vez', () => {
    const order = setupFilamentProduct(0);
    order.items[0].productionRequiredQuantity = 2;
    store.printJobs.push({
      id: 'job-open',
      orderId: order.id,
      orderItemIndex: 0,
      customerName: order.customerName,
      productName: 'Hacer 2 Pieza',
      productId: 'prod-1',
      type: ServiceType.IMPRESION_3D,
      taskType: TaskType.PRODUCTION,
      quantity: 2,
      status: PrintJobStatus.POR_HACER,
      active: true,
      archived: false,
      priority: 1,
      machine: 'FDM',
      estimatedHours: 1,
      dueDate: order.dueDate,
    });

    service.deliverAll(order.id);

    const job = store.printJobs[0];
    expect(job.status).toBe(PrintJobStatus.TERMINADO);
    expect(job.archived).toBe(true);
    expect(job.consumedAt).toBeTruthy();
    // 2 un. × 100 g = 0.2 kg, una sola vez
    expect(store.supplies[0].quantity).toBeCloseTo(0.8, 5);
    expect(store.supplyMovements).toHaveLength(1);
  });

  describe('entregas', () => {
    const line = (overrides: Record<string, unknown> = {}) => ({
      serviceType: ServiceType.IMPRESION_3D,
      productId: 'prod-1',
      productName: 'Pieza',
      quantity: 1,
      unitPrice: 100,
      reservedQuantity: 1,
      producedQuantity: 0,
      deliveredQuantity: 0,
      productionRequiredQuantity: 0,
      deliveredFromProductionQuantity: 0,
      ...overrides,
    });

    it('valida todas las líneas antes de tocar stock o contadores', () => {
      const order = store.orders[0];
      store.products[0].stock = 2;
      order.items = [
        line({ quantity: 1, reservedQuantity: 1 }),
        line({ quantity: 3, reservedQuantity: 3 }),
      ];

      expect(() =>
        service.deliver(order.id, [
          { orderItemIndex: 0, quantity: 1 },
          { orderItemIndex: 1, quantity: 3 },
        ]),
      ).toThrow(/Stock físico inconsistente/);

      expect(store.products[0].stock).toBe(2);
      expect(order.items[0].deliveredQuantity).toBe(0);
      expect(order.items[0].reservedQuantity).toBe(1);
      expect(order.deliveryHistory ?? []).toHaveLength(0);
    });

    it('acepta cantidades decimales hasta lo pendiente', () => {
      const order = store.orders[0];
      store.products[0].stock = 3;
      order.items = [line({ quantity: 2.5, reservedQuantity: 2.5 })];

      service.deliver(order.id, [{ orderItemIndex: 0, quantity: 0.5 }]);
      expect(order.items[0].deliveredQuantity).toBe(0.5);

      expect(() =>
        service.deliver(order.id, [{ orderItemIndex: 0, quantity: 2.1 }]),
      ).toThrow(/No hay cantidad disponible/);

      service.deliver(order.id, [{ orderItemIndex: 0, quantity: 2 }]);
      expect(order.items[0].deliveredQuantity).toBe(2.5);
    });

    it('rechaza cantidades cero o negativas', () => {
      const order = store.orders[0];
      order.items = [line()];
      expect(() =>
        service.deliver(order.id, [{ orderItemIndex: 0, quantity: 0 }]),
      ).toThrow(/inválida/);
    });

    it('update rechaza dejar una línea por debajo de lo entregado', () => {
      const order = store.orders[0];
      order.items = [line({ quantity: 3, deliveredQuantity: 2 })];

      expect(() =>
        service.update(order.id, {
          items: [
            {
              serviceType: ServiceType.IMPRESION_3D,
              productId: 'prod-1',
              productName: 'Pieza',
              quantity: 1,
              unitPrice: 100,
            },
          ],
        }),
      ).toThrow(/ya se entregaron 2/);
    });

    it('updateStatus rechaza pasar al mismo estado', () => {
      const order = store.orders[0];
      service.updateStatus(order.id, OrderStatus.CANCELADO);
      const history = order.statusHistory?.length ?? 0;

      expect(() =>
        service.updateStatus(order.id, OrderStatus.CANCELADO),
      ).toThrow(/ya está cancelado/);
      expect(order.statusHistory?.length ?? 0).toBe(history);
    });

    describe('pedido entregado o cancelado (§22)', () => {
      const newItems = (quantity: number) => [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity,
          unitPrice: 100,
        },
      ];

      it('no admin no cambia ítems de un pedido entregado; admin sí', () => {
        const order = store.orders[0];
        order.items = [line({ quantity: 1, deliveredQuantity: 1 })];
        order.total = 100;
        order.status = OrderStatus.ENTREGADO;

        expect(() =>
          service.update(order.id, { items: newItems(2) }, false),
        ).toThrow(/Solo un administrador/);
        expect(order.total).toBe(100);

        const updated = service.update(order.id, { items: newItems(2) }, true);
        expect(updated.total).toBe(200);
      });

      it('no admin no cambia el total de un cancelado, pero sí las notas', () => {
        const order = store.orders[0];
        order.items = [line({ reservedQuantity: 0 })];
        order.total = 100;
        order.status = OrderStatus.CANCELADO;

        expect(() =>
          service.update(order.id, { discountPercent: 10 }, false),
        ).toThrow(/Solo un administrador/);

        const updated = service.update(order.id, { notes: 'Ojo' }, false);
        expect(updated.notes).toBe('Ojo');
      });

      it('terminado sigue editable sin bajar de lo entregado', () => {
        const order = store.orders[0];
        order.items = [line({ quantity: 2, deliveredQuantity: 1 })];
        order.total = 200;
        order.status = OrderStatus.TERMINADO;

        expect(
          service.update(order.id, { items: newItems(3) }, false).total,
        ).toBe(300);
        expect(() =>
          service.update(order.id, { items: newItems(0.5) }, false),
        ).toThrow(/ya se entregaron 1/);
      });

      it('un pedido entregado no se cancela', () => {
        const order = store.orders[0];
        order.status = OrderStatus.ENTREGADO;

        expect(() =>
          service.updateStatus(order.id, OrderStatus.CANCELADO),
        ).toThrow(/entregado no se puede cancelar/);
        expect(() => service.remove(order.id)).toThrow(
          /entregado no se puede cancelar/,
        );
        expect(order.status).toBe(OrderStatus.ENTREGADO);
      });
    });
  });
});

describe('OrdersService precio mayorista (§10)', () => {
  let store: StoreService;
  let service: OrdersService;

  beforeEach(() => {
    store = new StoreService();
    const state = createEmptyState();
    state.customers.push(
      {
        id: 'cust-rev',
        name: 'Revendedor',
        email: 'rev@test.com',
        phone: '111',
        type: CustomerType.REVENDEDOR,
        wholesaleMinimum: 5000,
        createdAt: '2026-07-01T10:00:00.000Z',
      },
      {
        id: 'cust-rev-sin-min',
        name: 'Revendedor sin mínimo',
        email: 'rev2@test.com',
        phone: '222',
        type: CustomerType.REVENDEDOR,
        createdAt: '2026-07-01T10:00:00.000Z',
      },
      {
        id: 'cust-part',
        name: 'Particular',
        email: 'p@test.com',
        phone: '333',
        type: CustomerType.PARTICULAR,
        createdAt: '2026-07-01T10:00:00.000Z',
      },
    );
    state.products.push({
      id: 'prod-1',
      name: 'Pieza',
      type: ProductType.FDM,
      images: [],
      attachments: [],
      updatedAt: '2026-07-01T10:00:00.000Z',
      price: 1000,
      cost: 400,
      profit: 600,
      categoryIds: [],
      size: '10 cm',
      published: true,
      components: [],
      assemblyTimeHours: 0,
      includesPieces: false,
      grams: 10,
      printTimeHours: 1,
      workTimeHours: 0,
      stock: 10,
    });
    store.applyState(state);

    const orderTasks = new OrderTasksService(store);
    const printJobs = new PrintJobsService(store, orderTasks);
    service = new OrdersService(
      new OrderRepository(store),
      new CustomerRepository(store),
      new ProductRepository(store),
      orderTasks,
      printJobs,
      new CostCalculatorService(store),
      store,
    );
  });

  describe('venta a pérdida', () => {
    const lossItem = {
      serviceType: ServiceType.IMPRESION_3D,
      productId: 'prod-1',
      productName: 'Pieza',
      quantity: 1,
      unitPrice: 100,
      unitCost: 400,
    };

    it('rechaza una venta a pérdida sin motivo', () => {
      expect(() =>
        service.create({
          customerId: 'cust-part',
          dueDate: futureDueDate(),
          items: [lossItem],
        }),
      ).toThrow('Estás vendiendo a pérdida: indicá el motivo');
    });

    it('acepta con motivo y lo deja en el historial', () => {
      const order = service.create({
        customerId: 'cust-part',
        dueDate: futureDueDate(),
        items: [lossItem],
        lossReason: 'muestra',
        lossReasonNote: 'cliente nuevo',
      });
      expect(order.lossReason).toBe('muestra');
      expect(order.lossReasonNote).toBe('cliente nuevo');
      expect(order.priceHistory?.[0]).toMatchObject({
        trigger: 'loss_sale',
        lossReason: 'muestra',
      });
    });

    it('limpia el motivo cuando ya no hay pérdida', () => {
      const order = service.create({
        customerId: 'cust-part',
        dueDate: futureDueDate(),
        items: [lossItem],
        lossReason: 'promocion',
      });
      const updated = service.update(order.id, {
        items: [{ ...lossItem, unitPrice: 900 }],
      });
      expect(updated.lossReason).toBeUndefined();
      expect(updated.lossReasonNote).toBeUndefined();
    });

    it('un pedido desde presupuesto no se bloquea sin motivo', () => {
      const order = service.create(
        {
          customerId: 'cust-part',
          dueDate: futureDueDate(),
          items: [lossItem],
        },
        { keepQuotedPrices: { wholesaleApplied: false } },
      );
      expect(order.lossReason).toBeUndefined();
    });
  });

  it('pedido de revendedor sale mayorista por defecto', () => {
    const order = service.create({
      customerId: 'cust-rev-sin-min',
      dueDate: futureDueDate(),
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 1,
          unitPrice: 1000,
        },
      ],
    });

    expect(order.priceType).toBe(PriceType.MAYORISTA);
    expect(order.wholesaleApplied).toBe(true);
    expect(order.items[0].listUnitPrice).toBe(1000);
    expect(order.items[0].unitPrice).toBe(800);
    expect(order.total).toBe(800);
  });

  it('mínimo no alcanzado → cobra precio de lista', () => {
    const order = service.create({
      customerId: 'cust-rev',
      dueDate: futureDueDate(),
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 1,
          unitPrice: 1000,
        },
      ],
    });

    expect(order.priceType).toBe(PriceType.MAYORISTA);
    expect(order.wholesaleApplied).toBe(false);
    expect(order.items[0].listUnitPrice).toBeUndefined();
    expect(order.items[0].unitPrice).toBe(1000);
    expect(order.total).toBe(1000);
  });

  it('diseño no recibe descuento mayorista', () => {
    const order = service.create({
      customerId: 'cust-rev-sin-min',
      dueDate: futureDueDate(),
      items: [
        {
          serviceType: ServiceType.DISENO_GRAFICO,
          productName: 'Logo',
          quantity: 1,
          unitPrice: 5000,
          designUnitPrice: 5000,
          chargeMode: 'fixed',
        },
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 1,
          unitPrice: 1000,
        },
      ],
    });

    expect(order.wholesaleApplied).toBe(true);
    expect(order.items[0].unitPrice).toBe(5000);
    expect(order.items[0].listUnitPrice).toBeUndefined();
    expect(order.items[1].unitPrice).toBe(800);
    expect(order.items[1].listUnitPrice).toBe(1000);
  });

  it('editar sin reenviar ítems no descuenta dos veces', () => {
    const created = service.create({
      customerId: 'cust-rev-sin-min',
      dueDate: futureDueDate(),
      salesChannel: SalesChannel.WHATSAPP,
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 2,
          unitPrice: 1000,
        },
      ],
    });

    expect(created.items[0].unitPrice).toBe(800);
    expect(created.total).toBe(1600);

    const updated = service.update(created.id, {
      notes: 'solo nota',
    });

    expect(updated.items[0].unitPrice).toBe(800);
    expect(updated.items[0].listUnitPrice).toBe(1000);
    expect(updated.total).toBe(1600);
    expect(updated.salesChannel).toBe(SalesChannel.WHATSAPP);
  });

  it('permite mayorista aunque el cliente no sea revendedor', () => {
    const order = service.create({
      customerId: 'cust-part',
      priceType: PriceType.MAYORISTA,
      dueDate: futureDueDate(),
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 1,
          unitPrice: 1000,
        },
      ],
    });

    expect(order.priceType).toBe(PriceType.MAYORISTA);
    expect(order.wholesaleApplied).toBe(true);
    expect(order.items[0].unitPrice).toBe(800);
  });

  it('un pedido mayorista no avisa cambio de precio si el catálogo no cambió', () => {
    const order = service.create({
      customerId: 'cust-rev-sin-min',
      dueDate: futureDueDate(),
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 1,
          unitPrice: 1000,
        },
      ],
    });

    expect(service.getOverview(order.id).priceNotices).toEqual([]);

    // Si el catálogo sube, el aviso compara lista contra lista.
    store.products[0].price = 1200;
    expect(service.getOverview(order.id).priceNotices).toEqual([
      expect.objectContaining({
        agreedUnitPrice: 1000,
        currentUnitPrice: 1200,
      }),
    ]);
  });
});

describe('OrdersService.update conserva el cumplimiento', () => {
  it('un PATCH con líneas viejas no pisa lo producido', () => {
    const store = new StoreService();
    const state = createEmptyState();
    state.customers.push({
      id: 'cust-1',
      name: 'Cliente',
      email: 'a@test.com',
      phone: '123',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-07-01T10:00:00.000Z',
    });
    state.products.push({
      id: 'prod-1',
      name: 'Pieza',
      type: ProductType.FDM,
      images: [],
      attachments: [],
      updatedAt: '2026-07-01T10:00:00.000Z',
      price: 100,
      cost: 50,
      profit: 50,
      categoryIds: [],
      size: '10 cm',
      published: true,
      components: [],
      assemblyTimeHours: 0,
      includesPieces: false,
      grams: 10,
      printTimeHours: 1,
      workTimeHours: 0,
      stock: 0,
    });
    state.orders.push({
      id: 'ord-1',
      customerId: 'cust-1',
      customerName: 'Cliente',
      services: [ServiceType.IMPRESION_3D],
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 1,
          unitPrice: 100,
          producedQuantity: 1,
          productionRequiredQuantity: 0,
        },
      ],
      status: OrderStatus.PENDIENTE,
      total: 100,
      createdAt: '2026-07-01T10:00:00.000Z',
      dueDate: '2026-07-10T18:00:00.000Z',
    });
    store.applyState(state);
    store.indexOrder(state.orders[0]);
    const orderTasks = new OrderTasksService(store);
    const service = new OrdersService(
      new OrderRepository(store),
      new CustomerRepository(store),
      new ProductRepository(store),
      orderTasks,
      new PrintJobsService(store, orderTasks),
      {
        resolveOrderUnitPrice: (_s: unknown, _p: unknown, price: number) =>
          price,
        resolveOrderItemUnitCost: () => 0,
        productSalePrice: (product: { price: number }) => product.price,
        resolveOrderItemLineCost: (item: { quantity: number }) =>
          0 * item.quantity,
      } as unknown as CostCalculatorService,
      store,
    );

    const updated = service.update('ord-1', {
      dueDate: '2099-01-01T12:00:00.000Z',
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Pieza',
          quantity: 1,
          unitPrice: 100,
        },
      ],
    });

    expect(updated.items[0].producedQuantity).toBe(1);
    expect(updated.items[0].productionRequiredQuantity).toBe(0);
  });
});

describe('OrdersService.update asocia las tareas a su línea', () => {
  it('al quitar la línea del medio cada tarea sigue con su línea', () => {
    const store = new StoreService();
    const state = createEmptyState();
    state.customers.push({
      id: 'cust-1',
      name: 'Cliente',
      email: 'a@test.com',
      phone: '123',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-07-01T10:00:00.000Z',
    });
    state.products.push({
      id: 'prod-1',
      name: 'Pieza',
      type: ProductType.FDM,
      images: [],
      attachments: [],
      updatedAt: '2026-07-01T10:00:00.000Z',
      price: 100,
      cost: 50,
      profit: 50,
      categoryIds: [],
      size: '10 cm',
      published: true,
      components: [],
      assemblyTimeHours: 0,
      includesPieces: false,
      grams: 10,
      printTimeHours: 1,
      workTimeHours: 0,
      stock: 0,
    });
    const logo = {
      serviceType: ServiceType.DISENO_GRAFICO,
      productName: 'Logo',
      quantity: 1,
      unitPrice: 100,
    };
    const pieza = {
      serviceType: ServiceType.IMPRESION_3D,
      productId: 'prod-1',
      productName: 'Pieza',
      quantity: 1,
      unitPrice: 100,
    };
    const modelo = {
      serviceType: ServiceType.MODELADO,
      productName: 'Modelo',
      quantity: 1,
      unitPrice: 100,
    };
    state.orders.push({
      id: 'ord-1',
      customerId: 'cust-1',
      customerName: 'Cliente',
      services: [
        ServiceType.DISENO_GRAFICO,
        ServiceType.IMPRESION_3D,
        ServiceType.MODELADO,
      ],
      items: [{ ...logo }, { ...pieza }, { ...modelo }],
      status: OrderStatus.PENDIENTE,
      total: 300,
      createdAt: '2026-07-01T10:00:00.000Z',
      dueDate: '2026-07-10T18:00:00.000Z',
    });
    store.applyState(state);
    store.indexOrder(state.orders[0]);
    const orderTasks = new OrderTasksService(store);
    const service = new OrdersService(
      new OrderRepository(store),
      new CustomerRepository(store),
      new ProductRepository(store),
      orderTasks,
      new PrintJobsService(store, orderTasks),
      {
        resolveOrderUnitPrice: (_s: unknown, _p: unknown, price: number) =>
          price,
        resolveOrderItemUnitCost: () => 0,
        productSalePrice: (product: { price: number }) => product.price,
        resolveOrderItemLineCost: (item: { quantity: number }) =>
          0 * item.quantity,
      } as unknown as CostCalculatorService,
      store,
    );
    orderTasks.syncOrderTasks(store.orders[0]);

    const taskAt = (index: number, taskType: TaskType) =>
      store.printJobs.find(
        (job) =>
          job.orderId === 'ord-1' &&
          job.orderItemIndex === index &&
          job.taskType === taskType,
      );
    const logoTask = taskAt(0, TaskType.SERVICE)!;
    const piezaTask = taskAt(1, TaskType.PRODUCTION)!;
    const modeloTask = taskAt(2, TaskType.SERVICE)!;
    expect(piezaTask).toBeDefined();
    logoTask.status = PrintJobStatus.TERMINADO;

    service.update('ord-1', {
      dueDate: '2099-01-01T12:00:00.000Z',
      items: [{ ...logo }, { ...modelo }],
    });

    expect(logoTask.orderItemIndex).toBe(0);
    expect(logoTask.status).toBe(PrintJobStatus.TERMINADO);
    expect(modeloTask.orderItemIndex).toBe(1);
    expect(modeloTask.productName).toBe('Modelo');
    expect(modeloTask.status).toBe(PrintJobStatus.POR_HACER);
    expect(piezaTask.orderItemIndex).toBe(-1);
    expect(piezaTask.status).toBe(PrintJobStatus.CANCELADO);
    expect(
      store.printJobs.filter(
        (job) => job.orderId === 'ord-1' && job.taskType === TaskType.SERVICE,
      ),
    ).toHaveLength(2);
  });
});
