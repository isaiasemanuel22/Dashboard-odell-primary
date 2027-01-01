import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ADMIN_ONLY_KEY } from '../auth/admin-only.decorator';
import { ProductType } from '../common/enums';
import type { Product, SupplyPricingEntry } from '../common/interfaces';
import { AppConfigService } from '../config/app-config.service';
import { ProductPricingService } from '../products/product-pricing.service';
import {
  TiendanubeCategoryLinkRepository,
  TiendanubeLinkRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import { createSeedState } from '../store/store.seed';
import { StoreService } from '../store/store.service';
import { TiendanubePublicationService } from './tiendanube-publication.service';
import { TiendanubeClient } from './tiendanube.client';
import type { TiendanubeProduct } from './tiendanube.client';
import { TiendanubeController } from './tiendanube.controller';

const TOKEN = 'token-secreto-123';
const BASE = 'https://api.tiendanube.com/2025-03/123';
const PHOTO = (n: number) => `https://fotos.example/${n}.jpg`;

/** La tienda copia la foto a su servidor: la URL cambia. */
const CDN = (src: string) => src.replace('fotos.example', 'cdn.example');

const own = (extra: Record<string, unknown> = {}): Product =>
  ({
    id: 'prod-1',
    name: 'Mate',
    type: ProductType.FDM,
    images: [],
    attachments: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    price: 1000,
    cost: 100,
    profit: 900,
    categoryIds: [],
    size: '',
    published: true,
    includesPieces: false,
    components: [],
    assemblyTimeHours: 0,
    grams: 10,
    printTimeHours: 1,
    workTimeHours: 0,
    stock: 3,
    ...extra,
  }) as unknown as Product;

function remote(extra: Partial<TiendanubeProduct> = {}): TiendanubeProduct {
  return {
    id: 7,
    name: { es: 'Mate' },
    published: true,
    description: { es: '' },
    images: [],
    variants: [{ id: 70, price: '1000.00', promotional_price: null, stock: 3 }],
    ...extra,
  };
}

interface Call {
  method: string;
  path: string;
  body?: Record<string, unknown>;
}

/** Tienda simulada: nada sale a la red. */
function fakeStore(initial: TiendanubeProduct[]) {
  const state = {
    products: structuredClone(initial),
    calls: [] as Call[],
    /** Respuesta forzada para una llamada: estado HTTP, red caída o ignorar. */
    fail: (() => undefined) as (
      call: Call,
    ) => number | 'network' | 'ignore' | undefined,
    errorBody: { description: TOKEN } as unknown,
  };
  let nextId = 1000;
  const reply = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

  const handle = (url: string, init: RequestInit): Promise<Response> => {
    expect(url.startsWith(`${BASE}/`)).toBe(true);
    expect(init.redirect).toBe('error');
    const call: Call = {
      method: init.method!,
      path: url.slice(BASE.length).split('?')[0],
      body: init.body
        ? (JSON.parse(init.body as string) as Record<string, unknown>)
        : undefined,
    };
    state.calls.push(call);
    const forced = state.fail(call);
    if (forced === 'network') {
      return Promise.reject(new TypeError(`Bearer ${TOKEN}`));
    }
    if (forced === 'ignore') return reply({});
    if (forced) return reply(state.errorBody, forced);

    const [, , id, child, childId] = call.path.split('/');
    const product = state.products.find((p) => String(p.id) === id);
    const body = call.body ?? {};
    if (!id) {
      if (call.method === 'GET') return reply(state.products);
      const created = {
        ...(body as object),
        id: ++nextId,
        variants: (body.variants as object[]).map((variant) => ({
          id: ++nextId,
          ...variant,
        })),
        images: (body.images as { src: string }[]).map((image, index) => ({
          id: ++nextId,
          src: CDN(image.src),
          position: index + 1,
        })),
      } as TiendanubeProduct;
      state.products.push(created);
      return reply(created, 201);
    }
    if (!product) return reply({}, 404);
    if (child === 'variants') {
      if (call.method === 'POST') {
        const added = { id: ++nextId, ...body };
        product.variants!.push(added);
        return reply(added, 201);
      }
      // Como la tienda real: null no cambia nada y un stock vacío es 0.
      const change = (id: unknown, changes: Record<string, unknown>) => {
        const variant = product.variants!.find(
          (item) => String(item.id) === String(id),
        )!;
        const { inventory_levels: levels, ...fields } = changes;
        for (const [key, value] of Object.entries(fields)) {
          if (value === null) continue;
          Object.assign(variant, {
            [key]: value !== '' ? value : key === 'stock' ? 0 : null,
          });
        }
        if (levels) variant.stock = null;
      };
      if (call.method === 'PATCH') {
        const list = call.body as unknown as Record<string, unknown>[];
        for (const item of list) change(item.id, item);
        return reply(product.variants);
      }
      change(childId, body);
    } else if (child === 'images') {
      const images = [...product.images!].sort(
        (a, b) => a.position! - b.position!,
      );
      if (call.method === 'POST') {
        images.push({ id: ++nextId, src: CDN(body.src as string) });
      } else {
        const at = images.findIndex((i) => String(i.id) === childId);
        const [image] = images.splice(at, 1);
        if (call.method === 'PUT') {
          images.splice((body.position as number) - 1, 0, image);
        }
      }
      product.images = images.map((i, index) => ({
        ...i,
        position: index + 1,
      }));
      return reply(
        call.method === 'POST' ? product.images.at(-1) : {},
        call.method === 'POST' ? 201 : 200,
      );
    } else if (call.method === 'PUT') {
      Object.assign(product, body);
    }
    return reply(product);
  };

  jest
    .spyOn(global, 'fetch')
    .mockImplementation((url, init) => handle(url as string, init!));

  return {
    state,
    writes: () => state.calls.filter((call) => call.method !== 'GET'),
  };
}

function setup(
  options: {
    products?: Product[];
    remote?: TiendanubeProduct[];
    env?: Record<string, unknown>;
    supplyPricing?: SupplyPricingEntry[];
  } = {},
) {
  const env: Record<string, unknown> = {
    TIENDANUBE_ACCESS_TOKEN: TOKEN,
    TIENDANUBE_STORE_ID: '123',
    ...options.env,
  };
  const config = new AppConfigService({
    get: (key: string) => env[key],
  } as never);
  const store = new StoreService();
  store.applyState({
    ...createSeedState(),
    products: options.products ?? [own()],
    orders: [],
    quotes: [],
    tiendanubeLinks: [],
    categories: [],
    tiendanubeCategoryLinks: [],
  });
  const persistence = {
    isCollectionAvailable: jest.fn(() => true),
    persistAndConfirm: jest.fn().mockResolvedValue(true),
  };
  const service = new TiendanubePublicationService(
    config,
    new TiendanubeClient(config),
    store,
    new TiendanubeLinkRepository(store),
    new TiendanubeCategoryLinkRepository(store),
    persistence as unknown as StorePersistenceService,
    {
      productSupplyPricing: () => options.supplyPricing ?? [],
    } as unknown as ProductPricingService,
  );
  const tienda = fakeStore(options.remote ?? []);
  return { service, store, persistence, ...tienda };
}

const message = async (promise: Promise<unknown>) =>
  ((await promise.catch((e: unknown) => e)) as Error).message;

describe('Publicar en Tiendanube (§29.6)', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('estado', () => {
    it('sin configurar no sale a la red', async () => {
      const { service, state } = setup({
        env: { TIENDANUBE_ACCESS_TOKEN: undefined },
      });
      await expect(service.state()).resolves.toEqual({
        configured: false,
        products: [],
      });
      await expect(service.publish('prod-1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(state.calls).toHaveLength(0);
    });

    it('una fila por producto y prefiere el publicado', async () => {
      const { service, store } = setup({
        remote: [
          remote({ published: false }),
          remote({ id: 8, name: { es: 'Otro' } }),
        ],
      });
      for (const id of ['7', '8']) {
        store.tiendanubeLinks.push({
          id,
          productId: 'prod-1',
          variantId: null,
          imported: false,
          createdAt: '',
        });
      }
      await expect(service.state()).resolves.toEqual({
        configured: true,
        products: [{ productId: 'prod-1', storeProductId: 8, published: true }],
      });
    });

    it('cachea 60 s, comparte la consulta y no cachea errores', async () => {
      jest.useFakeTimers({ now: 0 });
      const { service, state } = setup({ remote: [remote()] });
      state.fail = () => 500;
      await expect(service.state()).rejects.toBeInstanceOf(BadGatewayException);
      state.fail = () => undefined;
      await Promise.all([service.state(), service.state()]);
      await service.state();
      expect(state.calls).toHaveLength(2);
      jest.setSystemTime(60_001);
      await service.state();
      expect(state.calls).toHaveLength(3);
    });

    it.each([false, true])(
      'una escritura invalida el cache (falla: %s)',
      async (fails) => {
        const { service, state } = setup({ remote: [remote()] });
        await service.state();
        if (fails) state.fail = (c) => (c.method === 'PUT' ? 500 : undefined);
        await service.unpublish('prod-1').catch(() => undefined);
        state.fail = () => undefined;
        const after = await service.state();
        expect(after.products[0].published).toBe(fails);
        expect(state.calls.filter((c) => c.method === 'GET')).toHaveLength(3);
      },
    );

    it('invalida también la consulta en vuelo', async () => {
      const { service, state } = setup({ remote: [remote()] });
      const slow = service.state();
      await service.unpublish('prod-1');
      await slow;
      await expect(service.state()).resolves.toMatchObject({
        products: [{ published: false }],
      });
      expect(state.calls.filter((c) => c.method === 'GET')).toHaveLength(3);
    });
  });

  describe('publicar y despublicar', () => {
    it('uno que ya está solo se muestra, y uno por nombre se vincula', async () => {
      const { service, store, writes, persistence } = setup({
        remote: [
          remote({
            published: false,
            variants: [
              { id: 70, price: '1' },
              { id: 71, price: '2' },
            ],
          }),
        ],
      });
      await expect(service.publish('prod-1')).resolves.toEqual({
        productId: 'prod-1',
        storeProductId: 7,
        published: true,
      });
      expect(writes()).toEqual([
        { method: 'PUT', path: '/products/7', body: { published: true } },
      ]);
      expect(store.tiendanubeLinks).toEqual([
        expect.objectContaining({
          id: '7',
          productId: 'prod-1',
          variantId: null,
          imported: false,
        }),
      ]);
      expect(persistence.persistAndConfirm).toHaveBeenCalledWith([
        'tiendanubeLinks',
      ]);
    });

    it('despublicar oculta y nunca borra', async () => {
      const { service, writes, state } = setup({ remote: [remote()] });
      await expect(service.unpublish('prod-1')).resolves.toMatchObject({
        published: false,
      });
      expect(writes()).toEqual([
        { method: 'PUT', path: '/products/7', body: { published: false } },
      ]);
      expect(state.products).toHaveLength(1);
    });

    it('crea visible con precio, promoción, stock, categorías y fotos', async () => {
      const images = Array.from({ length: 11 }, (_, i) => PHOTO(i));
      const { service, store, writes } = setup({
        products: [
          own({
            images: [...images, 'http://no.example/x.jpg'],
            description: 'Uno <b> & "dos"\nTres\n\nCuatro',
            discountPercent: 10,
            price: 1000.4,
            categoryIds: ['cat-1', 'cat-2'],
          }),
        ],
      });
      store.categories.push(
        { id: 'cat-1', name: 'Mates', productTypes: [], createdAt: '' },
        { id: 'cat-2', name: 'Nueva', productTypes: [], createdAt: '' },
      );
      store.tiendanubeCategoryLinks.push(
        { id: '55', categoryId: 'cat-1', createdAt: '' },
        { id: '56', categoryId: 'cat-1', createdAt: '' },
      );
      await expect(service.preview('prod-1')).resolves.toEqual({
        inStore: false,
        published: null,
        blockedReason: null,
        warnings: [
          'La categoría «Nueva» no está en la tienda: el producto se crea sin ella.',
        ],
        changes: [],
        stockChoice: null,
      });
      const result = await service.publish('prod-1');
      const [create, ...rest] = writes();
      expect(create).toEqual({
        method: 'POST',
        path: '/products',
        body: {
          name: { es: 'Mate' },
          description: {
            es: '<p>Uno &lt;b&gt; &amp; &quot;dos&quot;<br>Tres</p><p>Cuatro</p>',
          },
          images: images.slice(0, 9).map((src) => ({ src })),
          categories: [55],
          published: true,
          variants: [
            { price: '1000.00', promotional_price: '900.00', stock: 3 },
          ],
        },
      });
      expect(rest.map((c) => [c.path, c.body])).toEqual(
        images
          .slice(9)
          .map((src) => [`/products/${result.storeProductId}/images`, { src }]),
      );
      expect(store.tiendanubeLinks[0]).toMatchObject({
        id: String(result.storeProductId),
        productId: 'prod-1',
      });
      // Recién creado, no hay nada para actualizar.
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        inStore: true,
        changes: [],
      });
    });

    it('si falla una foto extra el vínculo queda guardado', async () => {
      const images = Array.from({ length: 10 }, (_, i) => PHOTO(i));
      const { service, state, persistence } = setup({
        products: [own({ images })],
      });
      state.fail = (c) => (c.path.endsWith('/images') ? 500 : undefined);
      await expect(message(service.publish('prod-1'))).resolves.toMatch(
        /parte aplicada/,
      );
      expect(persistence.persistAndConfirm).toHaveBeenCalled();
    });

    it('doble clic: una sola alta', async () => {
      const { service, writes } = setup();
      const first = service.publish('prod-1');
      await expect(service.publish('prod-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      await first;
      expect(writes()).toHaveLength(1);
    });

    it('dos productos con el mismo nombre no se duplican', async () => {
      const { service, writes } = setup({
        products: [own(), own({ id: 'prod-2', name: 'MATE' })],
      });
      const results = await Promise.allSettled([
        service.publish('prod-1'),
        service.publish('prod-2'),
      ]);
      expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
      expect(writes()).toHaveLength(0);
    });

    it('ambiguo en la tienda: no crea', async () => {
      const { service, writes } = setup({
        remote: [remote(), remote({ id: 8 })],
      });
      for (const action of [
        service.preview('prod-1'),
        service.publish('prod-1'),
      ]) {
        await expect(action).rejects.toThrow(/más de un producto/);
      }
      expect(writes()).toHaveLength(0);
    });

    it('un alta que quedó a medias se reconoce y no se duplica', async () => {
      const { service, state, writes } = setup();
      state.fail = (c) => (c.method === 'POST' ? 'network' : undefined);
      const text = await message(service.publish('prod-1'));
      expect(text).toMatch(/no respondió.*parte aplicada/);
      expect(text).not.toContain(TOKEN);
      expect(writes()).toHaveLength(1);
      state.products.push(remote());
      state.fail = () => undefined;
      await service.publish('prod-1');
      expect(writes().at(-1)).toMatchObject({ method: 'PUT' });
      expect(state.products).toHaveLength(1);
    });

    it('sin la tabla de vínculos no crea, y avisa si no se guardó', async () => {
      const unready = setup();
      unready.persistence.isCollectionAvailable.mockReturnValue(false);
      await expect(unready.service.publish('prod-1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(unready.writes()).toHaveLength(0);

      const unsaved = setup();
      unsaved.persistence.persistAndConfirm.mockResolvedValue(false);
      await expect(unsaved.service.publish('prod-1')).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(unsaved.writes()).toHaveLength(1);
    });
  });

  describe('bloqueos', () => {
    it('sin precio no crea, no actualiza ni muestra uno oculto', async () => {
      const text =
        'Poné un precio mayor a $0 antes de publicarlo en Tiendanube.';
      const products = [own({ price: 0 })];
      const missing = setup({ products });
      await expect(missing.service.preview('prod-1')).resolves.toMatchObject({
        blockedReason: text,
      });
      await expect(missing.service.publish('prod-1')).rejects.toThrow(text);
      const hidden = setup({
        products,
        remote: [remote({ published: false })],
      });
      await expect(hidden.service.publish('prod-1')).rejects.toThrow(text);
      await expect(hidden.service.update('prod-1')).rejects.toThrow(text);
      expect([...missing.writes(), ...hidden.writes()]).toHaveLength(0);
    });

    it('producto inexistente y producto que no está en la tienda', async () => {
      const { service } = setup();
      await expect(service.preview('nada')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.update('prod-1')).rejects.toThrow(
        /no está en la tienda/,
      );
      await expect(service.unpublish('prod-1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('actualizar', () => {
    it('sin cambios no escribe y conserva el formato de la descripción', async () => {
      const { service, writes } = setup({
        products: [own({ description: 'Hola mundo' })],
        remote: [
          remote({
            description: { es: '<h2 style="x"><em>Hola</em> mundo</h2>' },
          }),
        ],
      });
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        changes: [],
      });
      await service.update('prod-1');
      expect(writes()).toHaveLength(0);
    });

    it('manda solo lo que cambió, conserva idiomas y no toca lo demás', async () => {
      const { service, writes } = setup({
        products: [
          own({
            name: 'Mate nuevo',
            description: 'x'.repeat(100),
            price: 1200,
          }),
        ],
        remote: [
          remote({
            name: { es: 'Mate', pt: 'Cuia' },
            description: { es: '', pt: 'Ola' },
            published: false,
            categories: [{ id: 1 }],
          }),
        ],
      });
      // Vinculado: el nombre ya no alcanza para reconocerlo.
      const link = {
        id: '7',
        productId: 'prod-1',
        variantId: '70',
        imported: true,
        createdAt: '',
      };
      (service as unknown as { links: TiendanubeLinkRepository }).links.save(
        link,
      );
      const preview = await service.preview('prod-1');
      expect(preview.changes.map((c) => c.field)).toEqual([
        'name',
        'description',
        'price',
      ]);
      expect(preview.changes[1].to).toBe(`${'x'.repeat(80)}…`);
      await expect(service.update('prod-1')).resolves.toMatchObject({
        published: false,
      });
      expect(writes()).toEqual([
        {
          method: 'PUT',
          path: '/products/7',
          body: {
            name: { es: 'Mate nuevo', pt: 'Cuia' },
            description: { es: `<p>${'x'.repeat(100)}</p>`, pt: 'Ola' },
          },
        },
        {
          method: 'PUT',
          path: '/products/7/variants/70',
          body: { price: '1200.00' },
        },
      ]);
    });

    it('descripción vacía no borra la de la tienda', async () => {
      const { service } = setup({
        remote: [remote({ description: { es: '<p>Algo</p>' } })],
      });
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        changes: [],
      });
    });

    it('con stock 0 pide elegir, y sin elección no escribe', async () => {
      const { service, state, writes } = setup({
        products: [own({ stock: 0 })],
        remote: [remote()],
      });
      expect(await service.preview('prod-1')).toMatchObject({
        changes: [],
        stockChoice: { current: '3' },
      });
      expect(await message(service.update('prod-1'))).toMatch(/Elegí si/);
      expect(writes()).toEqual([]);

      await service.update('prod-1', true);
      expect(writes().map((c) => c.body)).toEqual([
        { inventory_levels: [{ stock: '' }] },
      ]);
      expect((await service.preview('prod-1')).stockChoice).toEqual({
        current: 'Sin límite',
      });
      state.calls.length = 0;
      await service.update('prod-1', true);
      expect(writes()).toEqual([]);
      await service.update('prod-1', false);
      expect(writes().map((c) => c.body)).toEqual([{ stock: 0 }]);
    });

    it('al crear con stock 0 respeta la elección', async () => {
      const { service, writes } = setup({ products: [own({ stock: 0 })] });
      expect((await service.preview('prod-1')).stockChoice).toEqual({
        current: null,
      });
      expect(await message(service.publish('prod-1'))).toMatch(/Elegí si/);
      expect(writes()).toEqual([]);
      await service.publish('prod-1', true);
      expect(writes()[1].body).toEqual({ inventory_levels: [{ stock: '' }] });
      expect((await service.preview('prod-1')).stockChoice).toEqual({
        current: 'Sin límite',
      });
    });

    it('con stock en Odell no pregunta ni usa la elección', async () => {
      const { service, writes } = setup({
        products: [own({ stock: 5 })],
        remote: [remote()],
      });
      expect((await service.preview('prod-1')).stockChoice).toBeNull();
      await service.update('prod-1', true);
      expect(writes().map((c) => c.body)).toEqual([{ stock: 5 }]);
    });

    it('quita la promoción y pone el stock en 0', async () => {
      const { service, writes } = setup({
        products: [own({ stock: 0 })],
        remote: [
          remote({
            variants: [
              {
                id: 70,
                price: '1000.00',
                promotional_price: '800.00',
                stock: null,
              },
            ],
          }),
        ],
      });
      const preview = await service.preview('prod-1');
      expect(preview.stockChoice).toEqual({ current: 'Sin límite' });
      expect(preview.changes).toEqual([
        expect.objectContaining({
          field: 'promotionalPrice',
          to: 'Sin promoción',
        }),
      ]);
      await service.update('prod-1', false);
      expect(writes()[0].body).toEqual({ promotional_price: '', stock: 0 });
    });

    it('sube, borra y ordena las fotos en ese orden', async () => {
      const { service, state, writes } = setup({
        products: [own({ images: [PHOTO(3), PHOTO(1), PHOTO(2)] })],
        remote: [
          remote({
            images: [
              { id: 1, src: PHOTO(1), position: 1 },
              { id: 9, src: PHOTO(9), position: 2 },
              { id: 2, src: PHOTO(2), position: 3 },
            ],
          }),
        ],
      });
      await service.update('prod-1');
      expect(writes().map((c) => c.method)).toEqual(['POST', 'DELETE', 'PUT']);
      expect(writes()[1].path).toBe('/products/7/images/9');
      expect(state.products[0].images!.map((i) => i.src)).toEqual([
        CDN(PHOTO(3)),
        PHOTO(1),
        PHOTO(2),
      ]);
    });

    it('no vuelve a subir las fotos que ya subió Odell', async () => {
      const images = Array.from({ length: 11 }, (_, i) => PHOTO(i));
      const product = own({ images });
      const { service, store, state, writes } = setup({ products: [product] });
      await service.publish('prod-1');
      expect((await service.preview('prod-1')).changes).toEqual([]);

      state.calls.length = 0;
      store.products[0].images = [PHOTO(20), ...images.slice(1)];
      await service.update('prod-1');
      expect(
        writes()
          .filter((c) => c.method === 'POST')
          .map((c) => c.body),
      ).toEqual([{ src: PHOTO(20) }]);
      expect(writes().filter((c) => c.method === 'DELETE')).toHaveLength(1);
      expect((await service.preview('prod-1')).changes).toEqual([]);
      expect(store.tiendanubeLinks[0].images).toHaveLength(11);
    });

    it('si falla una subida no borra ninguna', async () => {
      const { service, state, writes } = setup({
        products: [own({ images: [PHOTO(1), PHOTO(2)] })],
        remote: [remote({ images: [{ id: 9, src: PHOTO(9), position: 1 }] })],
      });
      let uploads = 0;
      state.fail = (c) =>
        c.method === 'POST' && ++uploads === 2 ? 422 : undefined;
      await expect(message(service.update('prod-1'))).resolves.toMatch(
        /rechazó.*parte aplicada/,
      );
      expect(writes().map((c) => c.method)).toEqual(['POST', 'POST']);
    });

    it('sin fotos en Odell no toca las de la tienda', async () => {
      const { service } = setup({
        remote: [remote({ images: [{ id: 9, src: PHOTO(9) }] })],
      });
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        changes: [],
      });
    });

    it('avisa lo que la tienda no aplicó', async () => {
      const { service, state } = setup({
        products: [own({ discountAmount: 100 })],
        remote: [remote()],
      });
      state.fail = (c) => (c.path.includes('variants') ? 'ignore' : undefined);
      await expect(message(service.update('prod-1'))).resolves.toMatch(
        /^Tiendanube no aplicó: precio promocional\..*parte aplicada/,
      );
    });
  });

  describe('talles y colores (§31)', () => {
    const talle = {
      id: 'talle',
      name: 'Talle',
      options: [
        { id: 'm', label: 'M' },
        { id: 'xl', label: 'XL' },
      ],
      forProducts: true,
      chosenOnSale: true,
    };
    const size = (optionId: string) => [
      { characteristicId: 'talle', optionId },
    ];
    const shirt = (extra: Record<string, unknown> = {}) =>
      own({
        name: 'Remera',
        stock: 2,
        characteristics: [
          {
            characteristicId: 'talle',
            optionIds: ['m', 'xl'],
            separatesStock: true,
          },
        ],
        variantStock: [{ options: size('m'), quantity: 2 }],
        ...extra,
      });
    const stored = (
      id: number,
      value: string,
      price: string,
      stock: number | null,
    ) => ({
      id,
      price,
      promotional_price: null,
      stock,
      values: [{ es: value }],
    });
    const remoteShirt = (extra: Partial<TiendanubeProduct> = {}) =>
      remote({
        name: { es: 'Remera' },
        attributes: [{ es: 'Talle' }],
        variants: [
          stored(70, 'm', '1000.00', 2),
          stored(71, 'XL', '1000.00', 5),
        ],
        ...extra,
      });
    const start = (options: Parameters<typeof setup>[0] = {}) => {
      const result = setup({ products: [shirt()], ...options });
      result.store.characteristics.push(talle as never);
      return result;
    };
    const dearXl = [{ options: size('xl'), cost: 100, price: 300 }];

    it('crea con un precio y un stock por talle; «sin límite» va después', async () => {
      const { service, state, writes } = start({ supplyPricing: dearXl });
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        blockedReason: null,
        stockChoice: { current: null, options: ['XL'] },
      });
      await expect(service.publish('prod-1')).rejects.toThrow(/Elegí/);
      expect(writes()).toHaveLength(0);

      await service.publish('prod-1', true);
      expect(writes()[0].body).toMatchObject({
        attributes: [{ es: 'Talle' }],
        variants: [
          { values: [{ es: 'M' }], price: '1000.00', stock: 2 },
          { values: [{ es: 'XL' }], price: '1300.00', stock: 0 },
        ],
      });
      const [m, xl] = state.products[0].variants!;
      expect([m.stock, xl.stock]).toEqual([2, null]);
      expect(writes()[1]).toMatchObject({
        method: 'PATCH',
        body: [{ id: xl.id, inventory_levels: [{ stock: '' }] }],
      });
      expect(writes()).toHaveLength(2);
    });

    it('actualiza solo lo que cambió y reconoce el talle aunque se escriba distinto', async () => {
      const { service, state, writes } = start({
        remote: [remoteShirt()],
        supplyPricing: dearXl,
      });
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        changes: [{ label: 'Precio (XL)', from: '$1.000', to: '$1.300' }],
        stockChoice: { current: '5', options: ['XL'] },
      });
      await service.update('prod-1', false);
      expect(writes()).toEqual([
        {
          method: 'PATCH',
          path: '/products/7/variants',
          body: [{ id: 71, price: '1300.00', stock: 0 }],
        },
      ]);
      expect(state.products[0].variants![0].price).toBe('1000.00');
    });

    it('agrega el talle que falta y deja en 0 el que sobra, sin borrarlo', async () => {
      const { service, state, writes } = start({
        products: [
          shirt({
            stock: 5,
            variantStock: [
              { options: size('m'), quantity: 2 },
              { options: size('xl'), quantity: 3 },
            ],
          }),
        ],
        remote: [
          remoteShirt({
            variants: [
              stored(70, 'M', '1000.00', 2),
              stored(72, 'XXL', '1000.00', null),
            ],
          }),
        ],
      });
      const preview = await service.preview('prod-1');
      expect(preview.changes.map(({ label, to }) => [label, to])).toEqual([
        ['Se agrega (XL)', '$1.000 · stock 3'],
        ['Ya no se vende (XXL)', 'stock 0'],
      ]);
      expect(preview.warnings.join()).toMatch(/XXL.*no se borra/);
      await service.update('prod-1');
      expect(writes().map((call) => call.method)).toEqual(['POST', 'PATCH']);
      expect(
        state.products[0].variants!.map((v) => [v.values![0].es, v.stock]),
      ).toEqual([
        ['M', 2],
        ['XXL', 0],
        ['XL', 3],
      ]);
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        changes: [],
      });
    });

    it('conserva la oferta de la tienda si el precio final es el mismo', async () => {
      const offer = (id: number, value: string, stock: number) => ({
        ...stored(id, value, '1200.00', stock),
        promotional_price: '1000.00',
      });
      const inStore = remoteShirt({
        variants: [offer(70, 'M', 1), offer(71, 'XL', 0)],
      });
      const same = start({ remote: [inStore] });
      await same.service.update('prod-1', false);
      expect(same.writes()).toEqual([
        {
          method: 'PATCH',
          path: '/products/7/variants',
          body: [{ id: 70, stock: 2 }],
        },
      ]);

      // Si el final cambia, manda el de Odell y la oferta se va.
      const raised = start({
        products: [shirt({ price: 1100 })],
        remote: [inStore],
      });
      await raised.service.update('prod-1', false);
      expect(raised.state.products[0].variants![1]).toMatchObject({
        price: '1100.00',
        promotional_price: null,
      });
    });

    it('junta los talles que cambian igual', async () => {
      const { service } = start({
        products: [shirt({ price: 1500 })],
        remote: [remoteShirt()],
      });
      const { changes } = await service.preview('prod-1');
      expect(changes).toEqual([
        { field: 'price', label: 'Precio', from: '$1.000', to: '$1.500' },
      ]);
    });

    it('una característica con una sola opción no se manda', async () => {
      const { service, writes } = start({
        products: [
          shirt({
            characteristics: [
              {
                characteristicId: 'talle',
                optionIds: ['xl'],
                separatesStock: true,
              },
            ],
            variantStock: [{ options: size('xl'), quantity: 2 }],
          }),
        ],
        supplyPricing: dearXl,
      });
      await service.publish('prod-1');
      expect(writes()[0].body).not.toHaveProperty('attributes');
      expect(writes()[0].body!.variants).toEqual([
        { price: '1300.00', stock: 2 },
      ]);
    });

    it('avisa si el stock no está separado por talle', async () => {
      const { service } = start({
        products: [
          shirt({
            characteristics: [
              {
                characteristicId: 'talle',
                optionIds: ['m', 'xl'],
                separatesStock: false,
              },
            ],
            variantStock: undefined,
          }),
        ],
      });
      const { warnings, stockChoice } = await service.preview('prod-1');
      expect(warnings.join()).toMatch(/no está separado por Talle/);
      expect(stockChoice).toBeNull();
    });

    it.each([
      [
        'la tienda no tiene talles',
        remoteShirt({ attributes: [], variants: [stored(70, '', '1', 1)] }),
        shirt(),
        /sin talles ni colores/,
      ],
      [
        'la tienda elige algo que Odell no tiene',
        remoteShirt({ attributes: [{ es: 'Corte' }] }),
        shirt(),
        /«Corte»/,
      ],
      [
        'Odell no tiene características',
        remoteShirt(),
        own({ name: 'Remera' }),
        /en Odell no están/,
      ],
      [
        'hay talles repetidos en la tienda',
        remoteShirt({
          variants: [stored(70, 'M', '1', 1), stored(71, 'm', '1', 1)],
        }),
        shirt(),
        /repetidas/,
      ],
      [
        'un talle queda sin precio',
        remoteShirt(),
        shirt({ price: 0 }),
        /mayor a \$0/,
      ],
    ])('no escribe si %s', async (_name, inStore, product, text) => {
      const { service, writes } = start({
        products: [product],
        remote: [inStore],
      });
      await expect(service.preview('prod-1')).resolves.toMatchObject({
        blockedReason: expect.stringMatching(text) as string,
        changes: [],
      });
      await expect(service.update('prod-1', false)).rejects.toThrow(text);
      expect(writes()).toHaveLength(0);
    });

    it('avisa el talle que la tienda no aplicó', async () => {
      const { service, state } = start({
        remote: [remoteShirt()],
        supplyPricing: dearXl,
      });
      state.fail = (call) => (call.method === 'PATCH' ? 'ignore' : undefined);
      await expect(service.update('prod-1', false)).rejects.toThrow(
        /no aplicó: XL/,
      );
    });
  });

  describe('errores', () => {
    const change = { products: [own({ price: 2000 })], remote: [remote()] };
    const onWrite = (status: number | 'network') => (call: Call) =>
      call.method === 'GET' ? undefined : status;

    it('timeout al escribir: no reintenta', async () => {
      const { service, state, writes } = setup(change);
      state.fail = onWrite('network');
      await expect(service.update('prod-1')).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(writes()).toHaveLength(1);
    });

    it('429: reintenta una sola vez', async () => {
      const { service, state, writes } = setup(change);
      let limited = 0;
      state.fail = (c) =>
        c.method === 'PUT' && limited++ === 0 ? 429 : undefined;
      await service.update('prod-1');
      expect(writes()).toHaveLength(2);
    });

    it.each([
      [403, /no tiene permiso para modificar productos/],
      [404, /ya no está en la tienda/],
      [422, /rechazó los datos del producto\.$/],
    ])('%i: mensaje propio, sin token', async (status, expected) => {
      const { service, state } = setup(change);
      state.fail = onWrite(status);
      const error = (await service
        .update('prod-1')
        .catch((e: unknown) => e)) as BadGatewayException;
      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toMatch(expected);
      expect(error.message).not.toContain(TOKEN);
    });

    it('422: nombra los campos sin volcar el cuerpo', async () => {
      const { service, state } = setup(change);
      state.fail = onWrite(422);
      state.errorBody = { code: 422, price: [TOKEN], stock: ['mal'] };
      await expect(message(service.update('prod-1'))).resolves.toBe(
        'Tiendanube rechazó los datos del producto. Revisá: price, stock.',
      );
    });
  });

  it('solo un admin puede publicar, ocultar y actualizar', () => {
    for (const name of [
      'publishProduct',
      'unpublishProduct',
      'updateProduct',
    ]) {
      const handler = Object.getOwnPropertyDescriptor(
        TiendanubeController.prototype,
        name,
      )?.value as () => unknown;
      expect(Reflect.getMetadata(ADMIN_ONLY_KEY, handler)).toBe(true);
    }
  });
});
