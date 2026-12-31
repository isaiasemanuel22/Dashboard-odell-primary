export interface StoredFile {
  filename: string;
  publicUrl: string;
  absolutePath: string;
}

/** Lo que dice la metadata de un objeto ya subido. */
export interface StoredObjectInfo {
  contentType: string;
  size: number;
}

export interface FileStorage {
  readonly uploadsDir: string;
  ensureReady(): void;
  /** Bucket configurado; null sin Storage. */
  getBucketName(): string | null;
  saveUploadedFile(
    file: Express.Multer.File,
    folder?: string,
  ): Promise<StoredFile>;
  /** Borra el temporal local de una subida. */
  deleteFile(absolutePath: string): void;
  /** Metadata de un objeto ya subido; null si no existe. */
  getStoredObjectInfo(objectPath: string): Promise<StoredObjectInfo | null>;
  readStoredObject(objectPath: string): Promise<Buffer>;
  /** Borra un objeto ya subido; si no existe, no es un error. */
  deleteStoredObject(objectPath: string): Promise<void>;
}

export const FILE_STORAGE = Symbol('FILE_STORAGE');
