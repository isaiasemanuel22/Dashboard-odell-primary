import { Inject, Injectable, Logger } from '@nestjs/common';
import { Product } from '../common/interfaces';
import { AppConfigService } from '../config/app-config.service';
import { StorePersistenceService } from '../store/store-persistence.service';
import {
  ALL_STORE_COLLECTIONS,
  StoreCollection,
} from '../store/store.collections';
import { StoreService } from '../store/store.service';
import { FILE_STORAGE } from '../upload/file-storage.interface';
import type { FileStorage } from '../upload/file-storage.interface';
import { storedObjectPath } from '../upload/stored-object-path.util';

/** Las fotos y adjuntos de un producto. */
export function productFileUrls(product: Product): string[] {
  return [
    ...(product.images ?? []),
    ...(product.attachments ?? []).map((attachment) => attachment.url),
  ];
}

/**
 * Borra de Storage los archivos que nada más use: los de un producto o un fondo
 * eliminado, y los que se quitaron o reemplazaron al guardar un producto (§2.4).
 * Ante cualquier duda no borra: un archivo huérfano no rompe nada.
 */
@Injectable()
export class ProductFilesCleanupService {
  private readonly logger = new Logger(ProductFilesCleanupService.name);

  constructor(
    private readonly store: StoreService,
    private readonly persistence: StorePersistenceService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  /** Corre en segundo plano y nunca lanza. */
  schedule(removed: Product): void {
    this.scheduleUrls(removed.id, productFileUrls(removed), [
      'products',
      'tiendanubeLinks',
    ]);
  }

  /**
   * Borra archivos ya quitados en `collections`, si nada más los usa.
   * Corre en segundo plano y nunca lanza.
   */
  scheduleUrls(
    id: string,
    urls: string[],
    collections: StoreCollection[],
  ): void {
    void this.cleanUp(id, urls, collections).catch((error) =>
      this.logger.error(
        `No se pudieron borrar los archivos de ${id}: ${this.errorMessage(error)}`,
      ),
    );
  }

  private async cleanUp(
    id: string,
    urls: string[],
    collections: StoreCollection[],
  ): Promise<void> {
    const paths = this.ownObjectPaths(urls);
    if (!paths.length) return;

    const saved = await this.persistence.persistAndConfirm(collections);
    if (!saved) {
      this.logger.warn(
        `No se borran los archivos de ${id}: el cambio no quedó guardado`,
      );
      return;
    }

    for (const path of paths) {
      // Se comprueba justo antes de borrar: entre archivo y archivo hay esperas.
      if (!this.canCheckUsage() || this.isInUse(path)) continue;
      // La base local y la de producción comparten el bucket.
      if (!this.config.isProduction) {
        this.logger.log(`Fuera de producción: se habría borrado ${path}`);
        continue;
      }
      try {
        await this.storage.deleteStoredObject(path);
      } catch (error) {
        this.logger.error(
          `No se pudo borrar ${path}: ${this.errorMessage(error)}`,
        );
      }
    }
  }

  private ownObjectPaths(urls: string[]): string[] {
    const bucket = this.storage.getBucketName();
    if (!bucket) return [];
    const paths = urls
      .map((url) => storedObjectPath(url, bucket))
      .filter((path): path is string => path !== null);
    return [...new Set(paths)];
  }

  /** false si en memoria faltan datos: el archivo podría estar en uso ahí. */
  private canCheckUsage(): boolean {
    if (this.config.isProduction && !this.persistence.getStatus().dbEnabled) {
      return false;
    }
    return ALL_STORE_COLLECTIONS.every((collection) =>
      this.persistence.isCollectionAvailable(collection),
    );
  }

  /** Busca la ruta en todo el estado, así no depende de una lista de campos. */
  private isInUse(path: string): boolean {
    const state = JSON.stringify(this.store.toState());
    const decoded = state.replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
      try {
        return decodeURIComponent(encoded);
      } catch {
        return encoded.replace(/%2f/gi, '/');
      }
    });
    return (
      state.includes(path) ||
      state.includes(encodeURIComponent(path)) ||
      decoded.includes(path)
    );
  }

  private errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return message.replace(/https?:\/\/\S+/g, '[url]');
  }
}
