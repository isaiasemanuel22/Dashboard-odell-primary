import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { toArParts } from '../common/utils/ar-date.util';
import { AppConfigService } from '../config/app-config.service';
import { BackupService } from './backup.service';

const TIME_ZONE = 'America/Argentina/Buenos_Aires';

@Injectable()
export class BackupScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(BackupScheduler.name);

  constructor(
    private readonly backup: BackupService,
    private readonly config: AppConfigService,
  ) {}

  @Cron('30 3 * * *', { timeZone: TIME_ZONE })
  daily(): Promise<void> {
    return this.backup.runDaily();
  }

  /** Si el dyno estaba reiniciando a las 3:30, hace la copia al arrancar. */
  onApplicationBootstrap(): void {
    if (this.config.isProduction && !this.config.backupEncryptionKey) {
      this.logger.warn(
        'Falta BACKUP_ENCRYPTION_KEY: NO se está respaldando la base (docs/RESPALDO.md)',
      );
      return;
    }
    const now = new Date();
    const { hour, minute } = toArParts(now);
    if (hour * 60 + minute < 3 * 60 + 30) return;
    void this.backup.runDaily(now);
  }
}
