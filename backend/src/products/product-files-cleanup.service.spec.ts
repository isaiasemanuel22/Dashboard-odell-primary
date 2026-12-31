import { BadRequestException, ConflictException } from '@nestjs/common';
import { OrderStatus, ProductType } from '../common/enums';
import { Product } from '../common/interfaces';
import { ProductRepository } from '../store/repositories/product.repository';
import { StoreService } from '../store/store.service';
import { ProductFilesCleanupService } from './product-files-cleanup.service';
import { ProductsService } from './products.service';

const BUCKET = 'odell-test.firebasestorage.app';
const PHOTO = 'products/1-foto.jpg';
const MODEL = 'products/attachments/2-pieza.3mf';

const urlOf = (path: string, token = 'abc', bucket = BUCKET) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;

const product = (overrides: Partial<Product> = {}): Product =>
  ({
    id: 'prod-1',
    name: 'Test',
    images: [urlOf(PHOTO)],
    attachments: [{ id: 'att-1', name: 'pieza.3mf', url: urlOf(MODEL) }],
    components: [],
    ...overrides,
  }) as Product;

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('Borrado de archivos al eliminar un producto', () => {
  let store: StoreService;
  let service: ProductsService;
  let storage: {
    getBucketName: () => string;
    deleteStoredObject: jest.Mock;
  };
  let persistence: {
    persistAndConfirm: jest.Mock;
    isCollectionAvailable: jest.Mock;
    getStatus: jest.Mock;
  };
  let config: { isProduction: boolean };

  beforeEach(() => {
    store = new StoreService();
    store.products = [product()];
    storage = {
      getBucketName: () => BUCKET,
      deleteStoredObject: jest.fn().mockResolvedValue(undefined),
    };
    persistence = {
      persistAndConfirm: jest.fn().mockResolvedValue(true),
      isCollectionAvailable: jest.fn(() => true),
      getStatus: jest.fn(() => ({ dbEnabled: true })),
    };
    config = { isProduction: true };
    const cleanup = new ProductFilesCleanupService(
      store,
      persistence as never,
      config as never,
      storage as never,
    );
    service = new ProductsService(
      store,
      new ProductRepository(store),
      {} as never,
      {} as never,
      { recordChange: jest.fn() } as never,
      {} as never,
      cleanup,
    );
  });

  const removeAndWait = async () => {
    service.remove('prod-1');
    await flush();
  };

  const deletedPaths = () =>
    storage.deleteStoredObject.mock.calls.map(([path]) => path as string);

  it('borra la foto y el .3mf que nadie más usa, después de guardar', async () => {
    await removeAndWait();

    expect(deletedPaths()).toEqual([PHOTO, MODEL]);
    expect(persistence.persistAndConfirm).toHaveBeenCalledWith([
      'products',
      'tiendanubeLinks',
    ]);
    expect(
      persistence.persistAndConfirm.mock.invocationCallOrder[0],
    ).toBeLessThan(storage.deleteStoredObject.mock.invocationCallOrder[0]);
  });

  const usages: [string, () => void][] = [
    [
      'otro producto',
      () =>
        store.products.push(
          product({
            id: 'prod-2',
            images: [urlOf(PHOTO, 'otro-token')],
            attachments: [],
          }),
        ),
    ],
    [
      'un pedido',
      () => {
        store.orders = [{ attachments: [{ url: urlOf(PHOTO) }] } as never];
      },
    ],
    [
      'un presupuesto',
      () => {
        store.quotes = [{ attachments: [{ url: urlOf(PHOTO) }] } as never];
      },
    ],
    [
      'el adjunto de un mensaje de chat',
      () => {
        store.chatMessages = [
          { text: '', attachments: [{ url: urlOf(PHOTO) }] } as never,
        ];
      },
    ],
    [
      'el texto de un mensaje de chat',
      () => {
        store.chatMessages = [
          { text: `Mirá ${urlOf(PHOTO)} 100% listo` } as never,
        ];
      },
    ],
    [
      'un texto con la ruta sin codificar',
      () => {
        store.chatMessages = [{ text: `gs://${BUCKET}/${PHOTO}` } as never];
      },
    ],
  ];

  it.each(usages)('no borra lo que usa %s', async (_label, use) => {
    use();

    await removeAndWait();

    expect(deletedPaths()).toEqual([MODEL]);
  });

  it('ignora URL ajenas, de otro bucket y rutas raras', async () => {
    store.products = [
      product({
        images: [
          'https://acdn.tiendanube.com/products/foto.jpg',
          urlOf(PHOTO, 'abc', 'otro.firebasestorage.app'),
          urlOf('products/../secreto.jpg'),
          urlOf('otra-carpeta/foto.jpg'),
          `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/products%2F%E0%A4%A`,
          `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/products/../x.jpg`,
          `https://otra.web/?u=${urlOf(PHOTO)}`,
          'no es una url',
        ],
        attachments: [],
      }),
    ];

    await removeAndWait();

    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra si el guardado falla', async () => {
    persistence.persistAndConfirm.mockResolvedValue(false);

    await removeAndWait();

    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra si alguna colección no se pudo cargar', async () => {
    persistence.isCollectionAvailable.mockImplementation(
      (collection: string) => collection !== 'chatMessages',
    );

    await removeAndWait();

    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra en producción sin base de datos', async () => {
    persistence.getStatus.mockReturnValue({ dbEnabled: false });

    await removeAndWait();

    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra fuera de producción', async () => {
    config.isProduction = false;

    await removeAndWait();

    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('un error de Storage no rompe la eliminación ni frena el resto', async () => {
    storage.deleteStoredObject.mockRejectedValueOnce(new Error('sin permiso'));

    await removeAndWait();

    expect(store.products).toEqual([]);
    expect(deletedPaths()).toEqual([PHOTO, MODEL]);
  });

  it('un error al guardar no sale de la eliminación', async () => {
    persistence.persistAndConfirm.mockRejectedValue(new Error('caída'));

    await removeAndWait();

    expect(store.products).toEqual([]);
    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra nada si el producto es componente de otro (400)', async () => {
    store.products.push(
      product({
        id: 'prod-2',
        images: [],
        attachments: [],
        components: [{ productId: 'prod-1' }] as Product['components'],
      }),
    );

    expect(() => service.remove('prod-1')).toThrow(BadRequestException);
    await flush();

    expect(persistence.persistAndConfirm).not.toHaveBeenCalled();
    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra nada si está en un pedido abierto (409)', async () => {
    store.orders = [
      {
        id: 'ord-1',
        status: OrderStatus.PENDIENTE,
        items: [{ productId: 'prod-1' }],
      } as never,
    ];

    expect(() => service.remove('prod-1')).toThrow(ConflictException);
    await flush();

    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });
});

describe('Borrado de archivos al guardar un producto (§2.4)', () => {
  const STL = 'products/attachments/3-pieza.stl';
  const PHOTO_2 = 'products/4-otra.jpg';
  const MODEL_2 = 'products/attachments/5-nueva.3mf';
  const att = (id: string, path: string) => ({
    id,
    name: id,
    url: urlOf(path),
    mimeType: 'model/3mf',
    size: 1,
  });
  let store: StoreService;
  let service: ProductsService;
  let deleteStoredObject: jest.Mock;
  let persistAndConfirm: jest.Mock;
  let config: { isProduction: boolean };

  beforeEach(() => {
    store = new StoreService();
    store.generalSettings = { colors: [] } as never;
    store.categories = [
      { id: 'cat-1', name: 'Cat', productTypes: [ProductType.FDM] } as never,
    ];
    store.products = [
      product({
        type: ProductType.FDM,
        price: 1000,
        cost: 500,
        size: '10 cm',
        categoryIds: ['cat-1'],
        images: [urlOf(PHOTO), urlOf(PHOTO_2)],
        attachments: [att('a.3mf', MODEL), att('b.stl', STL)],
      }),
    ];
    deleteStoredObject = jest.fn().mockResolvedValue(undefined);
    persistAndConfirm = jest.fn().mockResolvedValue(true);
    config = { isProduction: true };
    const cleanup = new ProductFilesCleanupService(
      store,
      {
        persistAndConfirm,
        isCollectionAvailable: () => true,
        getStatus: () => ({ dbEnabled: true }),
      } as never,
      config as never,
      { getBucketName: () => BUCKET, deleteStoredObject } as never,
    );
    service = new ProductsService(
      store,
      new ProductRepository(store),
      {
        resolvePricing: () => ({ price: 1000, cost: 500, profit: 500 }),
        toPricingInput: (input: unknown) => input,
        productToPricingInput: () => ({}),
      } as never,
      { syncAfterProductSave: jest.fn() } as never,
      { recordChange: jest.fn() } as never,
      { getMarginForProductType: () => 40 } as never,
      cleanup,
    );
  });

  const deletedPaths = () =>
    deleteStoredObject.mock.calls.map(([path]) => path as string);

  it('borra solo la foto y el adjunto quitados, después de confirmar', async () => {
    service.update('prod-1', {
      images: [urlOf(PHOTO)],
      attachments: [att('a.3mf', MODEL)],
    });
    await flush();

    expect(deletedPaths()).toEqual([PHOTO_2, STL]);
    expect(persistAndConfirm).toHaveBeenCalledWith(['products']);
    expect(persistAndConfirm.mock.invocationCallOrder[0]).toBeLessThan(
      deleteStoredObject.mock.invocationCallOrder[0],
    );
  });

  it('borra el archivo reemplazado', async () => {
    service.update('prod-1', {
      attachments: [att('c.3mf', MODEL_2), att('b.stl', STL)],
    });
    await flush();

    expect(deletedPaths()).toEqual([MODEL]);
  });

  it('editar otro campo no borra ni confirma nada', async () => {
    service.update('prod-1', { description: 'otra' });
    await flush();

    expect(persistAndConfirm).not.toHaveBeenCalled();
    expect(deleteStoredObject).not.toHaveBeenCalled();
  });

  it.each([
    [
      'otro producto',
      () => store.products.push(product({ id: 'prod-2', images: [] })),
    ],
    [
      'un pedido',
      () => {
        store.orders = [
          { items: [], attachments: [{ url: urlOf(MODEL) }] } as never,
        ];
      },
    ],
  ])('no borra lo que usa %s', async (_label, use) => {
    use();

    service.update('prod-1', { attachments: [att('b.stl', STL)] });
    await flush();

    expect(deletedPaths()).toEqual([]);
  });

  it('no borra si el guardado no se confirma', async () => {
    persistAndConfirm.mockResolvedValue(false);

    service.update('prod-1', { attachments: [] });
    await flush();

    expect(deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra fuera de producción', async () => {
    config.isProduction = false;

    service.update('prod-1', { attachments: [] });
    await flush();

    expect(deleteStoredObject).not.toHaveBeenCalled();
  });

  it('no borra lo que vuelve al producto antes de la limpieza', async () => {
    let confirm: (saved: boolean) => void = () => {};
    persistAndConfirm.mockReturnValueOnce(
      new Promise<boolean>((resolve) => (confirm = resolve)),
    );

    service.update('prod-1', { attachments: [att('b.stl', STL)] });
    service.update('prod-1', {
      attachments: [att('a.3mf', MODEL), att('b.stl', STL)],
    });
    confirm(true);
    await flush();

    expect(deleteStoredObject).not.toHaveBeenCalled();
  });
});
