import { config as loadEnv } from 'dotenv';
import { readFileSync } from 'fs';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { FirebaseAdminService } from '../src/auth/firebase-admin.service';
import { decryptBackup, parseBackupKey } from '../src/backup/backup-crypto';
import { parseDump } from '../src/backup/backup-dump';
import {
  restoreDatabase,
  restoreTargetUrl,
} from '../src/backup/backup-restore';
import { isBackupName } from '../src/backup/backup-rotation';
import { readBackupModels } from '../src/backup/backup-schema';
import { FirebaseBackupStorage } from '../src/backup/backup-storage';
import type { AppConfigService } from '../src/config/app-config.service';
import { parseMysqlUrl } from '../src/prisma/db-url.util';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

const USAGE =
  'Uso: npm run backup:restore -- <archivo> | --from-storage <nombre>';

async function readFromStorage(name: string | undefined): Promise<Buffer> {
  if (!name || !isBackupName(name)) {
    throw new Error(
      'Nombre de copia inválido. Ej.: backups/daily/odell-2026-12-27.bin',
    );
  }
  const env = process.env;
  const firebase = new FirebaseAdminService({
    firebaseServiceAccountPath: env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim(),
    firebaseServiceAccountJson: env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim(),
    firebaseStorageBucket: env.FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    requireAuth: true,
  } as AppConfigService);
  return new FirebaseBackupStorage(firebase).read(name);
}

/** Restaura una copia en RESTORE_DATABASE_URL (base vacía con el esquema). */
async function main(): Promise<void> {
  const [first, second] = process.argv.slice(2);
  if (!first) throw new Error(USAGE);
  const target = restoreTargetUrl(process.env);
  const key = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY);
  const file =
    first === '--from-storage'
      ? await readFromStorage(second)
      : readFileSync(first);
  const dump = parseDump(decryptBackup(file, key));

  const prisma = new PrismaClient({
    adapter: new PrismaMariaDb(parseMysqlUrl(target)),
  });
  try {
    const counts = await restoreDatabase(prisma, readBackupModels(), dump);
    for (const [name, count] of Object.entries(counts)) {
      console.log(`${name}: ${count}`);
    }
    console.log(`Restaurada la copia del ${dump.createdAt}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
