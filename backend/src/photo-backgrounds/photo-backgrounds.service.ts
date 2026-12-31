import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PhotoBackground } from '../common/interfaces';
import { ProductFilesCleanupService } from '../products/product-files-cleanup.service';
import { PhotoBackgroundRepository } from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import { FILE_STORAGE } from '../upload/file-storage.interface';
import type { FileStorage } from '../upload/file-storage.interface';
import { storedObjectPath } from '../upload/stored-object-path.util';
import { PhotoBackgroundDto } from './dto/photo-background.dto';

const NOT_READY_MESSAGE =
  'Todavía no se pueden guardar fondos: falta actualizar la base de datos y reiniciar la app.';
const MAX_NAME = 60;
/** Solo imágenes de la subida de fotos (`POST /upload`), no adjuntos. */
const IMAGE_PATH = /^products\/[^/]+\.(jpe?g|png|gif|webp)$/i;

/** Galería de fondos del editor de fotos (§32). */
@Injectable()
export class PhotoBackgroundsService {
  constructor(
    private readonly backgrounds: PhotoBackgroundRepository,
    private readonly persistence: StorePersistenceService,
    private readonly cleanup: ProductFilesCleanupService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  /** El más nuevo primero. */
  findAll(): PhotoBackground[] {
    return [...this.backgrounds.findAll()].reverse();
  }

  create(data: PhotoBackgroundDto): PhotoBackground {
    this.assertWritable();
    const url = data.url?.trim() ?? '';
    const path = storedObjectPath(url, this.storage.getBucketName() ?? '');
    if (!path || !IMAGE_PATH.test(path)) {
      throw new BadRequestException(
        'El fondo tiene que ser una imagen subida a Odell',
      );
    }
    // Reintentar un guardado que ya había llegado no crea otro.
    const saved = this.backgrounds.findByUrl(url);
    if (saved) return saved;
    const name = data.name?.trim().slice(0, MAX_NAME) || 'Fondo';
    return this.backgrounds.create({ name, url });
  }

  remove(id: string): void {
    this.assertWritable();
    const background = this.backgrounds.findById(id);
    if (!background) throw new NotFoundException('El fondo no existe');
    this.backgrounds.remove(id);
    this.cleanup.scheduleUrls(id, [background.url], ['photoBackgrounds']);
  }

  private assertWritable(): void {
    if (!this.persistence.isCollectionAvailable('photoBackgrounds')) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
  }
}
