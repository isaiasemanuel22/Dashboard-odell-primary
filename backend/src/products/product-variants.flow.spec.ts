import {
  CustomerType,
  OrderStatus,
  PrintJobStatus,
  ProductType,
  QuoteStatus,
  ServiceType,
  SupplyCategory,
  TaskType,
} from '../common/enums';
import {
  EstampadoSupplyLine,
  OrderItem,
  Product,
  ProductEstampado,
  SelectedCharacteristic,
  Supply,
} from '../common/interfaces';
import { FairsService } from '../fairs/fairs.service';
import { OrdersService } from '../orders/orders.service';
import { OrderTasksService } from '../print-jobs/order-tasks.service';
import { PrintJobsService } from '../print-jobs/print-jobs.service';
import { PricingSyncService } from '../pricing/pricing-sync.service';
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
  TreasuryExpenseRepository,
} from '../store/repositories';
import { StoreChangeService } from '../store/store-change.service';
import { createEmptyState } from '../store/store.seed';
import { StoreService } from '../store/store.service';
import { ProductPricingService } from './product-pricing.service';
import {
  allocateOrderStock,
  buildProductVariantAvailability,
} from './product-stock.util';
import { ProductsService } from './products.service';

const NOW = '2026-07-01T10:00:00.000Z';
const talle = (optionId: string) => [{ characteristicId: 'talle', optionId }];
const chosen = (optionId: string) =>
  talle(optionId) as SelectedCharacteristic[];
const cell = (optionId: string, quantity: number) => ({
  options: talle(optionId),
  quantity,
});

function dueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return `${date.toISOString().slice(0, 10)}T18:00:00.000Z`;
}

