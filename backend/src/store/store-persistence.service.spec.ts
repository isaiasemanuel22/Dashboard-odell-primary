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
