import { BadRequestException, Logger } from '@nestjs/common';
import { ADMIN_ONLY_KEY } from '../auth/admin-only.decorator';
import { ProductType } from '../common/enums';
import { Product } from '../common/interfaces';
import { PricingSyncService } from '../pricing/pricing-sync.service';
import { ProductPricingService } from '../products/product-pricing.service';
import { ProductsService } from '../products/products.service';
import { CostCalculatorService } from '../settings/cost-calculator.service';
import {
  OrderRepository,
  ProductRepository,
  QuoteRepository,
  TiendanubeCategoryLinkRepository,
  TiendanubeLinkRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import { createSeedState } from '../store/store.seed';
import { StoreService } from '../store/store.service';
import { comparePrices } from './price-comparison.util';
import { htmlToText, toImportedProduct } from './store-product.util';
import { TiendanubeImportService } from './tiendanube-import.service';
import type {
  TiendanubeCategory,
  TiendanubeProduct,
} from './tiendanube.client';
import { TiendanubeController } from './tiendanube.controller';

function item(
  id: number,
  name: string,
  extra: Partial<TiendanubeProduct> = {},
): TiendanubeProduct {
  return {
    id,
    name: { es: name },
    published: true,
    variants: [{ id: id * 10, price: '1000.00', stock: 3 }],
    ...extra,
  };
}

const own = (id: string, name: string): Product =>
  ({
    id,
    name,
    type: ProductType.FDM,
    images: [],
    attachments: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    price: 500,
    cost: 100,
    profit: 400,
    categoryIds: [],
    size: '',
    published: true,
    components: [],
    assemblyTimeHours: 0,
    grams: 10,
    printTimeHours: 1,
    workTimeHours: 0,
    stock: 7,
  }) as unknown as Product;

function setup(products: Product[] = [], ready = true) {
  const store = new StoreService();
  store.applyState({
    ...createSeedState(),
    products,
    orders: [],
    quotes: [],
    tiendanubeLinks: [],
    categories: [],
    tiendanubeCategoryLinks: [],
  });
  const calculator = new CostCalculatorService(store);
  const pricing = new ProductPricingService(calculator, store);
  const repository = new ProductRepository(store);
  const storeChange = { recordChange: jest.fn() };
  const pricingSync = new PricingSyncService(
    store,
    repository,
    new OrderRepository(store),
    new QuoteRepository(store),
    pricing,
    storeChange as never,
  );
  const service = new ProductsService(
    store,
    repository,
    pricing,
    pricingSync,
    storeChange as never,
    calculator,
    { schedule: jest.fn(), scheduleUrls: jest.fn() } as never,
  );
  const persistence = {
    isCollectionAvailable: jest.fn(() => ready),
    persistAndConfirm: jest.fn().mockResolvedValue(true),
  };
  const links = new TiendanubeLinkRepository(store);
  const importer = new TiendanubeImportService(
    store,
    links,
    new TiendanubeCategoryLinkRepository(store),
    service,
    persistence as unknown as StorePersistenceService,
  );
  const run = (
    list: TiendanubeProduct[],
    categories: TiendanubeCategory[] = [],
  ) => importer.import(() => Promise.resolve({ products: list, categories }));
  const preview = (
    list: TiendanubeProduct[],
    categories: TiendanubeCategory[] = [],
  ) => importer.preview({ products: list, categories });
  return {
    store,
    service,
    pricingSync,
    persistence,
    storeChange,
    importer,
    links,
    run,
    preview,
  };
}

describe('Importar de Tiendanube (§29.6)', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('pasa la descripción a texto plano', () => {
    expect(
      htmlToText(
        '<h3>T&iacute;tulo</h3>\n<p>Uno&nbsp;<strong>dos</strong> &ndash; &#233;</p><ul><li>A</li><li>B</li></ul>',
      ),
    ).toBe('Título\nUno dos – é\n\n- A\n- B');
  });

  it('convierte los campos y el tipo', () => {
    const data = toImportedProduct(
      item(1, 'Cuadro Luna', {
        description: { es: `<p>${'x'.repeat(2500)}</p>` },
        images: [
          { src: 'https://a/2.jpg', position: 2 },
          { src: 'http://a/no.jpg', position: 3 },
          { src: 'https://a/1.jpg', position: 1 },
        ],
        categories: [
          { name: { es: 'decoracion' } },
          { name: { es: 'Gaming' } },
          { name: { es: 'Nueva' } },
        ],
        variants: [
          { id: 1, price: '900', promotional_price: '750', stock: null },
        ],
      }),
      ['c1'],
    );
    expect(data).toMatchObject({
      type: ProductType.ESTAMPADO,
      categoryIds: ['c1'],
      images: ['https://a/1.jpg', 'https://a/2.jpg'],
      price: 750,
      stock: 0,
      published: true,
    });
    expect(data.description).toHaveLength(2000);
    expect(toImportedProduct(item(2, 'Mate')).type).toBe(ProductType.FDM);
    expect(
      toImportedProduct(
        item(3, 'Azul', { categories: [{ name: { es: 'Remeras' } }] }),
      ).type,
    ).toBe(ProductType.ESTAMPADO);
  });

  it('crea con precio fijo y costo 0; ocultos y sin precio sin publicar', async () => {
    const { run, service, store } = setup();
    const result = await run([
      item(1, 'Mate'),
      item(2, 'Oculto', { published: false }),
      item(3, 'Gratis', { variants: [{ id: 30, price: null, stock: -2 }] }),
      item(4, 'Remera negra'),
    ]);
    expect(result.created).toHaveLength(4);
    const [mate, hidden, free, shirt] = result.created.map((created) =>
      service.findOne(created.productId),
    );
    expect(mate).toMatchObject({
      price: 1000,
      suggestedPrice: 1000,
      cost: 0,
      stock: 3,
      published: true,
      costPending: true,
      categoryIds: [],
    });
    expect(hidden.published).toBe(false);
    expect(free).toMatchObject({ price: 0, published: false, stock: 0 });
    expect(shirt).toMatchObject({
      type: ProductType.ESTAMPADO,
      cost: 0,
      costPending: true,
    });
    expect(store.tiendanubeLinks[0]).toMatchObject({
      id: '1',
      variantId: '10',
      imported: true,
    });
  });

  it('empareja por nombre y por los pares sin tocar el producto', async () => {
    const products = [
      own('prod-1', 'Dragon articulado'),
      own('prod-2', 'Tetriz Balancin Eco'),
      own('prod-3', 'Cubo Infinito'),
      own('prod-4', 'Lámpara'),
    ];
    const before = JSON.stringify(products);
    const list = [
      item(1, 'Articulado Dragon'),
      item(2, 'Balance Tetris'),
      item(3, 'Fidget Infinito'),
      item(4, 'LAMPARA', {
        variants: [
          { id: 1, price: '1' },
          { id: 2, price: '2' },
        ],
      }),
    ];
    const { run, preview, service, store } = setup(products);
    expect(preview(list).toLink).toHaveLength(4);
    const result = await run(list);
    expect(result.linked.map((l) => l.productId)).toEqual([
      'prod-1',
      'prod-2',
      'prod-3',
      'prod-4',
    ]);
    expect(result.created).toHaveLength(0);
    expect(JSON.stringify(store.products)).toBe(before);
    expect(store.tiendanubeLinks[3]).toMatchObject({
      variantId: null,
      imported: false,
    });
    expect(service.findOne('prod-1').costPending).toBeUndefined();
    expect(
      comparePrices(store.products, list, 'es', store.tiendanubeLinks).summary,
    ).toMatchObject({ matched: 4, onlyInOdell: 0, onlyInStore: 0 });
  });

  it('el vínculo manda aunque cambie el nombre', () => {
    const { summary } = comparePrices(
      [own('prod-1', 'Otro nombre')],
      [item(1, 'Mate')],
      'es',
      [{ id: '1', productId: 'prod-1' }],
    );
    expect(summary).toMatchObject({ matched: 1, onlyInStore: 0 });
  });

  it('saltea variantes que no se entienden, ambiguos y sin nombre', async () => {
    const { run, preview: previewOf, store } = setup([own('prod-1', 'Año')]);
    const list = [
      item(1, 'Talles', {
        variants: [
          { id: 1, price: '1' },
          { id: 2, price: '2' },
        ],
      }),
      item(2, 'Vaso'),
      item(3, 'VASO'),
      item(4, 'Ano'),
      item(5, ''),
    ];
    const preview = previewOf(list);
    expect(preview.missing).toEqual([]);
    expect(preview.notImportable.map((n) => n.storeProductId)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    const result = await run(list);
    expect(result.skipped.map((s) => s.reason)).toEqual([
      'variants',
      'ambiguous',
      'ambiguous',
      'ambiguous',
      'error',
    ]);
    expect(store.products).toHaveLength(1);
  });

  it('trae los talles y colores como un solo producto', async () => {
    const { run, preview, service, store, persistence } = setup();
    const list = [
      item(1, 'Remera Messi', {
        attributes: [{ es: 'Talle' }, { es: 'Color' }],
        variants: ['S', 'XL'].flatMap((size, i) =>
          ['Blanco', 'Negro'].map((color, j) => ({
            id: i * 2 + j + 1,
            price: size === 'XL' ? '25000' : '23000',
            promotional_price: size === 'XL' ? '23000' : '20000',
            stock: null,
            values: [{ es: size }, { es: color }],
          })),
        ),
      }),
    ];
    const before = preview(list);
    expect(before.missing).toEqual([
      {
        storeProductId: 1,
        name: 'Remera Messi',
        detail: 'Talle: S, XL · Color: Blanco, Negro',
      },
    ]);
    expect(before.optionsToAdd).toEqual(['Talle: S', 'Talle: XL']);
    expect(store.characteristics).toEqual([]);

    const result = await run(list);
    expect(result.optionsAdded).toEqual(before.optionsToAdd);
    expect(persistence.persistAndConfirm).toHaveBeenCalledWith(
      expect.arrayContaining(['settings', 'characteristics', 'products']),
    );
    const [size] = store.characteristics;
    expect(service.findOne(result.created[0].productId)).toMatchObject({
      type: ProductType.ESTAMPADO,
      price: 20000,
      stock: 0,
      published: true,
      costPending: true,
      characteristics: [
        { characteristicId: size.id, separatesStock: true },
        { characteristicId: 'color', separatesStock: true },
      ],
      variantPrices: [
        {
          price: 23000,
          options: [
            { characteristicId: size.id, optionIds: [size.options[1].id] },
          ],
        },
      ],
    });
    expect((await run(list)).created).toEqual([]);
    expect(preview(list).missing).toEqual([]);
  });

  it('lo borrado no vuelve, ni su vínculo pasa a un id reusado', async () => {
    const { run, preview, service, store } = setup();
    const list = [item(1, 'Mate')];
    const { created } = await run(list);
    service.remove(created[0].productId);
    expect(store.tiendanubeLinks).toEqual([
      expect.objectContaining({ id: '1', productId: null }),
    ]);
    store.products.push(own(created[0].productId, 'Nuevo'));
    expect(service.findOne(created[0].productId).costPending).toBeUndefined();
    expect(preview(list)).toEqual({
      missing: [],
      toLink: [],
      notImportable: [],
      categoriesToCopy: [],
      toCategorize: [],
      optionsToAdd: [],
    });
    expect((await run(list)).skipped).toEqual([
      expect.objectContaining({ reason: 'deleted' }),
    ]);
  });

  it('repetir o pedir dos veces a la vez no duplica', async () => {
    const { run, store } = setup();
    const list = [item(1, 'Mate')];
    const [a, b] = await Promise.all([run(list), run(list)]);
    expect(a).toBe(b);
    await expect(run(list)).resolves.toMatchObject({
      created: [],
      linked: [],
      skipped: [],
    });
    expect(store.products).toHaveLength(1);
  });

  it('el fallo de un producto no frena a los demás', async () => {
    const { run, service, store } = setup();
    const create = service.createImported.bind(service);
    jest.spyOn(service, 'createImported').mockImplementation((data) => {
      if (data.name === 'Roto') throw new Error('boom');
      return create(data);
    });
    const result = await run([item(1, 'Roto'), item(2, 'Mate')]);
    expect(result.created).toHaveLength(1);
    expect(result.skipped).toEqual([
      expect.objectContaining({ storeProductId: 1, reason: 'error' }),
    ]);
    expect(store.tiendanubeLinks).toHaveLength(1);
  });

  it('avisa si no se pudo guardar', async () => {
    const { run, persistence } = setup();
    persistence.persistAndConfirm.mockResolvedValue(false);
    await expect(run([item(1, 'Mate')])).rejects.toThrow(/no se pudieron/);
  });

  it('sin la tabla de vínculos no crea nada', async () => {
    const { run, store } = setup([], false);
    await expect(run([item(1, 'Mate')])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(store.products).toHaveLength(0);
  });

  it('el precio traído no lo pisan «Actualizar precios» ni el recálculo', async () => {
    const { run, service, pricingSync } = setup();
    const { created } = await run([item(1, 'Mate'), item(2, 'Remera')]);
    const bulk = { percent: 10, roundTo: 0 as const, scope: 'all' as const };
    expect(service.previewBulkPrice(bulk).count).toBe(0);
    pricingSync.syncAllProductsAndOrders('settings', { updatePrices: true });
    for (const { productId } of created) {
      expect(service.findOne(productId)).toMatchObject({
        price: 1000,
        costPending: true,
      });
    }
  });

  it('solo un admin puede importar', () => {
    const handler = Object.getOwnPropertyDescriptor(
      TiendanubeController.prototype,
      'importProducts',
    )?.value as () => unknown;
    expect(Reflect.getMetadata(ADMIN_ONLY_KEY, handler)).toBe(true);
  });
});

describe('Categorías de Tiendanube (§29.6)', () => {
  const cat = (id: number, name: string, parent = 0): TiendanubeCategory => ({
    id,
    name: { es: name },
    parent,
  });
  const storeCategories = [
    cat(1, 'Deco'),
    cat(2, 'Decoracion'),
    cat(3, 'Herramientas'),
    cat(4, 'Cutie Desing', 5),
    cat(5, 'colaboraciónes'),
    cat(6, 'Gaming'),
    cat(7, 'Moda'),
    cat(8, 'juguetes'),
  ];
  const inCategories = (...ids: number[]) => ({
    categories: storeCategories.filter((c) => ids.includes(c.id!)),
  });
  const list = [
    item(1, 'Mate', inCategories(1, 2, 3, 4)),
    item(2, 'Pez diablo'),
    item(3, 'Auriculares'),
    item(4, 'Producto Prueba cybermonday'),
    item(5, 'Buzo', {
      ...inCategories(7),
      variants: [
        { id: 1, price: '1' },
        { id: 2, price: '2' },
      ],
    }),
    item(6, 'Cuadro', inCategories(6)),
    item(7, 'Viejo', inCategories(6)),
    item(8, 'Con categoria', inCategories(6)),
  ];

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  const odell = () =>
    setup([
      own('prod-1', 'Viejo'),
      { ...own('prod-2', 'Con categoria'), categoryIds: ['cat-90'] },
    ]);
  const names = (store: StoreService, ids: string[]) =>
    ids.map((id) => store.categories.find((c) => c.id === id)?.name);

  it('copia con la limpieza, categoriza y la vista previa coincide', async () => {
    const { run, preview, store } = odell();
    const before = JSON.stringify([store.categories, store.products]);
    const seen = preview(list, storeCategories);
    expect(JSON.stringify([store.categories, store.products])).toBe(before);
    expect(store.tiendanubeCategoryLinks).toHaveLength(0);

    const result = await run(list, storeCategories);

    expect(result.categoriesCreated).toEqual(seen.categoriesToCopy);
    expect([...result.categoriesCreated].sort()).toEqual([
      'Accesorios',
      'Colaboraciones',
      'Colaboraciones → Cutie Desing',
      'Decoración',
      'Gaming',
      'Moda',
      'juguetes',
    ]);
    expect(result.categorized).toEqual([
      { productId: 'prod-1', name: 'Viejo' },
    ]);
    expect(seen.toCategorize).toEqual(result.categorized);
    expect(seen.missing.map((m) => m.storeProductId)).toEqual([1, 2, 3, 6]);
    const of = (name: string) =>
      names(store, store.products.find((p) => p.name === name)!.categoryIds);
    expect(of('Mate')).toEqual(['Decoración', 'Cutie Desing']);
    expect(of('Pez diablo')).toEqual(['juguetes']);
    expect(of('Auriculares')).toEqual(['Accesorios']);
    expect(of('Viejo')).toEqual(['Gaming']);
    expect(store.getProductById('prod-2')?.categoryIds).toEqual(['cat-90']);
    const types = (name: string) =>
      store.categories.find((c) => c.name === name)!.productTypes;
    expect(types('Decoración')).toEqual([ProductType.FDM, ProductType.RESINA]);
    expect(types('Gaming')).toEqual([
      ProductType.ESTAMPADO,
      ProductType.FDM,
      ProductType.RESINA,
    ]);
    expect(types('Moda')).toEqual([ProductType.FDM, ProductType.RESINA]);
    expect(types('juguetes')).toHaveLength(3);
  });

  it('repetir no duplica, ni recrea ni mueve lo que se cambió en Odell', async () => {
    const { run, store } = odell();
    await run(list, storeCategories);
    const moda = store.categories.find((c) => c.name === 'Moda')!;
    const child = store.categories.find((c) => c.name === 'Cutie Desing')!;
    child.parentId = null;
    child.name = 'Cutie';
    store.removeCategory(moda.id);
    store.tiendanubeCategoryLinks.find((l) => l.id === '7')!.categoryId = null;
    const count = store.categories.length;

    const again = await run(list, storeCategories);

    expect(again.categoriesCreated).toEqual([]);
    expect(again.categorized).toEqual([]);
    expect(store.categories).toHaveLength(count);
    expect(child.parentId).toBeNull();
  });

  it('empareja con una existente: suma tipos y cuelga solo si está suelta', async () => {
    const { run, store } = setup();
    store.categories.push(
      {
        id: 'cat-1',
        name: 'Cutie desing',
        productTypes: [ProductType.ESTAMPADO],
        createdAt: '',
      },
      {
        id: 'cat-2',
        name: 'Gaming',
        productTypes: [ProductType.FDM],
        parentId: 'cat-1',
        createdAt: '',
      },
    );
    await run(
      [item(1, 'Mate', inCategories(4))],
      [cat(5, 'Colaboraciones'), cat(4, 'Cutie Desing', 5)],
    );
    // Tiene una hija: no se mueve.
    expect(store.categories[0]).toMatchObject({
      productTypes: [
        ProductType.ESTAMPADO,
        ProductType.FDM,
        ProductType.RESINA,
      ],
    });
    expect(store.categories[0].parentId).toBeUndefined();
  });
});

describe('Vínculos sin tabla en la base', () => {
  it('arranca, lee y guarda productos y no guarda vínculos', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const upsert = jest.fn();
    const missing = () => Promise.reject(new Error('table does not exist'));
    const model = (name: string) =>
      name === 'tiendanubeProductLink' || name === 'tiendanubeCategoryLink'
        ? { findMany: missing, upsert: missing, deleteMany: missing }
        : {
            findMany: () => Promise.resolve([]),
            findUnique: () => Promise.resolve(null),
            count: () => Promise.resolve(name === 'product' ? 1 : 0),
            deleteMany: () => Promise.resolve(),
            upsert: name === 'product' ? upsert : () => Promise.resolve(),
          };
    const tx = new Proxy({}, { get: (_t, name: string) => model(name) });
    const prisma = new Proxy(
      {
        $transaction: (run: (client: unknown) => Promise<void>) => run(tx),
      },
      {
        get: (target, name: string) =>
          (target as Record<string, unknown>)[name] ?? model(name),
      },
    );
    const store = new StoreService();
    const persistence = new StorePersistenceService(
      { $connect: () => Promise.resolve(), prisma } as never,
      store,
      { databaseUrl: 'mysql://x', requireDatabase: true } as never,
    );
    await persistence.onModuleInit();
    store.products.push(own('prod-1', 'Mate'));
    await expect(
      persistence.persistAndConfirm(['products', 'tiendanubeLinks']),
    ).resolves.toBe(true);
    expect(upsert).toHaveBeenCalled();
    expect(persistence.isCollectionAvailable('tiendanubeLinks')).toBe(false);
    expect(persistence.isCollectionAvailable('tiendanubeCategoryLinks')).toBe(
      false,
    );
    jest.restoreAllMocks();
  });

  it('sin la columna parent_id lee las categorías y no las guarda', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const writes = jest.fn();
    const row = {
      id: 'cat-1',
      name: 'Gaming',
      productTypes: ['fdm'],
      createdAt: new Date(),
    };
    const model = (name: string) => ({
      findMany: (args?: { select?: unknown }) => {
        if (name !== 'category') return Promise.resolve([]);
        return args?.select
          ? Promise.resolve([row])
          : Promise.reject(new Error('unknown column parent_id'));
      },
      findUnique: () => Promise.resolve(null),
      count: () => Promise.resolve(name === 'category' ? 1 : 0),
      deleteMany: name === 'category' ? writes : () => Promise.resolve(),
      upsert: name === 'category' ? writes : () => Promise.resolve(),
    });
    const tx = new Proxy({}, { get: (_t, name: string) => model(name) });
    const prisma = new Proxy(
      {
        $transaction: (run: (client: unknown) => Promise<void>) => run(tx),
      },
      {
        get: (target, name: string) =>
          (target as Record<string, unknown>)[name] ?? model(name),
      },
    );
    const store = new StoreService();
    const persistence = new StorePersistenceService(
      { $connect: () => Promise.resolve(), prisma } as never,
      store,
      { databaseUrl: 'mysql://x', requireDatabase: true } as never,
    );
    await persistence.onModuleInit();
    await persistence.persistAndConfirm(['categories', 'products']);
    expect(persistence.isCollectionAvailable('categories')).toBe(false);
    expect(writes).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});
