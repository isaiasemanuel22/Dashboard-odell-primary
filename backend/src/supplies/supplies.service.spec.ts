import {
  BrandMaterialType,
  ProductType,
  SupplyCategory,
} from '../common/enums';
import { Characteristic, Product, Supply } from '../common/interfaces';
import { DEFAULT_COLOR_CATALOG } from '../store/default-colors.seed';
import { StoreService } from '../store/store.service';
import {
  CharacteristicRepository,
  SupplyRepository,
} from '../store/repositories';
import { MAX_SUPPLY_PRICE_HISTORY } from './supply-price-history.util';
import { SuppliesService } from './supplies.service';

describe('SuppliesService', () => {
  function createService(store: StoreService, unavailable: string[] = []) {
    return new SuppliesService(
      new SupplyRepository(store),
      store,
      { getUnitPriceForSupply: jest.fn() } as never,
      { recordChange: jest.fn() } as never,
      {
        notifySupplyAvailability: jest.fn(),
        blockTasksForDepletedSupply: jest.fn(() => false),
      } as never,
      { syncAllProductsAndOrders: jest.fn() } as never,
      { getReorder: jest.fn(), computeRows: jest.fn(() => []) } as never,
      new CharacteristicRepository(store),
      {
        isCollectionAvailable: (name: string) => !unavailable.includes(name),
      } as never,
      undefined,
    );
  }

  function seed(
    store: StoreService,
    supplies: Supply[],
    products: Product[] = [],
  ) {
    store.applyState({
      generalSettings: {
        machineProfiles: [],
        colors: [...DEFAULT_COLOR_CATALOG],
      } as never,
      products,
      categories: [],
      customers: [],
      orders: [],
      printJobs: [],
      retailSales: [],
      supplies,
      impresos: [],
      brands: [
        {
          id: 'br-1',
          name: 'Odell',
          materialTypes: [BrandMaterialType.FILAMENT],
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      quotes: [],
      treasuryExpenses: [],
      calendarEntries: [],
      fairs: [],
      suppliers: [],
      spools: [],
      supplyMovements: [],
      chatConversations: [],
      chatMessages: [],
    });
    for (const supply of supplies) {
      store.indexSupply(supply);
    }
    for (const product of products) {
      store.indexProduct(product);
    }
  }

  const colorId = DEFAULT_COLOR_CATALOG[0]?.id ?? 'color-1';

  const baseSupply = (overrides: Partial<Supply> = {}): Supply => ({
    id: 'sup-1',
    name: 'Vinilo',
    category: SupplyCategory.ESTAMPADO,
    unit: 'u',
    quantity: 10,
    minStock: 2,
    unitPrice: 1000,
    priceFromSettings: false,
    colorId,
    priceHistory: [{ at: '2026-01-01T00:00:00.000Z', unitPrice: 1000 }],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });

  it('registra historial al crear y al editar el precio', () => {
    const store = new StoreService();
    seed(store, []);
    const service = createService(store);

    const created = service.create({
      name: 'Vinilo mate',
      category: SupplyCategory.ESTAMPADO,
      unit: 'u',
      quantity: 1,
      minStock: 0,
      unitPrice: 20000,
      priceFromSettings: false,
      colorId,
    });

    expect(created.priceHistory).toEqual([
      expect.objectContaining({ unitPrice: 20000 }),
    ]);

    const updated = service.update(created.id, { unitPrice: 22000 });
    expect(updated.priceHistory).toHaveLength(2);
    expect(updated.priceHistory?.at(-1)?.unitPrice).toBe(22000);
  });

  it('registra historial en compra con precio nuevo', () => {
    const store = new StoreService();
    seed(store, [baseSupply()]);
    const service = createService(store);

    const saved = service.recordPurchase('sup-1', {
      quantityDelta: 2,
      unitPrice: 1200,
    });

    expect(saved.unitPrice).toBe(1200);
    expect(saved.quantity).toBe(12);
    expect(saved.priceHistory?.at(-1)?.unitPrice).toBe(1200);
  });

  it('recorta el historial a 50 entradas', () => {
    const store = new StoreService();
    const history = Array.from(
      { length: MAX_SUPPLY_PRICE_HISTORY },
      (_, i) => ({
        at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
        unitPrice: 1000 + i,
      }),
    );
    seed(store, [baseSupply({ priceHistory: history, unitPrice: 1049 })]);
    const service = createService(store);

    const updated = service.update('sup-1', { unitPrice: 2000 });
    expect(updated.priceHistory).toHaveLength(MAX_SUPPLY_PRICE_HISTORY);
    expect(updated.priceHistory?.[0].unitPrice).toBe(1001);
    expect(updated.priceHistory?.at(-1)?.unitPrice).toBe(2000);
  });

  it('lista cambios de precio en el período con productos afectados', () => {
    const now = Date.now();
    const store = new StoreService();
    const supply = baseSupply({
      unitPrice: 1500,
      priceHistory: [
        {
          at: new Date(now - 120 * 24 * 60 * 60 * 1000).toISOString(),
          unitPrice: 1000,
        },
        {
          at: new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString(),
          unitPrice: 1500,
        },
      ],
    });
    const product = {
      id: 'prod-e',
      name: 'Estampado',
      type: ProductType.ESTAMPADO,
      images: [],
      attachments: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
      price: 5000,
      cost: 2000,
      profit: 3000,
      categoryIds: [],
      size: 'A4',
      published: true,
      components: [],
      assemblyTimeHours: 0,
      includesPieces: false,
      workTimeHours: 1,
      prints: [],
      pressCycles: [],
      supplies: [{ id: 'es-1', supplyId: 'sup-1', quantity: 1 }],
    } as Product;

    seed(store, [supply], [product]);
    const service = createService(store);

    const rows = service.getPriceChanges(90);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      supplyId: 'sup-1',
      priceBefore: 1000,
      priceNow: 1500,
      affectedProducts: 1,
    });
    expect(rows[0].variationPercent).toBeCloseTo(50);
  });

  it('al dejar el stock en 0 pide bloquear las tareas que usan ese insumo', () => {
    const store = new StoreService();
    const orderTasks = {
      notifySupplyAvailability: jest.fn(),
      blockTasksForDepletedSupply: jest.fn(() => true),
    };
    const storeChange = { recordChange: jest.fn() };
    seed(store, [baseSupply({ quantity: 4 })]);
    const service = new SuppliesService(
      new SupplyRepository(store),
      store,
      { getUnitPriceForSupply: jest.fn() } as never,
      storeChange as never,
      orderTasks as never,
      { syncAllProductsAndOrders: jest.fn() } as never,
      { getReorder: jest.fn(), computeRows: jest.fn(() => []) } as never,
      new CharacteristicRepository(store),
      { isCollectionAvailable: () => true } as never,
      undefined,
    );

    service.update('sup-1', { quantity: 0 });

    expect(orderTasks.blockTasksForDepletedSupply).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sup-1', quantity: 0 }),
    );
    expect(orderTasks.notifySupplyAvailability).not.toHaveBeenCalled();
    expect(storeChange.recordChange).toHaveBeenCalledWith(
      expect.objectContaining({ collections: ['printJobs'] }),
    );
  });

  it('excluye variación 0 en price-changes', () => {
    const now = Date.now();
    const store = new StoreService();
    seed(store, [
      baseSupply({
        unitPrice: 1000,
        priceHistory: [
          {
            at: new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString(),
            unitPrice: 1000,
          },
        ],
      }),
    ]);
    const service = createService(store);
    expect(service.getPriceChanges(90)).toEqual([]);
  });

  describe('opción nueva en los productos (§31)', () => {
    const talle: Characteristic = {
      id: 'chr-1',
      name: 'Talle',
      options: [
        { id: 'opt-s', label: 'S' },
        { id: 'opt-m', label: 'M' },
        { id: 'opt-l', label: 'L' },
        { id: 'opt-xl', label: 'XL' },
      ],
      forSupplies: true,
      forProducts: true,
      chosenOnSale: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const size = (optionId: string) => [
      { characteristicId: 'chr-1', optionId },
    ];
    const remera = (id: string, optionId: string) =>
      baseSupply({
        id,
        name: 'Remera lisa',
        unit: 'u',
        characteristics: size(optionId),
      });
    const otherColor = DEFAULT_COLOR_CATALOG[1].id;
    const newSupply = {
      name: 'Remera lisa',
      category: SupplyCategory.ESTAMPADO,
      unit: 'u',
      quantity: 4,
      minStock: 0,
      unitPrice: 3000,
      priceFromSettings: false,
      colorId,
    };
    const product = (overrides: Record<string, unknown> = {}) =>
      ({
        id: 'prod-1',
        name: 'Remera Messi',
        type: ProductType.ESTAMPADO,
        updatedAt: '2026-01-01T00:00:00.000Z',
        components: [],
        includesPieces: false,
        supplies: [{ id: 'l1', supplyId: 'sup-s', quantity: 1 }],
        characteristics: [
          {
            characteristicId: 'chr-1',
            optionIds: ['opt-s', 'opt-m'],
            separatesStock: true,
            allOptions: true,
          },
          {
            characteristicId: 'color',
            optionIds: [colorId],
            separatesStock: true,
            allOptions: true,
          },
        ],
        stock: 3,
        variantStock: [
          {
            options: [
              { characteristicId: 'chr-1', optionId: 'opt-s' },
              { characteristicId: 'color', optionId: colorId },
            ],
            quantity: 3,
          },
        ],
        ...overrides,
      }) as unknown as Product;

    function setup(products: Product[]) {
      const store = new StoreService();
      seed(
        store,
        [remera('sup-s', 'opt-s'), remera('sup-m', 'opt-m')],
        products,
      );
      store.characteristics = [talle];
      return { store, service: createService(store) };
    }
    const options = (store: StoreService, index = 0) =>
      store.products[index].characteristics!.map((item) => item.optionIds);

    it('suma talle y color nuevos sin tocar el stock', () => {
      const { store, service } = setup([product()]);
      service.create({
        ...newSupply,
        colorId: otherColor,
        characteristics: size('opt-xl'),
      });
      expect(options(store)).toEqual([
        ['opt-s', 'opt-m', 'opt-xl'],
        [colorId, otherColor],
      ]);
      expect(store.getProductById('prod-1')).toBe(store.products[0]);
      expect(store.products[0].stock).toBe(3);
      expect(store.products[0].variantStock).toEqual(product().variantStock);
    });

    it('no suma sin allOptions, en combos ni si la receta usa otra cosa', () => {
      const fixed = product({
        characteristics: [
          {
            characteristicId: 'chr-1',
            optionIds: ['opt-s'],
            separatesStock: true,
            allOptions: false,
          },
        ],
      });
      const combo = product({ id: 'prod-2', type: ProductType.COMBO });
      const other = product({
        id: 'prod-3',
        supplies: [{ id: 'l1', supplyId: 'otro', quantity: 1 }],
      });
      const { store, service } = setup([fixed, combo, other]);
      service.create({ ...newSupply, characteristics: size('opt-xl') });
      expect(store.products).toEqual([fixed, combo, other]);
    });

    it('«Cargar varios» suma cada opción una sola vez', () => {
      const { store, service } = setup([product()]);
      const { quantity: _quantity, ...base } = newSupply;
      service.createBatch(base, [
        { quantity: 1, characteristics: size('opt-l') },
        { quantity: 2, characteristics: size('opt-xl') },
      ]);
      expect(options(store)[0]).toEqual(['opt-s', 'opt-m', 'opt-l', 'opt-xl']);
    });

    it('al editar un insumo suma la opción que no había; borrar no saca', () => {
      const { store, service } = setup([product()]);
      service.update('sup-m', { characteristics: size('opt-l') });
      expect(options(store)[0]).toEqual(['opt-s', 'opt-m', 'opt-l']);
      service.remove('sup-m');
      expect(options(store)[0]).toEqual(['opt-s', 'opt-m', 'opt-l']);
    });
  });

  describe('remove', () => {
    it('elimina un insumo sin vínculos', () => {
      const store = new StoreService();
      seed(store, [baseSupply()]);
      const service = createService(store);
      service.remove('sup-1');
      expect(store.supplies).toHaveLength(0);
    });

    it('rechaza si tiene bobinas abiertas', () => {
      const store = new StoreService();
      seed(store, [baseSupply()]);
      store.spools.push({
        id: 'spl-1',
        code: 'B-01',
        supplyId: 'sup-1',
        initialGrams: 1000,
        remainingGrams: 800,
        location: 'stock' as never,
        openedAt: '2026-01-01T00:00:00.000Z',
        finishedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      const service = createService(store);
      expect(() => service.remove('sup-1')).toThrow(/bobinas abiertas/);
      expect(store.supplies).toHaveLength(1);
    });

    it('rechaza si tiene compras en tesorería', () => {
      const store = new StoreService();
      seed(store, [baseSupply()]);
      store.treasuryExpenses.push({
        id: 'tre-1',
        category: 'supply_purchase' as never,
        referenceId: 'sup-1',
        amount: 1000,
      } as never);
      const service = createService(store);
      expect(() => service.remove('sup-1')).toThrow(/Tesorería/);
    });

    it('rechaza si algún producto lo usa', () => {
      const store = new StoreService();
      const product = {
        id: 'prod-1',
        name: 'Taza',
        type: ProductType.ESTAMPADO,
        images: [],
        attachments: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
        price: 5000,
        cost: 2000,
        profit: 3000,
        categoryIds: [],
        size: 'A4',
        published: true,
        components: [],
        assemblyTimeHours: 0,
        includesPieces: false,
        workTimeHours: 1,
        prints: [],
        pressCycles: [],
        supplies: [{ id: 'es-1', supplyId: 'sup-1', quantity: 1 }],
      } as Product;
      seed(store, [baseSupply()], [product]);
      const service = createService(store);
      expect(() => service.remove('sup-1')).toThrow(/lo usan 1 producto/);
    });
  });

  describe('características', () => {
    const talle: Characteristic = {
      id: 'chr-1',
      name: 'Talle',
      options: [
        { id: 'opt-s', label: 'S' },
        { id: 'opt-m', label: 'M' },
      ],
      forSupplies: true,
      forProducts: false,
      chosenOnSale: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const tela: Characteristic = {
      ...talle,
      id: 'chr-2',
      name: 'Tela',
      options: [{ id: 'opt-a', label: 'Algodón' }],
    };
    const value = (characteristicId: string, optionId: string) => ({
      characteristicId,
      optionId,
    });
    const base = {
      name: 'Remera lisa',
      category: SupplyCategory.ESTAMPADO,
      unit: 'u',
      minStock: 0,
      unitPrice: 3000,
      priceFromSettings: false,
      colorId,
    };

    function setup(supplies: Supply[] = [], unavailable: string[] = []) {
      const store = new StoreService();
      seed(store, supplies);
      store.characteristics = [talle, tela];
      return { store, service: createService(store, unavailable) };
    }

    it('guarda al crear y calcula la etiqueta en el orden de la colección', () => {
      const { store, service } = setup();
      const created = service.create({
        ...base,
        quantity: 1,
        characteristics: [value('chr-2', 'opt-a'), value('chr-1', 'opt-m')],
      });
      expect(created.characteristics).toHaveLength(2);
      expect(service.present(created).characteristicsLabel).toBe('M · Algodón');
      expect(store.supplies[0].characteristicsLabel).toBeUndefined();

      talle.options[1].label = 'Mediano';
      expect(service.present(created).characteristicsLabel).toBe(
        'Mediano · Algodón',
      );
      talle.options[1].label = 'M';
    });

    it('editar sin mandarlas las conserva y [] las quita', () => {
      const { store, service } = setup([
        baseSupply({ characteristics: [value('chr-1', 'opt-s')] }),
      ]);
      expect(service.update('sup-1', { minStock: 5 }).characteristics).toEqual([
        value('chr-1', 'opt-s'),
      ]);
      expect(
        service.update('sup-1', { characteristics: undefined, quantity: 3 })
          .characteristics,
      ).toEqual([value('chr-1', 'opt-s')]);
      service.update('sup-1', { characteristics: [] });
      expect(store.supplies[0].characteristics).toBeUndefined();
    });

    it('editar sin mandarlas no revalida las guardadas', () => {
      const { service } = setup([
        baseSupply({ characteristics: [value('chr-9', 'x')] }),
      ]);
      expect(() => service.update('sup-1', { minStock: 1 })).not.toThrow();
    });

    it.each([
      [[value('chr-9', 'opt-s')], /no existe/],
      [[value('chr-1', 'opt-x')], /no existe/],
      [[value('chr-1', 'opt-s'), value('chr-1', 'opt-m')], /una sola opción/],
    ])('rechaza características inválidas %#', (characteristics, message) => {
      const { store, service } = setup([baseSupply()]);
      expect(() =>
        service.create({ ...base, quantity: 1, characteristics }),
      ).toThrow(message);
      expect(() => service.update('sup-1', { characteristics })).toThrow(
        message,
      );
      expect(store.supplies).toHaveLength(1);
      expect(store.supplies[0].characteristics).toBeUndefined();
    });

    it('rechaza una característica que no es de insumos', () => {
      const { store, service } = setup();
      store.characteristics = [{ ...talle, forSupplies: false }];
      expect(() =>
        service.create({
          ...base,
          quantity: 1,
          characteristics: [value('chr-1', 'opt-s')],
        }),
      ).toThrow(/no se usa en insumos/);
    });

    it('carga varios', () => {
      const { store, service } = setup();
      const created = service.createBatch(base, [
        { quantity: 2, characteristics: [value('chr-1', 'opt-s')] },
        { quantity: 4, characteristics: [value('chr-1', 'opt-m')] },
      ]);
      expect(created.map((item) => item.quantity)).toEqual([2, 4]);
      expect(new Set(store.supplies.map((item) => item.id)).size).toBe(2);
      expect(created[0].priceHistory).toHaveLength(1);
    });

    it('carga varios: si uno falla no crea ninguno', () => {
      const { store, service } = setup();
      const ok = { quantity: 1, characteristics: [value('chr-1', 'opt-s')] };
      expect(() =>
        service.createBatch(base, [
          ok,
          { quantity: 1, characteristics: [value('chr-1', 'opt-x')] },
        ]),
      ).toThrow(/no existe/);
      expect(() => service.createBatch(base, [ok, { ...ok }])).toThrow(
        /mismas características/,
      );
      expect(() =>
        service.createBatch(base, [
          ok,
          { quantity: -1, characteristics: [value('chr-1', 'opt-m')] },
        ]),
      ).toThrow(/negativa/);
      expect(store.supplies).toHaveLength(0);
    });

    it('sin la columna en la base no deja crear ni editar', () => {
      const { service } = setup([baseSupply()], ['supplies']);
      expect(() => service.create({ ...base, quantity: 1 })).toThrow(
        /actualizar la base/,
      );
      expect(() => service.createBatch(base, [])).toThrow(/actualizar la base/);
      expect(() => service.update('sup-1', { minStock: 1 })).toThrow(
        /actualizar la base/,
      );
    });

    it('nombra al insumo con sus características al no poder borrarlo', () => {
      const { store, service } = setup([
        baseSupply({ characteristics: [value('chr-1', 'opt-s')] }),
      ]);
      store.treasuryExpenses.push({
        category: 'supply_purchase' as never,
        referenceId: 'sup-1',
      } as never);
      expect(() => service.remove('sup-1')).toThrow(/«Vinilo · S»/);
    });
  });
});
