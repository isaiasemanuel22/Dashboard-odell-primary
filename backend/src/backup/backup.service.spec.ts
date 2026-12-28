import { Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { AlertsNotifier } from '../alerts/alerts-notifier';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../prisma/prisma.service';
import { expiredBackups, DAILY_FOLDER } from './backup-rotation';
import { BackupModel } from './backup-schema';
import { BackupScheduler } from './backup.scheduler';
import { BackupService } from './backup.service';
import { fakePrisma, MemoryStorage } from './backup.testing';

// `@nestjs/schedule` es solo ESM y Jest no lo carga.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

const model: BackupModel = {
  name: 'AppSettings',
  idFields: ['id'],
  dependsOn: [],
  fields: [{ name: 'id', type: 'Int', optional: false }],
};

// 2026-12-27 10:00 en Argentina.
const NOW = new Date('2026-12-27T13:00:00Z');
const DAILY = 'backups/daily/odell-2026-12-27.bin';
const MONTHLY = 'backups/monthly/odell-2026-12.bin';

function setup(rows: Record<string, unknown>[] = [{ id: 1 }]) {
  const config = {
    isProduction: true,
    backupEncryptionKey: randomBytes(32).toString('base64') as
      string | undefined,
  };
  const db = fakePrisma([model], { AppSettings: rows });
  const logs = new Set<string>();
  Object.assign(db.prisma, {
    notificationLog: {
      findUnique: ({ where }: { where: { dedupeKey: string } }) =>
        Promise.resolve(logs.has(where.dedupeKey) ? {} : null),
      create: ({ data }: { data: { dedupeKey: string } }) =>
        Promise.resolve(logs.add(data.dedupeKey)),
    },
  });
  const prisma = { isConfigured: () => true, prisma: db.prisma };
  const notifier = { notifyOwnerEmail: jest.fn().mockResolvedValue(undefined) };
  const storage = new MemoryStorage();
  const build = () =>
    new BackupService(
      config as AppConfigService,
      prisma as unknown as PrismaService,
      notifier as unknown as AlertsNotifier,
      storage,
      () => [model],
    );
  return { config, prisma, notifier, storage, build, service: build() };
}

const oldDaily = (n: number) =>
  `backups/daily/odell-2026-10-${String(n).padStart(2, '0')}.bin`;

let warn: jest.SpyInstance;

beforeAll(() => {
  const silent = () => undefined;
  jest.spyOn(Logger.prototype, 'log').mockImplementation(silent);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(silent);
  warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(silent);
});

describe('BackupService', () => {
  it('sube la diaria y la mensual, y las verifica', async () => {
    const { service, storage, notifier } = setup();
    await service.runDaily(NOW);
    expect([...storage.files.keys()]).toEqual([DAILY, MONTHLY]);
    expect(storage.read.mock.calls).toEqual([[DAILY], [MONTHLY]]);
    expect(notifier.notifyOwnerEmail).not.toHaveBeenCalled();
  });

  it('usa la fecha argentina en el nombre', async () => {
    const { service, storage } = setup();
    await service.runDaily(new Date('2027-01-01T02:00:00Z'));
    expect([...storage.files.keys()]).toEqual([
      'backups/daily/odell-2026-12-31.bin',
      MONTHLY,
    ]);
  });

  it('no pisa una mensual que ya existe ni repite la diaria', async () => {
    const { service, storage } = setup();
    storage.files.set(MONTHLY, Buffer.from('primera del mes'));
    await service.runDaily(NOW);
    await service.runDaily(NOW);
    expect(storage.save.mock.calls.map(([name]) => name)).toEqual([DAILY]);
    expect(storage.files.get(MONTHLY)!.toString()).toBe('primera del mes');
  });

  it('no superpone ejecuciones', async () => {
    const { service, storage } = setup();
    await Promise.all([service.runDaily(NOW), service.runDaily(NOW)]);
    expect(storage.save).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['fuera de producción', { isProduction: false }],
    ['sin clave', { backupEncryptionKey: undefined }],
  ])('no toca nada %s', async (_name, change) => {
    const { service, storage, config } = setup();
    Object.assign(config, change);
    await service.runDaily(NOW);
    expect(storage.exists).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('no corre sin base o sin Firebase', () => {
    const { service, storage, prisma } = setup();
    storage.available = false;
    expect(service.isEnabled()).toBe(false);
    storage.available = true;
    prisma.isConfigured = () => false;
    expect(service.isEnabled()).toBe(false);
  });

  it('rota después de verificar: 30 diarias y 12 mensuales', async () => {
    const { service, storage } = setup();
    for (let n = 1; n <= 31; n++) {
      storage.files.set(oldDaily(n), Buffer.from('x'));
    }
    for (let n = 1; n <= 12; n++) {
      const month = String(n).padStart(2, '0');
      storage.files.set(
        `backups/monthly/odell-2025-${month}.bin`,
        Buffer.from('x'),
      );
    }
    const foreign = [
      'backups/daily/odell-2020-01-01.bin.bak',
      'backups/daily/sub/odell-2020-01-01.bin',
      'backups/daily/notas.txt',
      'backups/monthly/odell-2020-01-01.bin',
    ];
    for (const name of foreign) storage.files.set(name, Buffer.from('x'));

    await service.runDaily(NOW);

    expect(storage.remove.mock.calls.map(([name]) => name).sort()).toEqual([
      oldDaily(1),
      oldDaily(2),
      'backups/monthly/odell-2025-01.bin',
    ]);
    for (const name of foreign) expect(storage.files.has(name)).toBe(true);
    expect(
      expiredBackups([...storage.files.keys()], DAILY_FOLDER),
    ).toHaveLength(0);
  });

  it('si no verifica, no rota, saca lo subido y avisa', async () => {
    const { service, storage, notifier } = setup();
    for (let n = 1; n <= 31; n++) {
      storage.files.set(oldDaily(n), Buffer.from('x'));
    }
    storage.read.mockResolvedValue(Buffer.from('roto'));
    await service.runDaily(NOW);
    expect(storage.list).not.toHaveBeenCalled();
    expect(storage.remove.mock.calls).toEqual([[DAILY]]);
    expect(storage.files.size).toBe(31);
    expect(notifier.notifyOwnerEmail).toHaveBeenCalledTimes(1);
  });

  it('un fallo al rotar no invalida la copia ni avisa', async () => {
    const { service, storage, notifier } = setup();
    storage.list.mockRejectedValue(new Error('sin permiso'));
    await expect(service.runDaily(NOW)).resolves.toBeUndefined();
    expect(storage.files.has(DAILY)).toBe(true);
    expect(notifier.notifyOwnerEmail).not.toHaveBeenCalled();
  });

  it('con la base vacía no sube ni rota', async () => {
    const { service, storage } = setup([]);
    await service.runDaily(NOW);
    expect(storage.save).not.toHaveBeenCalled();
    expect(storage.list).not.toHaveBeenCalled();
  });

  it('avisa una sola vez por día, aun tras reiniciar, y sin datos', async () => {
    const { service, build, storage, notifier, config } = setup();
    storage.save.mockRejectedValue(new Error('detalle interno'));
    await service.runDaily(NOW);
    await service.runDaily(NOW);
    await build().runDaily(NOW);
    expect(notifier.notifyOwnerEmail).toHaveBeenCalledTimes(1);
    const sent = JSON.stringify(notifier.notifyOwnerEmail.mock.calls);
    expect(sent).not.toContain('detalle interno');
    expect(sent).not.toContain(config.backupEncryptionKey);
  });
});

describe('BackupScheduler', () => {
  afterEach(() => jest.useRealTimers());

  function boot(iso: string, change: object = {}) {
    jest.useFakeTimers({ now: new Date(iso) });
    const { config } = setup();
    Object.assign(config, change);
    const backup = {
      runDaily: jest.fn().mockReturnValue(new Promise(() => 0)),
    };
    const scheduler = new BackupScheduler(
      backup as unknown as BackupService,
      config as AppConfigService,
    );
    // No devuelve promesa: el arranque no espera la copia.
    expect(scheduler.onApplicationBootstrap()).toBeUndefined();
    return backup.runDaily;
  }

  it('al arrancar después de las 3:30 AR recupera la copia', () => {
    expect(boot('2026-12-27T06:30:00Z')).toHaveBeenCalledTimes(1);
  });

  it('antes de las 3:30 AR espera al cron', () => {
    expect(boot('2026-12-27T06:29:00Z')).not.toHaveBeenCalled();
  });

  it('en producción sin clave solo avisa en el log', () => {
    expect(
      boot('2026-12-27T13:00:00Z', { backupEncryptionKey: undefined }),
    ).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('BACKUP_ENCRYPTION_KEY'),
    );
  });
});
