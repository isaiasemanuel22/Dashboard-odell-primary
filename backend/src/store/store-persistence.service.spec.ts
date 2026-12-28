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
    /** Modelos cuyo deleteMany falla mientras estén acá. */
    const failingWrites = new Set<string>();
    const model = (name: string) => ({
      findMany: () =>
        name === failingModel
          ? Promise.reject(new Error('Unknown column'))
          : Promise.resolve([]),
      findUnique: () => Promise.resolve(null),
      deleteMany: () => {
        if (failingWrites.has(name)) {
          return Promise.reject(new Error(`sin tabla ${name}`));
        }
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
    return { db, deleted, failingWrites, $transaction };
  }

  async function bootWithFailing(failingModel: string) {
    const { db, deleted, failingWrites, $transaction } = createDb(failingModel);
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
    return { service, internals, deleted, failingWrites, $transaction };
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

  it('una secundaria que falla al guardar se reintenta sola hasta andar', async () => {
    jest.useFakeTimers();
    const { service, internals, deleted, failingWrites, $transaction } =
      await bootWithFailing('ninguno');
    failingWrites.add('spool');

    await internals.persistNow(['spools', 'fairs']);

    expect(service.getStatus().healthy).toBe(false);
    expect(service.getStatus().lastError).toContain('bobinas');
    expect(deleted).toEqual(['fair']);

    failingWrites.clear();
    deleted.length = 0;
    await jest.advanceTimersByTimeAsync(400);

    expect($transaction).toHaveBeenCalledTimes(2);
    expect(deleted).toEqual(['spool']);
    expect(service.getStatus()).toMatchObject({
      healthy: true,
      lastError: null,
      pending: false,
    });
  });

  it('la transacción de guardado usa un timeout de 30 s', async () => {
    const { internals, $transaction } = await bootWithFailing('fair');

    await internals.persistNow(['spools']);

    expect($transaction).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 30_000,
    });
  });
});

describe('StorePersistenceService reintentos', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const saved = (internals: Internals, call: number) => {
    const calls = internals.saveStatePartial.mock.calls as [
      unknown,
      string[],
    ][];
    return [...calls[call][1]].sort();
  };

  it('guardar bien otra colección no borra el error de la que sigue fallando', async () => {
    const { service, internals } = createService();
    internals.saveStatePartial
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(undefined);

    await internals.persistNow(['fairs']);
    await internals.persistNow(['orders']);

    expect(service.getStatus().healthy).toBe(false);
    expect(service.getStatus().lastError).toBe('boom');

    await jest.advanceTimersByTimeAsync(400);
    expect(service.getStatus().healthy).toBe(true);
    expect(service.getStatus().lastError).toBeNull();
  });

  it('sigue reintentando con esperas crecientes y 60 s como tope', async () => {
    const { internals } = createService();
    internals.saveStatePartial.mockRejectedValue(new Error('boom'));

    await internals.persistNow(['orders']);

    const delays = [400, 2_000, 10_000, 30_000, 60_000, 60_000, 60_000];
    for (const [index, delay] of delays.entries()) {
      await jest.advanceTimersByTimeAsync(delay - 1);
      expect(internals.saveStatePartial).toHaveBeenCalledTimes(index + 1);
      await jest.advanceTimersByTimeAsync(1);
      expect(internals.saveStatePartial).toHaveBeenCalledTimes(index + 2);
    }
  });

  it('la espera vuelve a 400 ms después de recuperarse', async () => {
    const { internals } = createService();
    internals.saveStatePartial
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(undefined);

    await internals.persistNow(['orders']);
    await jest.advanceTimersByTimeAsync(2_400);
    expect(internals.saveStatePartial).toHaveBeenCalledTimes(3);

    await internals.persistNow(['orders']);
    await jest.advanceTimersByTimeAsync(400);
    expect(internals.saveStatePartial).toHaveBeenCalledTimes(5);
  });

  it('un cambio nuevo no espera el reintento largo y va con lo pendiente', async () => {
    const { service, internals } = createService();
    internals.saveStatePartial.mockRejectedValue(new Error('boom'));
    await internals.persistNow(['fairs']);
    await jest.advanceTimersByTimeAsync(12_400);
    expect(internals.saveStatePartial).toHaveBeenCalledTimes(4);
    internals.saveStatePartial.mockResolvedValue(undefined);

    service.schedulePersist(['orders']);
    await jest.advanceTimersByTimeAsync(200);
    service.schedulePersist(['quotes']);
    await jest.advanceTimersByTimeAsync(200);

    expect(internals.saveStatePartial).toHaveBeenCalledTimes(5);
    expect(saved(internals, 4)).toEqual(['fairs', 'orders', 'quotes']);
    expect(service.getStatus().healthy).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('al cerrar hace un último intento y no deja timers', async () => {
    const { service, internals } = createService();
    internals.saveStatePartial.mockRejectedValue(new Error('boom'));
    await internals.persistNow(['orders']);

    await service.onApplicationShutdown();
    service.schedulePersist(['quotes']);

    expect(internals.saveStatePartial).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('MySQL no disponible al arrancar queda unhealthy', async () => {
    const service = new StorePersistenceService(
      {
        $connect: () => Promise.reject(new Error('ECONNREFUSED')),
      } as never,
      { applySeed: jest.fn() } as never,
      { databaseUrl: 'mysql://x', requireDatabase: false } as never,
    );

    await service.onModuleInit();

    expect(service.getStatus()).toMatchObject({
      healthy: false,
      lastError: 'ECONNREFUSED',
    });
  });
});
