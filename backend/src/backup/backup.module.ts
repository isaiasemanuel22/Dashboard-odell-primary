import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { FirebaseAdminService } from '../auth/firebase-admin.service';
import { BACKUP_MODELS, readBackupModels } from './backup-schema';
import { BACKUP_STORAGE, FirebaseBackupStorage } from './backup-storage';
import { BackupScheduler } from './backup.scheduler';
import { BackupService } from './backup.service';

/** `ScheduleModule.forRoot()` ya lo registra `AlertsModule`. */
@Module({
  imports: [AlertsModule],
  providers: [
    {
      provide: BACKUP_STORAGE,
      useFactory: (firebase: FirebaseAdminService) =>
        new FirebaseBackupStorage(firebase),
      inject: [FirebaseAdminService],
    },
    { provide: BACKUP_MODELS, useValue: readBackupModels },
    BackupService,
    BackupScheduler,
  ],
})
export class BackupModule {}
