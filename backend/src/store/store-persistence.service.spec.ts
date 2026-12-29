import { StoreService } from './store.service';
import { Logger } from '@nestjs/common';
import { SchemaReadyGuard } from './schema-ready.guard';
import { StorePersistenceService } from './store-persistence.service';
import { ALL_STORE_COLLECTIONS, StoreCollection } from './store.collections';

type Internals = {
  dbEnabled: boolean;
  dirtyCollections: Set<string>;
  persistQueued: boolean;
  persistTimer: ReturnType<typeof setTimeout> | null;
  saveStatePartial: jest.Mock;
  persistNow: (collections: string[]) => Promise<void>;
};

function createService() {
  const store = { toState: jest.fn().mockReturnValue({}) };
  const service = new StorePersistenceService(
    {} as never,
    store as never,
    {} as never,
  );
  const internals = service as unknown as Internals;
  internals.dbEnabled = true;
  internals.saveStatePartial = jest.fn();
  return { service, internals };
}

describe('StorePersistenceService.persistNow', () => {
  afterEach(() => jest.useRealTimers());

  it('serializa guardados simultáneos en orden', async () => {
    const { internals } = createService();
    const events: string[] = [];
    let releaseFirst!: () => void;
    internals.saveStatePartial
      .mockImplementationOnce(async () => {
        events.push('start1');
        await new Promise<void>((resolve) => (releaseFirst = resolve));
        events.push('end1');
      })
      .mockImplementationOnce(() => {
        events.push('start2');
        events.push('end2');
        return Promise.resolve();
      });

    const first = internals.persistNow(['printJobs']);
    const second = internals.persistNow(['printJobs']);
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['start1']);

    releaseFirst();
    await Promise.all([first, second]);
    expect(events).toEqual(['start1', 'end1', 'start2', 'end2']);
  });

  it('un fallo vuelve a encolar las colecciones y reintenta', async () => {
    jest.useFakeTimers();
    const { service, internals } = createService();
    internals.saveStatePartial
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined);

    await internals.persistNow(['printJobs', 'orders']);

    expect(service.getStatus().healthy).toBe(false);
    expect(internals.persistQueued).toBe(true);
    expect([...internals.dirtyCollections].sort()).toEqual([
      'orders',
      'printJobs',
    ]);

    await jest.advanceTimersByTimeAsync(500);
    expect(internals.saveStatePartial).toHaveBeenCalledTimes(2);
    expect(service.getStatus().healthy).toBe(true);
    expect(internals.persistQueued).toBe(false);
  });
});

describe('StorePersistenceService con una colección que no cargó', () => {
  /** Cliente Prisma falso: toda tabla lee vacío y anota sus deleteMany. */
  function createDb(failingModel: string) {
    const deleted: string[] = [];
    const model = (name: string) => ({
      findMany: () =>
        name === failingModel
          ? Promise.reject(new Error('Unknown column'))
          : Promise.resolve([]),
      findUnique: () => Promise.resolve(null),
      deleteMany: () => {
        deleted.push(name);
        return Promise.resolve({ count: 0 });
      },
      upsert: () => Promise.resolve({}),
      create: () => Promise.resolve({}),
    });
    const tx = new Proxy({}, { get: (_target, name: string) => model(name) });
    const $transaction = jest.fn(
      (run: (client: unknown) => Promise<void>, _options?: unknown) => run(tx),
    );
    const db = new Proxy(
      {},
      {
        get: (_target, name: string) =>
          name === '$transaction' ? $transaction : model(name),
      },
    );
    return { db, deleted, $transaction };
  }

  async function bootWithFailing(failingModel: string) {
    const { db, deleted, $transaction } = createDb(failingModel);
    const store = { toState: jest.fn() };
    const service = new StorePersistenceService(
      { prisma: db } as never,
      store as never,
      {} as never,
    );
    const internals = service as unknown as {
      dbEnabled: boolean;
      loadState: () => Promise<unknown>;
      persistNow: (collections: StoreCollection[]) => Promise<void>;
    };
    internals.dbEnabled = true;
    store.toState.mockReturnValue(await internals.loadState());
    return { service, internals, deleted, $transaction };
  }

  it('no borra ni guarda la tabla que falló al cargar', async () => {
    const { internals, deleted } = await bootWithFailing('fair');

    await internals.persistNow(ALL_STORE_COLLECTIONS);

    expect(deleted).not.toContain('fair');
    expect(deleted).toContain('spool');
  });

  it('informa el error en el estado aunque el guardado ande', async () => {
    const { service, internals } = await bootWithFailing('chatMessage');

    await internals.persistNow(ALL_STORE_COLLECTIONS);

    const status = service.getStatus();
    expect(status.healthy).toBe(false);
    expect(status.lastError).toContain('chatMessages');
  });

  it('no guarda nada si solo cambió la colección que no cargó', async () => {
    const { internals, $transaction } =
      await bootWithFailing('treasuryExpense');

    await internals.persistNow(['treasuryExpenses']);

    expect($transaction).not.toHaveBeenCalled();
  });

  it('la transacción de guardado usa un timeout de 30 s', async () => {
    const { internals, $transaction } = await bootWithFailing('fair');

    await internals.persistNow(['spools']);

    expect($transaction).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 30_000,
    });
  });
});

