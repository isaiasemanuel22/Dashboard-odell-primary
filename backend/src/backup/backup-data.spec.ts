import { Prisma } from '@prisma/client';
import { dumpDatabase, parseDump } from './backup-dump';
import { restoreDatabase, restoreTargetUrl } from './backup-restore';
import {
  BackupModel,
  buildBackupModels,
  readBackupModels,
  sortByDependencies,
} from './backup-schema';
import { fakePrisma } from './backup.testing';

const models = readBackupModels();
const byName = new Map(models.map((model) => [model.name, model]));

const thing: BackupModel = {
  name: 'AppSettings',
  idFields: ['id'],
  dependsOn: [],
  fields: [
    { name: 'id', type: 'Int', optional: false },
    { name: 'price', type: 'Float', optional: false },
    { name: 'at', type: 'DateTime', optional: false },
    { name: 'none', type: 'DateTime', optional: true },
    { name: 'data', type: 'Json', optional: false },
    { name: 'extra', type: 'Json', optional: true },
    { name: 'big', type: 'BigInt', optional: true },
    { name: 'raw', type: 'Bytes', optional: true },
  ],
};

const row = (id: number, extra: unknown) => ({
  id,
  price: 0.1 + 0.2,
  at: new Date('2026-12-27T03:30:00.123Z'),
  none: null,
  data: { a: [null, 1e-7, 'x'], at: '2026-01-01T00:00:00.000Z' },
  extra,
  big: 9007199254740993n,
  raw: Buffer.from([0, 255]),
});

describe('modelos del respaldo', () => {
  it('cubre todos los modelos y columnas del datamodel', () => {
    const dmmf = Prisma.dmmf.datamodel.models;
    expect(models.map((m) => m.name).sort()).toEqual(
      dmmf.map((m) => m.name).sort(),
    );
    for (const model of dmmf) {
      expect(byName.get(model.name)!.fields.map((f) => f.name)).toEqual(
        model.fields.filter((f) => f.kind !== 'object').map((f) => f.name),
      );
      expect(byName.get(model.name)!.idFields.length).toBeGreaterThan(0);
    }
    expect(byName.get('UserRole')!.idFields).toEqual(['userId', 'roleId']);
    expect(
      byName.get('PrintJob')!.fields.find((f) => f.name === 'consumedSpools'),
    ).toEqual({ name: 'consumedSpools', type: 'Json', optional: true });
  });

  it('ordena por claves foráneas', () => {
    const position = (name: string) => models.findIndex((m) => m.name === name);
    const pairs = [
      ['Customer', 'Order'],
      ['Order', 'OrderItem'],
      ['Quote', 'QuoteItem'],
      ['RetailSale', 'RetailSaleItem'],
      ['AppRole', 'RolePermission'],
      ['WorkArea', 'RolePermission'],
      ['AppUser', 'UserRole'],
    ];
    for (const [parent, child] of pairs) {
      expect(position(parent)).toBeLessThan(position(child));
    }
    for (const model of models) {
      for (const parent of model.dependsOn) {
        expect(position(parent)).toBeLessThan(position(model.name));
      }
    }
  });

  it('rechaza ciclos y muchos a muchos implícitos', () => {
    expect(() =>
      sortByDependencies([{ ...thing, dependsOn: ['AppSettings'] }]),
    ).toThrow('ciclo');
    const object = (name: string, type: string) => ({
      name,
      kind: 'object',
      type,
    });
    expect(() =>
      buildBackupModels(
        [
          { name: 'A', fields: [object('bs', 'B')] },
          { name: 'B', fields: [object('as', 'A')] },
        ],
        'model A {\n  bs B[]\n}\nmodel B {\n  as A[]\n}\n',
      ),
    ).toThrow('muchos a muchos');
  });
});

