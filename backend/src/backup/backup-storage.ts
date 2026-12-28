import { getStorage } from 'firebase-admin/storage';

/** Lo mínimo que el respaldo necesita del almacenamiento. */
export interface BackupStorage {
  isAvailable(): boolean;
  save(name: string, data: Buffer): Promise<void>;
  read(name: string): Promise<Buffer>;
  exists(name: string): Promise<boolean>;
  list(prefix: string): Promise<string[]>;
  remove(name: string): Promise<void>;
}

export const BACKUP_STORAGE = Symbol('BACKUP_STORAGE');

/** Lo que se usa de `FirebaseAdminService`. */
export interface BackupFirebase {
  isEnabled(): boolean;
  getStorageBucket(): string | null;
}

/** Firebase Storage sin token de descarga ni acceso público. */
export class FirebaseBackupStorage implements BackupStorage {
  constructor(private readonly firebase: BackupFirebase) {}

  isAvailable(): boolean {
    return this.firebase.isEnabled() && !!this.firebase.getStorageBucket();
  }

  async save(name: string, data: Buffer): Promise<void> {
    await this.bucket()
      .file(name)
      .save(data, {
        resumable: false,
        contentType: 'application/octet-stream',
        metadata: { cacheControl: 'private, no-store' },
      });
  }

  async read(name: string): Promise<Buffer> {
    const [data] = await this.bucket().file(name).download();
    return data;
  }

  async exists(name: string): Promise<boolean> {
    const [exists] = await this.bucket().file(name).exists();
    return exists;
  }

  async list(prefix: string): Promise<string[]> {
    const [files] = await this.bucket().getFiles({ prefix });
    return files.map((file) => file.name);
  }

  async remove(name: string): Promise<void> {
    await this.bucket().file(name).delete();
  }

  private bucket() {
    const bucketName = this.firebase.getStorageBucket();
    if (!this.firebase.isEnabled() || !bucketName) {
      throw new Error('Firebase Storage no está configurado');
    }
    return getStorage().bucket(bucketName);
  }
}