describe('Características sin tabla o sin columna en la base', () => {
  afterEach(() => jest.restoreAllMocks());

  async function boot(missingPart: 'table' | 'column') {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const writes: string[] = [];
    const row = {
      id: 'sup-1',
      name: 'Remera',
      category: 'estampado',
      unit: 'u',
      quantity: 1,
      minStock: 0,
      unitPrice: 1,
      priceFromSettings: false,
      filamentType: null,
      resinType: null,
      supplier: null,
      priceHistory: [],
      updatedAt: new Date(),
    };
    const missing = () => Promise.reject(new Error('missing'));
    const model = (name: string) => ({
      findMany: (args?: { select?: unknown }) => {
        if (name === 'characteristic' && missingPart === 'table') {
          return missing();
        }
        if (name !== 'supply') return Promise.resolve([]);
        if (missingPart === 'column' && !args?.select) return missing();
        return Promise.resolve([row]);
      },
      findUnique: () => Promise.resolve(null),
      count: () => Promise.resolve(name === 'supply' ? 1 : 0),
      deleteMany: () => {
        writes.push(name);
        return Promise.resolve();
      },
      upsert: () => {
        writes.push(name);
        return Promise.resolve();
      },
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
    await persistence.persistAndConfirm(['characteristics', 'supplies']);
    return { persistence, writes };
  }

  it('sin la tabla arranca y no la guarda', async () => {
    const { persistence, writes } = await boot('table');
    expect(persistence.isCollectionAvailable('characteristics')).toBe(false);
    expect(persistence.isCollectionAvailable('supplies')).toBe(true);
    expect(writes).not.toContain('characteristic');
    expect(writes).toContain('supply');
  });

  it('sin la columna lee los insumos y no los guarda', async () => {
    const { persistence, writes } = await boot('column');
    const rows = await (
      persistence as unknown as {
        loadSupplies: () => Promise<{ name: string }[]>;
      }
    ).loadSupplies();
    expect(rows.map((item) => item.name)).toEqual(['Remera']);
    expect(persistence.isCollectionAvailable('supplies')).toBe(false);
    expect(writes).not.toContain('supply');
  });
});

describe('Productos y líneas sin las columnas de características', () => {
  afterEach(() => jest.restoreAllMocks());

  it('lee las columnas viejas y no guarda esas colecciones', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const selects: Record<string, string[]> = {};
    const model = (name: string) => ({
      findMany: (args?: {
        select?: object;
        include?: { items: { select?: object } };
      }) => {
        const select = args?.select ?? args?.include?.items.select;
        if (!select) return Promise.reject(new Error('missing column'));
        selects[name] = Object.keys(select);
        return Promise.resolve([]);
      },
    });
    const prisma = new Proxy(
      {},
      { get: (_t, name: string) => model(name) },
    ) as never;
    const persistence = new StorePersistenceService(
      { prisma } as never,
      new StoreService(),
      {} as never,
    );
    const internals = persistence as unknown as Record<
      string,
      () => Promise<unknown>
    >;
    for (const loader of [
      'loadProducts',
      'loadOrders',
      'loadQuotes',
      'loadRetailSales',
    ]) {
      await internals[loader]();
    }

    for (const collection of [
      'products',
      'orders',
      'quotes',
      'retailSales',
    ] as const) {
      expect(persistence.isCollectionAvailable(collection)).toBe(false);
    }
    expect(selects.product).toEqual(
      expect.arrayContaining(['id', 'stock', 'processMarginPercent']),
    );
    expect(selects.product).not.toContain('variantStock');
    expect(selects.order).toEqual(
      expect.arrayContaining(['productName', 'deliveredQuantity']),
    );
    expect(selects.order).not.toContain('characteristics');
    expect(selects.retailSale).not.toContain('characteristics');

    const guard = new SchemaReadyGuard(persistence);
    const request = (method: string, originalUrl: string) =>
      ({
        getType: () => 'http',
        switchToHttp: () => ({
          getRequest: () => ({ method, originalUrl }),
        }),
      }) as never;
    expect(() => guard.canActivate(request('PATCH', '/api/orders/1'))).toThrow(
      /falta actualizar la base/,
    );
    expect(guard.canActivate(request('GET', '/api/orders'))).toBe(true);
    expect(guard.canActivate(request('POST', '/api/customers'))).toBe(true);
  });
});