describe('volcado y restauración', () => {
  const rows = () => [
    row(1, Prisma.DbNull),
    row(2, Prisma.JsonNull),
    row(3, { b: null }),
  ];

  async function dumpOf() {
    const source = fakePrisma([thing], { AppSettings: rows() });
    const dump = await dumpDatabase(source.prisma, [thing]);
    return { source, dump: parseDump(JSON.stringify(dump)) };
  }

  it('lee en una transacción RepeatableRead', async () => {
    const { source } = await dumpOf();
    expect(source.options).toEqual([
      expect.objectContaining({ isolationLevel: 'RepeatableRead' }),
    ]);
  });

  it('los tipos van y vuelven, sin confundir los dos null', async () => {
    const { dump } = await dumpOf();
    const target = fakePrisma([thing]);
    await expect(
      restoreDatabase(target.prisma, [thing], dump),
    ).resolves.toEqual({ AppSettings: 3 });

    const [first, second, third] = target.tables.AppSettings;
    expect(first).toEqual({ ...row(1, Prisma.DbNull) });
    expect(first.extra).toBe(Prisma.DbNull);
    expect(second.extra).toBe(Prisma.JsonNull);
    expect(third.extra).toEqual({ b: null });
  });

  it('trata como JSON null el de un Json obligatorio', async () => {
    const source = fakePrisma([thing], {
      AppSettings: [{ ...row(1, Prisma.DbNull), data: Prisma.JsonNull }],
    });
    const dump = await dumpDatabase(source.prisma, [thing]);
    const target = fakePrisma([thing]);
    await restoreDatabase(target.prisma, [thing], dump);
    expect(target.tables.AppSettings[0].data).toBe(Prisma.JsonNull);
  });

  it('aborta con la base vacía', async () => {
    await expect(
      dumpDatabase(fakePrisma(models).prisma, models),
    ).rejects.toThrow('vacía');
  });

  it('inserta en orden y en lotes', async () => {
    const customers = Array.from({ length: 450 }, (_, i) => ({ id: `c${i}` }));
    const source = fakePrisma(models, {
      AppSettings: [{ id: 1 }],
      OrderItem: [{ id: 'i1' }],
      Order: [{ id: 'o1' }],
      Customer: customers,
    });
    const dump = await dumpDatabase(source.prisma, models);
    // Los dobles no tienen todas las columnas: fechas y Json fuera.
    for (const model of Object.values(dump.models)) {
      model.rows = model.rows.map(({ id }) => ({ id }));
    }
    const target = fakePrisma(models);
    await restoreDatabase(target.prisma, models, dump);
    const order = target.calls.filter((name) => name !== 'AppSettings');
    expect(order).toEqual([
      'Customer',
      'Customer',
      'Customer',
      'Order',
      'OrderItem',
    ]);
  });

  it('se niega si el destino tiene una fila en cualquier tabla', async () => {
    const { dump } = await dumpOf();
    const target = fakePrisma(models, { AgentRun: [{ id: 'x' }] });
    await expect(restoreDatabase(target.prisma, models, dump)).rejects.toThrow(
      'no está vacía',
    );
    expect(target.calls).toEqual([]);
  });

  it('falla si las cantidades difieren', async () => {
    const { dump } = await dumpOf();
    const target = fakePrisma([thing]);
    const { appSettings } = target.prisma as unknown as {
      appSettings: { createMany: () => Promise<void> };
    };
    appSettings.createMany = () => Promise.resolve();
    await expect(restoreDatabase(target.prisma, [thing], dump)).rejects.toThrow(
      'incompleta',
    );
  });

  it('rechaza modelos o campos que el esquema no tiene, y copias cortadas', async () => {
    const { dump } = await dumpOf();
    await expect(
      restoreDatabase(fakePrisma(models).prisma, [], dump),
    ).rejects.toThrow('no están en el esquema');
    dump.models.AppSettings.rows[0].otro = 1;
    await expect(
      restoreDatabase(fakePrisma([thing]).prisma, [thing], dump),
    ).rejects.toThrow('campo desconocido');
    dump.models.AppSettings.count = 9;
    expect(() => parseDump(JSON.stringify(dump))).toThrow('incompleta');
  });
});

describe('destino de la restauración', () => {
  const app = 'mysql://app:secreto@localhost:3306/odell';

  it('exige RESTORE_DATABASE_URL y nunca usa DATABASE_URL', () => {
    expect(() => restoreTargetUrl({ DATABASE_URL: app })).toThrow(
      'Falta RESTORE_DATABASE_URL',
    );
  });

  it.each([
    app,
    'mysql://otro:clave@127.0.0.1/odell',
    'mysql://otro:clave@LOCALHOST:3306/ODELL?ssl=true',
  ])('se niega si es la misma base (%#)', (target) => {
    expect(() =>
      restoreTargetUrl({ DATABASE_URL: app, RESTORE_DATABASE_URL: target }),
    ).toThrow('misma base');
  });

  it.each([
    'mysql://app:secreto@localhost:3306/odell_restore',
    'mysql://app:secreto@localhost:3307/odell',
    'mysql://app:secreto@otrohost:3306/odell',
  ])('acepta otra base (%#)', (target) => {
    expect(
      restoreTargetUrl({ DATABASE_URL: app, RESTORE_DATABASE_URL: target }),
    ).toBe(target);
  });

  it('no repite la URL si es inválida', () => {
    expect(() =>
      restoreTargetUrl({ RESTORE_DATABASE_URL: 'mysql://u:secreto@' }),
    ).toThrow(/^URL de base de datos inválida$/);
  });
});
