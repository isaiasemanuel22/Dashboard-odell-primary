import { Prisma, PrismaClient } from '@prisma/client';
import { BackupModel } from './backup-schema';
import { BackupStorage } from './backup-storage';

type Row = Record<string, unknown>;

/** Doble de Prisma: tablas en memoria, con `null` de JSON y de SQL. */
export function fakePrisma(
  models: BackupModel[],
  tables: Record<string, Row[]> = {},
) {
  const calls: string[] = [];
  const options: unknown[] = [];
  const client: Record<string, unknown> = {};

  for (const model of models) {
    const key = model.name.charAt(0).toLowerCase() + model.name.slice(1);
    const rows = (tables[model.name] ??= []);
    const read = (row: Row) =>
      Object.fromEntries(
        Object.entries(row).map(([name, value]) => [
          name,
          value === Prisma.JsonNull || value === Prisma.DbNull ? null : value,
        ]),
      );
    client[key] = {
      findMany: (args?: { where?: Record<string, unknown> }) => {
        const [field] = Object.keys(args?.where ?? {});
        const found = field
          ? rows.filter((row) => row[field] === Prisma.JsonNull)
          : rows;
        return Promise.resolve(found.map(read));
      },
      count: () => Promise.resolve(rows.length),
      createMany: ({ data }: { data: Row[] }) => {
        calls.push(model.name);
        rows.push(...data);
        return Promise.resolve({ count: data.length });
      },
    };
  }

  client.$transaction = (
    run: (tx: unknown) => Promise<unknown>,
    transactionOptions?: unknown,
  ) => {
    options.push(transactionOptions);
    return run(client);
  };

  return {
    prisma: client as unknown as PrismaClient,
    tables,
    calls,
    options,
  };
}

export class MemoryStorage implements BackupStorage {
  readonly files = new Map<string, Buffer>();
  available = true;
  isAvailable = () => this.available;
  save = jest.fn((name: string, data: Buffer) => {
    this.files.set(name, data);
    return Promise.resolve();
  });
  read = jest.fn((name: string) => Promise.resolve(this.files.get(name)!));
  exists = jest.fn((name: string) => Promise.resolve(this.files.has(name)));
  list = jest.fn((prefix: string) =>
    Promise.resolve([...this.files.keys()].filter((n) => n.startsWith(prefix))),
  );
  remove = jest.fn((name: string) => {
    this.files.delete(name);
    return Promise.resolve();
  });
}