describe('Producto con características: pedido, venta e insumos', () => {
  let store: StoreService;
  let orders: OrdersService;
  let quotes: QuotesService;
  let sales: SalesService;
  let fairs: FairsService;
  let products: ProductsService;
  let tasks: OrderTasksService;

  const supply = (id: string, size: string, quantity: number): Supply => ({
    id,
    name: 'Remera lisa',
    category: SupplyCategory.GENERAL,
    unit: 'u',
    quantity,
    minStock: 0,
    unitPrice: 100,
    priceFromSettings: false,
    characteristics: talle(size),
    updatedAt: NOW,
  });

  const shirt = (): Product => ({
    id: 'prod-1',
    name: 'Remera Messi',
    type: ProductType.ESTAMPADO,
    images: [],
    attachments: [],
    updatedAt: NOW,
    price: 20000,
    cost: 100,
    profit: 19900,
    categoryIds: ['cat-1'],
    size: '',
    published: true,
    components: [],
    assemblyTimeHours: 0,
    includesPieces: false,
    prints: [],
    pressCycles: [],
    supplies: [{ id: 'l1', supplyId: 'sup-m', quantity: 1 }],
    characteristics: [
      {
        characteristicId: 'talle',
        optionIds: ['m', 'xl'],
        separatesStock: true,
      },
    ],
    variantStock: [cell('m', 3), cell('xl', 1)],
    variantPrices: [
      {
        options: [{ characteristicId: 'talle', optionIds: ['xl'] }],
        price: 23000,
      },
    ],
    stock: 4,
  });

  const line = (size?: string, extra: Partial<OrderItem> = {}): OrderItem => ({
    serviceType: ServiceType.ESTAMPADO,
    productId: 'prod-1',
    productName: 'Remera Messi',
    quantity: 1,
    unitPrice: 0,
    estampadoSupplies: [{ id: 'l1', supplyId: 'sup-m', quantity: 1 }],
    ...(size
      ? {
          characteristics: talle(size) as OrderItem['characteristics'],
        }
      : {}),
    ...extra,
  });

  const create = (items: OrderItem[]) =>
    orders.create({ customerId: 'cust-1', dueDate: dueDate(), items });
  const product = () => store.getProductById('prod-1')!;
  const stockOf = (id: string) => store.getSupplyById(id)!.quantity;
  const available = () =>
    buildProductVariantAvailability(store, 'prod-1')!.map((r) => r.available);
  const prepare = (orderId: string) => {
    const job = store.printJobs.find(
      (item) =>
        item.orderId === orderId && item.taskType === TaskType.PREPARE_ORDER,
    )!;
    tasks.beforeStatusChange(job, PrintJobStatus.EN_PROCESO, { isAdmin: true });
    job.status = PrintJobStatus.EN_PROCESO;
    tasks.syncOrderTasks(store.getOrderById(orderId)!);
  };
  const productionJob = (orderId: string) =>
    store.printJobs.find(
      (item) =>
        item.orderId === orderId && item.taskType === TaskType.PRODUCTION,
    )!;

  beforeEach(() => {
    store = new StoreService();
    const state = createEmptyState();
    state.customers.push({
      id: 'cust-1',
      name: 'Cliente',
      email: 'a@test.com',
      phone: '1',
      type: CustomerType.PARTICULAR,
      createdAt: NOW,
    });
    state.characteristics = [
      {
        id: 'talle',
        name: 'Talle',
        options: [
          { id: 'm', label: 'M' },
          { id: 'xl', label: 'XL' },
        ],
        forSupplies: true,
        forProducts: true,
        chosenOnSale: true,
        createdAt: NOW,
      },
    ];
    state.categories.push({
      id: 'cat-1',
      name: 'Remeras',
      productTypes: [ProductType.ESTAMPADO],
      createdAt: NOW,
    });
    state.supplies.push(supply('sup-m', 'm', 10), supply('sup-xl', 'xl', 10));
    state.products.push(shirt());
    store.applyState(state);

    const orderRepo = new OrderRepository(store);
    const customerRepo = new CustomerRepository(store);
    const productRepo = new ProductRepository(store);
    const quoteRepo = new QuoteRepository(store);
    const retailRepo = new RetailSaleRepository(store);
    const fairRepo = new FairRepository(store);
    const calculator = new CostCalculatorService(store);
    const change = { recordChange: jest.fn() } as unknown as StoreChangeService;
    tasks = new OrderTasksService(store);
    orders = new OrdersService(
      orderRepo,
      customerRepo,
      productRepo,
      tasks,
      new PrintJobsService(store, tasks),
      calculator,
      store,
    );
    quotes = new QuotesService(
      quoteRepo,
      customerRepo,
      orders,
      productRepo,
      store,
      change,
    );
    sales = new SalesService(
      retailRepo,
      orderRepo,
      productRepo,
      calculator,
      fairRepo,
      store,
    );
    fairs = new FairsService(
      fairRepo,
      retailRepo,
      new TreasuryExpenseRepository(store),
      productRepo,
      sales,
      store,
    );
    const pricing = new ProductPricingService(calculator, store);
    products = new ProductsService(
      store,
      productRepo,
      pricing,
      new PricingSyncService(
        store,
        productRepo,
        orderRepo,
        quoteRepo,
        pricing,
        change,
      ),
      change,
      calculator,
      { schedule: jest.fn(), scheduleUrls: jest.fn() } as never,
    );
  });

  it('pide el talle y cobra el precio de lo elegido', () => {
    expect(() => create([line()])).toThrow(
      'Línea 1: elegí talle de «Remera Messi»',
    );
    const order = create([line('m'), line('xl')]);
    expect(order.items.map((item) => item.unitPrice)).toEqual([20000, 23000]);
    expect(order.items[1].characteristics).toEqual([
      { characteristicId: 'talle', optionId: 'xl', name: 'Talle', label: 'XL' },
    ]);
    expect(orders.getOverview(order.id).priceNotices).toEqual([]);
  });

  it('reserva y entrega de la celda del talle', () => {
    const order = create([line('xl'), line('m', { quantity: 2 })]);
    prepare(order.id);
    expect(available()).toEqual([1, 0]);
    orders.deliverAll(order.id);
    expect(product().variantStock).toEqual([cell('m', 1)]);
    expect(product().stock).toBe(1);
    expect(store.getOrderById(order.id)!.status).toBe(OrderStatus.ENTREGADO);
  });

  it('entrega parcial valida la celda y no toca otra', () => {
    const order = create([line('xl')]);
    prepare(order.id);
    product().variantStock = [cell('m', 4)];
    expect(() =>
      orders.deliver(order.id, [{ orderItemIndex: 0, quantity: 1 }]),
    ).toThrow('Stock físico inconsistente para "Remera Messi · XL"');
    expect(product().stock).toBe(4);
  });

  it('cancelar libera la reserva del talle y reabrir conserva la elección', () => {
    const order = create([line('xl')]);
    prepare(order.id);
    expect(available()).toEqual([3, 0]);
    orders.updateStatus(order.id, OrderStatus.CANCELADO);
    expect(available()).toEqual([3, 1]);
    orders.updateStatus(order.id, OrderStatus.PENDIENTE);
    expect(
      store.getOrderById(order.id)!.items[0].characteristics![0].label,
    ).toBe('XL');
  });

  it('al editar, cada talle conserva sus contadores', () => {
    const order = create([line('m'), line('xl')]);
    order.items[1].producedQuantity = 1;
    const updated = orders.update(order.id, {
      items: [line('xl'), line('m', { quantity: 2 })],
    });
    expect(updated.items.map((item) => item.producedQuantity)).toEqual([1, 0]);
  });

  it('conserva una línea guardada sin elección, pero no una nueva', () => {
    const stored = product().characteristics;
    product().characteristics = undefined;
    const order = create([line(undefined, { unitPrice: 20000 })]);
    product().characteristics = stored;
    const old = line(undefined, { unitPrice: 20000, quantity: 2 });
    expect(
      orders.update(order.id, { items: [old] }).items[0].characteristics,
    ).toBeUndefined();
    expect(() => orders.update(order.id, { items: [old, old] })).toThrow(
      /elegí talle/,
    );
  });

  it('descuenta el insumo del talle, una sola vez', () => {
    const order = create([line('xl', { quantity: 3 })]);
    const job = productionJob(order.id);
    expect(job.productName).toBe('Hacer 2 Remera Messi · XL');
    job.status = PrintJobStatus.TERMINADO;
    tasks.consumeStockOnce(job);
    expect([stockOf('sup-m'), stockOf('sup-xl')]).toEqual([10, 8]);
  });

  describe('insumo «todos los talles» o «solo» uno', () => {
    const recipe = () => (store.products[0] as ProductEstampado).supplies;

    beforeEach(() => {
      store.products[0].variantPrices = undefined;
      store.getSupplyById('sup-xl')!.unitPrice = 400;
    });

    it('cada talle toma el costo y el precio de su insumo', () => {
      // Insumo a valor × 2: 300 más de costo son 600 más de precio (§16.3).
      expect(products.findOne('prod-1').supplyPricing).toEqual([
        { options: talle('xl'), cost: 300, price: 600 },
      ]);
      const order = create([line('m'), line('xl')]);
      expect(order.items.map((item) => item.unitPrice)).toEqual([20000, 20600]);
      const cost = (size: string) =>
        sales.resolveItemUnitCost({
          productId: 'prod-1',
          productName: 'Remera Messi',
          characteristics: chosen(size),
          quantity: 1,
          unitPrice: 0,
        } as never);
      expect([cost('m'), cost('xl')]).toEqual([100, 400]);
      expect(orders.getOverview(order.id).priceNotices).toEqual([]);
    });

    it('con precio fijo cambia solo el costo y «Otros precios» manda', () => {
      store.products[0].suggestedPrice = 20000;
      expect(products.findOne('prod-1').supplyPricing).toEqual([
        { options: talle('xl'), cost: 300, price: 0 },
      ]);
      store.products[0].suggestedPrice = null;
      store.products[0].variantPrices = shirt().variantPrices;
      expect(create([line('xl')]).items[0].unitPrice).toBe(23000);
    });

    it('si falta el insumo de un talle usa el costo del de la receta', () => {
      store.supplies.splice(
        store.supplies.findIndex((item) => item.id === 'sup-xl'),
        1,
      );
      expect(products.findOne('prod-1').supplyPricing).toEqual([]);
    });

    it('«solo» un talle descuenta siempre ese y no cambia el precio', () => {
      products.update('prod-1', {
        supplies: [{ ...recipe()[0], fixed: true }],
      });
      expect(recipe()[0].fixed).toBe(true);
      expect(products.findOne('prod-1').supplyPricing).toEqual([]);
      store.products[0].variantStock = [];
      store.products[0].stock = 0;
      const order = create([
        line('xl', {
          estampadoSupplies: [
            { id: 'l1', supplyId: 'sup-m', quantity: 1, fixed: true },
          ],
        }),
      ]);
      const job = productionJob(order.id);
      job.status = PrintJobStatus.TERMINADO;
      tasks.consumeStockOnce(job);
      expect([stockOf('sup-m'), stockOf('sup-xl')]).toEqual([9, 10]);
    });
  });

  it('sin el insumo del talle queda como faltante y no descuenta otro', () => {
    store.supplies.splice(1, 1);
    const order = create([line('xl', { quantity: 2 })]);
    const job = productionJob(order.id);
    expect(job.status).toBe(PrintJobStatus.BLOQUEADO);
    expect(tasks.describeSupplyShortages(job).missing[0].label).toBe(
      'Remera lisa · XL · 1 u',
    );
    job.status = PrintJobStatus.TERMINADO;
    expect(tasks.consumeStockOnce(job)).toEqual([
      'Remera lisa · XL · 1 u: no está cargado, no se descontó',
    ]);
    expect(stockOf('sup-m')).toBe(10);
  });

  it('el mostrador mueve la celda y respeta las reservas', () => {
    const order = create([line('xl')]);
    prepare(order.id);
    const item = (size: string, quantity: number) => ({
      productId: 'prod-1',
      quantity,
      unitPrice: 0,
      characteristics: chosen(size),
    });
    expect(() => sales.createRetail({ items: [item('xl', 1)] })).toThrow(
      'Stock insuficiente de Remera Messi · XL: hay 0 disponibles',
    );
    const sale = sales.createRetail({ items: [item('m', 2)] });
    expect(sale.total).toBe(40000);
    expect(product().variantStock).toEqual([cell('m', 1), cell('xl', 1)]);
    sales.updateRetail(sale.id, { items: [item('m', 1)] });
    expect(product().variantStock).toEqual([cell('m', 2), cell('xl', 1)]);
    sales.removeRetail(sale.id);
    expect(product().stock).toBe(4);
  });

  it('la feria guarda lo elegido y descuenta esa celda', () => {
    const planned = fairs.create({ name: 'Plaza', date: '2026-11-17' });
    fairs.open(planned.id, { openingFloat: 0 });
    sales.createRetail({
      fairId: planned.id,
      items: [
        {
          productId: 'prod-1',
          quantity: 1,
          unitPrice: 0,
          characteristics: chosen('xl'),
        },
      ],
    });
    expect(product().variantStock).toEqual([cell('m', 3)]);
    expect(fairs.detail(planned.id).sales[0].items[0]).toMatchObject({
      name: 'Remera Messi · XL',
      unitPrice: 23000,
    });
  });

  it('el presupuesto pasa a pedido con lo elegido y su precio', () => {
    const quote = quotes.create({
      customerId: 'cust-1',
      items: [line('xl')],
      status: QuoteStatus.ENVIADO,
    });
    const accepted = quotes.updateStatus(quote.id, QuoteStatus.ACEPTADO);
    const order = store.getOrderById(accepted.orderId!)!;
    expect(order.items[0]).toMatchObject({
      unitPrice: 23000,
      characteristics: [{ label: 'XL' }],
    });
  });

  it('guarda el producto con su stock por opción y valida las piezas', () => {
    const saved = products.update('prod-1', {
      variantStock: [cell('m', 5)],
      stock: 99,
    });
    expect(saved.stock).toBe(5);
    expect(saved.variantAvailability).toEqual([
      { options: talle('m'), physical: 5, reserved: 0, available: 5 },
      { options: talle('xl'), physical: 0, reserved: 0, available: 0 },
    ]);
    expect(() =>
      products.create({
        name: 'Combo',
        type: ProductType.COMBO,
        price: 1,
        cost: 1,
        categoryIds: ['cat-1'],
        components: [{ productId: 'prod-1', quantity: 1 }],
      }),
    ).toThrow(/no puede ser pieza/);
  });

  describe('varias líneas del mismo pedido comparten el stock', () => {
    const required = (orderId: string) =>
      store
        .getOrderById(orderId)!
        .items.map((item) => item.productionRequiredQuantity);
    const reserved = (orderId: string) =>
      store.getOrderById(orderId)!.items.map((item) => item.reservedQuantity);
    const produceTasks = (orderId: string) =>
      store.printJobs.filter(
        (job) =>
          job.orderId === orderId &&
          job.taskType === TaskType.PRODUCTION &&
          job.status !== PrintJobStatus.CANCELADO,
      );

    beforeEach(() => {
      product().variantStock = [cell('m', 2), cell('xl', 1)];
      product().stock = 3;
    });

    it('cada línea ve lo que dejaron las anteriores', () => {
      const order = create([
        line('m', { quantity: 5 }),
        line('m', { quantity: 4 }),
      ]);
      expect(required(order.id)).toEqual([3, 4]);
      expect(produceTasks(order.id).map((job) => job.quantity)).toEqual([3, 4]);
      expect(
        orders.getOverview(order.id).alerts!.map((alert) => alert.message),
      ).toEqual([
        'Remera Messi · M: stock parcial (2 de 5); faltan 3 por producir.',
        'Remera Messi · M: sin stock disponible; requiere producción (4 un.).',
      ]);
    });

    it('dos líneas de 2 con stock 2 dejan una tarea', () => {
      const order = create([
        line('m', { quantity: 2 }),
        line('m', { quantity: 2 }),
      ]);
      expect(required(order.id)).toEqual([0, 2]);
      expect(produceTasks(order.id)).toHaveLength(1);
    });

    it('una característica que no separa stock comparte la celda', () => {
      store.characteristics.push({
        id: 'tela',
        name: 'Tela',
        options: [
          { id: '201', label: 'Peinado 20.1' },
          { id: '241', label: 'Peinado 24.1' },
        ],
        forSupplies: true,
        forProducts: true,
        chosenOnSale: true,
        createdAt: NOW,
      });
      product().characteristics!.push({
        characteristicId: 'tela',
        optionIds: ['201', '241'],
        separatesStock: false,
      });
      const withFabric = (optionId: string) =>
        line('m', {
          quantity: 2,
          characteristics: [
            ...chosen('m'),
            ...([
              { characteristicId: 'tela', optionId },
            ] as SelectedCharacteristic[]),
          ],
        });
      const order = create([withFabric('201'), withFabric('241')]);
      expect(required(order.id)).toEqual([0, 2]);
    });

    it('un producto sin características tampoco cuenta doble', () => {
      product().characteristics = undefined;
      const order = create([
        line(undefined, { quantity: 2 }),
        line(undefined, { quantity: 2 }),
      ]);
      expect(required(order.id)).toEqual([0, 1]);
      prepare(order.id);
      expect(reserved(order.id)).toEqual([2, 1]);
    });

    it('la línea con elección toma antes que la vieja', () => {
      const stored = product().characteristics;
      product().characteristics = undefined;
      const order = create([line(undefined, { quantity: 3 })]);
      product().characteristics = stored;
      const updated = orders.update(order.id, {
        items: [line(undefined, { quantity: 3 }), line('m', { quantity: 2 })],
      });
      // La nueva toma las 2 M; la vieja, la XL que queda.
      expect(required(updated.id)).toEqual([2, 0]);
    });

    it('recalcular es estable y no quita lo reservado', () => {
      const order = create([
        line('m', { quantity: 5 }),
        line('m', { quantity: 4 }),
      ]);
      tasks.syncOrderTasks(store.getOrderById(order.id)!);
      tasks.syncOrderTasks(store.getOrderById(order.id)!);
      expect(required(order.id)).toEqual([3, 4]);
      expect(produceTasks(order.id)).toHaveLength(2);
      prepare(order.id);
      tasks.syncOrderTasks(store.getOrderById(order.id)!);
      expect(reserved(order.id)).toEqual([2, 0]);
      expect(required(order.id)).toEqual([3, 4]);
      expect(available()).toEqual([0, 1]);
      // Una línea nueva puesta antes no le saca la reserva a la que ya estaba.
      const saved = store.getOrderById(order.id)!;
      const fresh = line('m', { quantity: 1 });
      expect(
        allocateOrderStock(store, {
          ...saved,
          items: [fresh, ...saved.items],
        }),
      ).toEqual([0, 2, 0]);
    });

    it('preparación y entrega completa dejan el stock correcto', () => {
      const order = create([
        line('m', { quantity: 5 }),
        line('m', { quantity: 4 }),
      ]);
      prepare(order.id);
      const prepareJob = store.printJobs.find(
        (job) =>
          job.orderId === order.id && job.taskType === TaskType.PREPARE_ORDER,
      )!;
      prepareJob.status = PrintJobStatus.BLOQUEADO;
      expect(tasks.prepareReadinessFor(prepareJob)).toEqual({
        prepareReadiness: { canStart: true },
      });
      prepareJob.status = PrintJobStatus.EN_PROCESO;
      for (const job of produceTasks(order.id)) {
        job.status = PrintJobStatus.TERMINADO;
        tasks.afterStatusChange(job);
      }
      orders.deliver(order.id, [
        { orderItemIndex: 0, quantity: 5 },
        { orderItemIndex: 1, quantity: 4 },
      ]);
      expect(product().variantStock).toEqual([cell('xl', 1)]);
      expect(product().stock).toBe(1);
      expect(stockOf('sup-m')).toBe(3);
      expect(store.getOrderById(order.id)!.status).toBe(OrderStatus.ENTREGADO);
    });
  });
});
