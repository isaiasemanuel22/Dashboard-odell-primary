import { config as loadEnv } from 'dotenv';
import { writeFileSync } from 'fs';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { encryptBackup, parseBackupKey } from '../src/backup/backup-crypto';
import { dumpDatabase } from '../src/backup/backup-dump';
import { readBackupModels } from '../src/backup/backup-schema';
import { getDatabaseUrl, parseMysqlUrl } from '../src/prisma/db-url.util';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

/** `npm run backup:create -- <ruta>`: copia local cifrada de DATABASE_URL. */
async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path)
    throw new Error('Uso: npm run backup:create -- <ruta-del-archivo>');
  const key = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) throw new Error('Falta DATABASE_URL');

  const prisma = new PrismaClient({
    adapter: new PrismaMariaDb(parseMysqlUrl(databaseUrl)),
  });
  try {
    const dump = await dumpDatabase(prisma, readBackupModels());
    writeFileSync(path, encryptBackup(JSON.stringify(dump), key), {
      flag: 'wx',
    });
    for (const [name, model] of Object.entries(dump.models)) {
      console.log(`${name}: ${model.count}`);
    }
    console.log(`Copia guardada en ${path}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
