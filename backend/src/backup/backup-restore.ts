import { PrismaClient } from '@prisma/client';
import { parseMysqlUrl } from '../prisma/db-url.util';
import { BackupDump, decodeRows, delegateOf } from './backup-dump';
import { BackupModel } from './backup-schema';

const BATCH_SIZE = 200;
const TRANSACTION_OPTIONS = { maxWait: 30_000, timeout: 15 * 60_000 };

function targetKey(url: string): string {
  let config: ReturnType<typeof parseMysqlUrl>;
  try {
    config = parseMysqlUrl(url);
  } catch {
    // Sin el mensaje original: podría repetir la URL con su contraseña.
    throw new Error('URL de base de datos inválida');
  }
  const host = config.host.toLowerCase();
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(host);
  const database = decodeURIComponent(config.database).toLowerCase();
  return `${local ? 'localhost' : host}:${config.port}/${database}`;
}

/** La restauración solo escribe en RESTORE_DATABASE_URL, nunca en la app. */
export function restoreTargetUrl(env: NodeJS.ProcessEnv): string {
  const target = env.RESTORE_DATABASE_URL?.trim();
  if (!target) {
    throw new Error('Falta RESTORE_DATABASE_URL (la base vacía de destino)');
  }
  const source = env.DATABASE_URL?.trim();
  const key = targetKey(target);
  if (source && targetKey(source) === key) {
    throw new Error(
      'RESTORE_DATABASE_URL apunta a la misma base que DATABASE_URL: no se restaura',
    );
  }
  return target;
}

/** Inserta la copia en una base vacía. Nunca borra ni pisa. */
export async function restoreDatabase(
  prisma: PrismaClient,
  models: BackupModel[],
  dump: BackupDump,
): Promise<Record<string, number>> {
  const known = new Set(models.map((model) => model.name));
  const unknown = Object.keys(dump.models).filter((name) => !known.has(name));
  if (unknown.length) {
    throw new Error(
      `La copia tiene modelos que no están en el esquema: ${unknown.join(', ')}`,
    );
  }

  return prisma.$transaction(async (tx) => {
    for (const model of models) {
      if (await delegateOf(tx, model).count()) {
        throw new Error(
          `La base de destino no está vacía (${model.name}): no se restaura`,
        );
      }
    }

    // `models` ya viene en orden de claves foráneas.
    for (const model of models) {
      const data = dump.models[model.name];
      if (!data?.rows.length) continue;
      const rows = decodeRows(model, data);
      for (let start = 0; start < rows.length; start += BATCH_SIZE) {
        await delegateOf(tx, model).createMany({
          data: rows.slice(start, start + BATCH_SIZE),
        });
      }
    }

    const counts: Record<string, number> = {};
    for (const model of models) {
      const expected = dump.models[model.name]?.rows.length ?? 0;
      const actual = await delegateOf(tx, model).count();
      if (actual !== expected) {
        throw new Error(
          `Restauración incompleta en ${model.name}: ${actual} de ${expected}`,
        );
      }
      counts[model.name] = actual;
    }
    return counts;
  }, TRANSACTION_OPTIONS);
}
