import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Post,
  Query,
  ServiceUnavailableException,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { FILE_STORAGE } from './file-storage.interface';
import type { FileStorage, StoredObjectInfo } from './file-storage.interface';
import { storedObjectPath } from './stored-object-path.util';
import { ensureUploadsDir } from './upload.paths';
import {
  isAllowedImageExtension,
  resolveAttachmentFolder,
  validateUploadedAttachment,
  validateUploadedImage,
} from './upload.validation';

/** Los únicos tipos que se devuelven: nunca svg ni html. */
const SERVED_IMAGE_TYPES = /^image\/(jpeg|png|gif|webp)$/;
const MAX_SERVED_BYTES = 25 * 1024 * 1024;

interface StoredReadRules {
  isAllowedPath: (path: string) => boolean;
  isAllowedType?: (contentType: string) => boolean;
  invalid: string;
  wrongType?: string;
  missing: string;
  tooBig: string;
}

@Controller('upload')
export class UploadController {
  constructor(@Inject(FILE_STORAGE) private readonly storage: FileStorage) {}

  /**
   * Una imagen ya subida, para que el editor de fotos lea sus píxeles (el
   * depósito no responde con CORS).
   */
  @Get('image')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=3600')
  async readImage(@Query('url') url?: string): Promise<StreamableFile> {
    const { data, info } = await this.readStored(url, {
      isAllowedPath: isAllowedImageExtension,
      isAllowedType: (type) => SERVED_IMAGE_TYPES.test(type),
      invalid: 'No es una imagen guardada en Odell',
      wrongType: 'El archivo no es una imagen',
      missing: 'La imagen ya no está',
      tooBig: 'La imagen es demasiado grande',
    });
    return new StreamableFile(data, {
      type: info.contentType,
      length: info.size,
    });
  }

  /**
   * Un .3mf ya guardado, para «Volver a leer». Sale siempre como descarga
   * binaria, sin importar el tipo con el que se guardó.
   */
  @Get('model')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=3600')
  async readModel(@Query('url') url?: string): Promise<StreamableFile> {
    const { data, info } = await this.readStored(url, {
      isAllowedPath: (path) => /\.3mf$/i.test(path),
      invalid: 'La URL no es de un .3mf guardado',
      missing: 'El archivo ya no está',
      tooBig: 'El archivo es demasiado grande',
    });
    return new StreamableFile(data, {
      type: 'application/octet-stream',
      disposition: 'attachment',
      length: info.size,
    });
  }

  /**
   * Lee un objeto del depósito propio. La URL recibida nunca se pide: solo
   * sirve para ubicar el objeto.
   */
  private async readStored(
    url: string | undefined,
    rules: StoredReadRules,
  ): Promise<{ data: Buffer; info: StoredObjectInfo }> {
    const bucket = this.storage.getBucketName();
    if (!bucket) {
      throw new ServiceUnavailableException(
        'Firebase Storage no está configurado',
      );
    }
    const path = storedObjectPath(url, bucket);
    if (!path || !rules.isAllowedPath(path)) {
      throw new BadRequestException(rules.invalid);
    }
    const info = await this.storage.getStoredObjectInfo(path);
    if (!info) throw new NotFoundException(rules.missing);
    if (rules.isAllowedType && !rules.isAllowedType(info.contentType)) {
      throw new BadRequestException(rules.wrongType);
    }
    if (!(info.size <= MAX_SERVED_BYTES)) {
      throw new BadRequestException(rules.tooBig);
    }
    return { data: await this.storage.readStoredObject(path), info };
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          cb(null, ensureUploadsDir());
        },
        filename: (_req, file, cb) => {
          if (!isAllowedImageExtension(file.originalname)) {
            cb(
              new BadRequestException('Extensión de archivo no permitida'),
              '',
            );
            return;
          }
          const extension = extname(file.originalname).toLowerCase();
          const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
          cb(null, `${unique}${extension}`);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
          return cb(
            new BadRequestException('Solo se permiten imágenes'),
            false,
          );
        }
        if (!isAllowedImageExtension(file.originalname)) {
          return cb(
            new BadRequestException('Extensión de archivo no permitida'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    this.storage.ensureReady();

    if (!file) {
      throw new BadRequestException('No se recibió ningún archivo');
    }

    const validation = validateUploadedImage(file);
    if (!validation.ok) {
      this.storage.deleteFile(file.path);
      throw new BadRequestException(validation.reason);
    }

    const stored = await this.storage.saveUploadedFile(file);
    return { url: stored.publicUrl };
  }

  @Post('attachment')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          cb(null, ensureUploadsDir());
        },
        filename: (_req, file, cb) => {
          const safeName = file.originalname.replace(/[^\w.-]+/g, '_');
          cb(
            null,
            `${Date.now()}-${Math.round(Math.random() * 1e9)}-${safeName}`,
          );
        },
      }),
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async uploadAttachment(
    @UploadedFile() file: Express.Multer.File,
    @Query('folder') folder?: string,
  ) {
    let attachmentFolder: string;
    try {
      attachmentFolder = resolveAttachmentFolder(folder);
    } catch (error) {
      if (file?.path) this.storage.deleteFile(file.path);
      throw error;
    }
    this.storage.ensureReady();

    if (!file) {
      throw new BadRequestException('No se recibió ningún archivo');
    }

    const validation = validateUploadedAttachment(file, attachmentFolder);
    if (!validation.ok) {
      this.storage.deleteFile(file.path);
      throw new BadRequestException(validation.reason);
    }

    // Se guarda con el MIME normalizado, no con el que mandó el navegador.
    file.mimetype = validation.mime;
    const stored = await this.storage.saveUploadedFile(file, attachmentFolder);
    return {
      url: stored.publicUrl,
      name: file.originalname.trim(),
      mimeType: validation.mime,
      size: file.size,
    };
  }
}
