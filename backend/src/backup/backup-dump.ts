import { Prisma, PrismaClient } from '@prisma/client';
import { BackupField, BackupModel } from './backup-schema';

export const DUMP_FORMAT_VERSION = 1;

const TRANSACTION_OPTIONS = {
  maxWait: 30_000,
  timeout: 5 * 60_000,
  isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
};

export type BackupRow = Record<string, unknown>;

export interface ModelDump {
  count: number;
  rows: BackupRow[];
  /** Filas (por índice) cuyo Json opcional es `null` de JSON y no de SQL. */
  jsonNulls?: Record<string, number[]>;
}

export interface BackupDump {
  formatVersion: number;
  createdAt: string;
  models: Record<string, ModelDump>;
}

export interface ModelDelegate {
  findMany(args?: unknown): Promise<BackupRow[]>;
  count(): Promise<number>;
  createMany(args: { data: BackupRow[] }): Promise<unknown>;
}

export function delegateOf(client: unknown, model: BackupModel): ModelDelegate {
  const key = model.name.charAt(0).toLowerCase() + model.name.slice(1);
  const delegate = (client as Record<string, ModelDelegate | undefined>)[key];
  if (!delegate) throw new Error(`Prisma no expone el modelo ${model.name}`);
  return delegate;
}

/** Lee todos los modelos dentro de una sola foto consistente de la base. */
export async function dumpDatabase(
  prisma: PrismaClient,
  models: BackupModel[],
  now = new Date(),
): Promise<BackupDump> {
  return prisma.$transaction(async (tx) => {
    const dump: BackupDump = {
      formatVersion: DUMP_FORMAT_VERSION,
      createdAt: now.toISOString(),
      models: {},
    };
    for (const model of models) {
      dump.models[model.name] = await dumpModel(delegateOf(tx, model), model);
    }
    if (!dump.models.AppSettings?.count) {
      throw new Error('La base está vacía (sin appSettings): no se respalda');
    }
    return dump;
  }, TRANSACTION_OPTIONS);
}

async function dumpModel(
  delegate: ModelDelegate,
  model: BackupModel,
): Promise<ModelDump> {
  const source = await delegate.findMany();
  const rows = source.map((row) =>
    Object.fromEntries(
      model.fields.map((field) => [
        field.name,
        encodeValue(field, row[field.name]),
      ]),
    ),
  );
  const jsonNulls: Record<string, number[]> = {};

  for (const field of model.fields) {
    if (field.type !== 'Json' || !field.optional) continue;
    if (!source.some((row) => row[field.name] === null)) continue;
    const found = await delegate.findMany({
      where: { [field.name]: { equals: Prisma.JsonNull } },
      select: Object.fromEntries(model.idFields.map((name) => [name, true])),
    });
    if (!found.length) continue;
    const idOf = (row: BackupRow) =>
      JSON.stringify(model.idFields.map((name) => row[name]));
    const ids = new Set(found.map(idOf));
    jsonNulls[field.name] = source.flatMap((row, index) =>
      ids.has(idOf(row)) ? [index] : [],
    );
  }

  return {
    count: rows.length,
    rows,
    ...(Object.keys(jsonNulls).length ? { jsonNulls } : {}),
  };
}

function encodeValue(field: BackupField, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  switch (field.type) {
    case 'DateTime':
      return (value as Date).toISOString();
    case 'BigInt':
    case 'Decimal':
      return (value as bigint).toString();
    case 'Bytes':
      return Buffer.from(value as Uint8Array).toString('base64');
    default:
      return value;
  }
}

function decodeValue(field: BackupField, value: unknown): unknown {
  switch (field.type) {
    case 'DateTime':
      return new Date(value as string);
    case 'BigInt':
      return BigInt(value as string);
    case 'Bytes':
      return Buffer.from(value as string, 'base64');
    default:
      return value;
  }
}

/** Filas listas para `createMany`. */
export function decodeRows(model: BackupModel, data: ModelDump): BackupRow[] {
  const fields = new Map(model.fields.map((field) => [field.name, field]));
  return data.rows.map((row, index) =>
    Object.fromEntries(
      Object.entries(row).map(([name, value]) => {
        const field = fields.get(name);
        if (!field) {
          throw new Error(
            `La copia tiene un campo desconocido: ${model.name}.${name}`,
          );
        }
        if (value !== null) return [name, decodeValue(field, value)];
        if (field.type !== 'Json') return [name, null];
        const isJsonNull =
          !field.optional || !!data.jsonNulls?.[name]?.includes(index);
        return [name, isJsonNull ? Prisma.JsonNull : Prisma.DbNull];
      }),
    ),
  );
}

export function parseDump(text: string): BackupDump {
  const dump = JSON.parse(text) as BackupDump;
  if (dump.formatVersion !== DUMP_FORMAT_VERSION || !dump.models) {
    throw new Error('Formato de copia no soportado');
  }
  for (const [name, model] of Object.entries(dump.models)) {
    if (model.rows.length !== model.count) {
      throw new Error(`La copia está incompleta en ${name}`);
    }
  }
  return dump;
}

/** Cantidad de filas por modelo, para comparar dos copias. */
export function dumpCounts(dump: BackupDump): string {
  return JSON.stringify(
    Object.keys(dump.models)
      .sort()
      .map((name) => [name, dump.models[name].rows.length]),
  );
}
