import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AlertsNotifier } from '../alerts/alerts-notifier';
import { arTodayKey } from '../common/utils/ar-date.util';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../prisma/prisma.service';
import { decryptBackup, encryptBackup, parseBackupKey } from './backup-crypto';
import { dumpCounts, dumpDatabase, parseDump } from './backup-dump';
import {
  DAILY_FOLDER,
  dailyName,
  expiredBackups,
  MONTHLY_FOLDER,
  monthlyName,
} from './backup-rotation';
import { BackupModel, BACKUP_MODELS } from './backup-schema';
import { BACKUP_STORAGE } from './backup-storage';
import type { BackupStorage } from './backup-storage';

/** Copia diaria cifrada de la base en Firebase Storage. */
@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  private running: Promise<void> | null = null;
  private alertedDay: string | null = null;

  constructor(
    private readonly config: AppConfigService,
    private readonly prismaService: PrismaService,
    private readonly notifier: AlertsNotifier,
    @Inject(BACKUP_STORAGE) private readonly storage: BackupStorage,
    @Inject(BACKUP_MODELS) private readonly models: () => BackupModel[],
  ) {}

  /** Fuera de producción no sube ni borra nada: el bucket puede ser el real. */
  isEnabled(): boolean {
    return (
      this.config.isProduction &&
      !!this.config.backupEncryptionKey &&
      this.prismaService.isConfigured() &&
      this.storage.isAvailable()
    );
  }

  /** Hace las copias que falten de hoy y del mes. No lanza errores. */
  runDaily(now = new Date()): Promise<void> {
    if (!this.isEnabled()) return Promise.resolve();
    this.running ??= this.execute(now).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async execute(now: Date): Promise<void> {
    const today = arTodayKey(now);
    try {
      const missing: string[] = [];
      for (const name of [dailyName(today), monthlyName(today)]) {
        if (!(await this.storage.exists(name))) missing.push(name);
      }
      if (!missing.length) return;

      const key = parseBackupKey(this.config.backupEncryptionKey);
      const dump = await dumpDatabase(
        this.prismaService.prisma,
        this.models(),
        now,
      );
      const file = encryptBackup(JSON.stringify(dump), key);
      for (const name of missing) {
        await this.uploadVerified(name, file, key, dumpCounts(dump));
        this.logger.log(`Copia verificada: ${name}`);
      }
    } catch (error) {
      this.logger.error(`El respaldo falló: ${errorMessage(error)}`);
      await this.alertFailure(today, now);
      return;
    }
    await this.rotate();
  }

  private async uploadVerified(
    name: string,
    file: Buffer,
    key: Buffer,
    counts: string,
  ): Promise<void> {
    await this.storage.save(name, file);
    try {
      const stored = await this.storage.read(name);
      if (dumpCounts(parseDump(decryptBackup(stored, key))) !== counts) {
        throw new Error('las cantidades no coinciden');
      }
    } catch (error) {
      // Se saca lo recién subido para que no cuente como la copia del día.
      await this.storage.remove(name).catch(() => undefined);
      throw new Error(`No se pudo verificar ${name}: ${errorMessage(error)}`);
    }
  }

  private async rotate(): Promise<void> {
    for (const folder of [DAILY_FOLDER, MONTHLY_FOLDER]) {
      try {
        const names = await this.storage.list(folder.prefix);
        for (const name of expiredBackups(names, folder)) {
          await this.storage.remove(name);
        }
      } catch (error) {
        this.logger.error(
          `No se pudieron rotar las copias de ${folder.prefix}: ${errorMessage(error)}`,
        );
      }
    }
  }

  /** Como mucho un email por día, aunque el dyno se reinicie. */
  private async alertFailure(today: string, now: Date): Promise<void> {
    if (this.alertedDay === today) return;
    const dedupeKey = `backup-failed:${today}`;
    try {
      // Si la base es lo que falla, igual hay que avisar.
      const sent = await this.prismaService.prisma.notificationLog
        .findUnique({ where: { dedupeKey } })
        .catch(() => null);
      if (sent) return;

      const text =
        `El respaldo diario de la base falló el ${today}. ` +
        'Revisá los logs del servidor.';
      await this.notifier.notifyOwnerEmail(
        'Odell: falló el respaldo diario',
        `<p>${text}</p>`,
        text,
      );
      this.alertedDay = today;

      await this.prismaService.prisma.notificationLog
        .create({
          data: {
            id: randomUUID(),
            kind: 'backup-failed',
            dedupeKey,
            channel: 'email',
            sentAt: now,
          },
        })
        .catch(() => undefined);
    } catch (error) {
      this.logger.error(`No se pudo avisar la falla: ${errorMessage(error)}`);
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
