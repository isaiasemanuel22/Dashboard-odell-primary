import { NestExpressApplication } from '@nestjs/platform-express';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  CanActivate,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../auth/public.decorator';
import { FILE_STORAGE } from './file-storage.interface';
import { UploadController } from './upload.controller';

const BUCKET = 'odell-test.firebasestorage.app';
const url = (path: string, bucket = BUCKET) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=abc`;

describe('GET /upload/image', () => {
  const data = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const storage = {
    getBucketName: jest.fn<string | null, []>(),
    getStoredObjectInfo: jest.fn(),
    readStoredObject: jest.fn(),
  };
  const controller = new UploadController(storage as never);

  beforeEach(() => {
    jest.clearAllMocks();
    storage.getBucketName.mockReturnValue(BUCKET);
    storage.getStoredObjectInfo.mockResolvedValue({
      contentType: 'image/png',
      size: data.length,
    });
    storage.readStoredObject.mockResolvedValue(data);
  });

  it('devuelve la imagen leída del depósito propio', async () => {
    const file = await controller.readImage(url('products/foto.png'));

    expect(storage.readStoredObject).toHaveBeenCalledWith('products/foto.png');
    expect(file.getHeaders().type).toBe('image/png');
  });

  it.each([
    ['de otro host', 'https://evil.example/v0/b/x/o/products%2Ffoto.png'],
    ['de otro bucket', url('products/foto.png', 'ajeno')],
    ['con «..»', url('products/../secreto.png')],
    ['un adjunto .cdr', url('products/attachments/diseno.cdr')],
    ['vacía', undefined],
  ])('rechaza una URL %s sin tocar el depósito', async (_name, value) => {
    await expect(controller.readImage(value)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storage.getStoredObjectInfo).not.toHaveBeenCalled();
  });

  it.each(['text/html', 'image/svg+xml'])(
    'no devuelve un objeto %s aunque se llame .png',
    async (contentType) => {
      storage.getStoredObjectInfo.mockResolvedValue({ contentType, size: 10 });

      await expect(
        controller.readImage(url('products/foto.png')),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.readStoredObject).not.toHaveBeenCalled();
    },
  );

  it('404 si no existe', async () => {
    storage.getStoredObjectInfo.mockResolvedValue(null);

    await expect(
      controller.readImage(url('products/foto.png')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza más de 25 MB sin descargarla', async () => {
    storage.getStoredObjectInfo.mockResolvedValue({
      contentType: 'image/png',
      size: 25 * 1024 * 1024 + 1,
    });

    await expect(
      controller.readImage(url('products/foto.png')),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.readStoredObject).not.toHaveBeenCalled();
  });

  it('503 sin Storage', async () => {
    storage.getBucketName.mockReturnValue(null);

    await expect(
      controller.readImage(url('products/foto.png')),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('pasa por el guard global: no es pública', () => {
    const handler = Object.getOwnPropertyDescriptor(
      UploadController.prototype,
      'readImage',
    )!.value as object;

    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, UploadController),
    ).toBeUndefined();
  });

  it('por HTTP manda el tipo y los encabezados', async () => {
    const allow: CanActivate = { canActivate: () => true };
    const module = await Test.createTestingModule({
      controllers: [UploadController],
      providers: [
        { provide: FILE_STORAGE, useValue: storage },
        { provide: APP_GUARD, useValue: allow },
      ],
    }).compile();
    const app = module.createNestApplication<NestExpressApplication>();
    await app.listen(0);
    try {
      const response = await fetch(
        `${await app.getUrl()}/upload/image?url=${encodeURIComponent(url('products/foto.png'))}`,
      );

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/png');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('cache-control')).toBe(
        'private, max-age=3600',
      );
      expect(Buffer.from(await response.arrayBuffer())).toEqual(data);
    } finally {
      await app.close();
    }
  });
});

describe('GET /upload/model', () => {
  const data = Buffer.from('PK modelo');
  const storage = {
    getBucketName: jest.fn<string | null, []>(),
    getStoredObjectInfo: jest.fn(),
    readStoredObject: jest.fn(),
  };
  const controller = new UploadController(storage as never);
  const model = url('products/attachments/pieza.gcode.3mf');

  beforeEach(() => {
    jest.clearAllMocks();
    storage.getBucketName.mockReturnValue(BUCKET);
    storage.getStoredObjectInfo.mockResolvedValue({
      contentType: 'model/3mf',
      size: data.length,
    });
    storage.readStoredObject.mockResolvedValue(data);
  });

  it('devuelve el .3mf leído del depósito propio', async () => {
    const file = await controller.readModel(model);

    expect(storage.readStoredObject).toHaveBeenCalledWith(
      'products/attachments/pieza.gcode.3mf',
    );
    expect(file.getHeaders().type).toBe('application/octet-stream');
  });

  it.each([
    ['un .cdr', url('products/attachments/diseno.cdr')],
    ['de otro bucket', url('products/attachments/pieza.3mf', 'ajeno')],
  ])('rechaza una URL %s sin tocar el depósito', async (_name, value) => {
    await expect(controller.readModel(value)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storage.getStoredObjectInfo).not.toHaveBeenCalled();
  });

  it('404 si no existe', async () => {
    storage.getStoredObjectInfo.mockResolvedValue(null);

    await expect(controller.readModel(model)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rechaza más de 25 MB sin descargarlo', async () => {
    storage.getStoredObjectInfo.mockResolvedValue({
      contentType: 'model/3mf',
      size: 25 * 1024 * 1024 + 1,
    });

    await expect(controller.readModel(model)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storage.readStoredObject).not.toHaveBeenCalled();
  });

  it('503 sin Storage', async () => {
    storage.getBucketName.mockReturnValue(null);

    await expect(controller.readModel(model)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('por HTTP sale como descarga binaria aunque se haya guardado como html', async () => {
    storage.getStoredObjectInfo.mockResolvedValue({
      contentType: 'text/html',
      size: data.length,
    });
    const allow: CanActivate = { canActivate: () => true };
    const module = await Test.createTestingModule({
      controllers: [UploadController],
      providers: [
        { provide: FILE_STORAGE, useValue: storage },
        { provide: APP_GUARD, useValue: allow },
      ],
    }).compile();
    const app = module.createNestApplication<NestExpressApplication>();
    await app.listen(0);
    try {
      const response = await fetch(
        `${await app.getUrl()}/upload/model?url=${encodeURIComponent(model)}`,
      );

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe(
        'application/octet-stream',
      );
      expect(response.headers.get('content-disposition')).toBe('attachment');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('cache-control')).toBe(
        'private, max-age=3600',
      );
      expect(Buffer.from(await response.arrayBuffer())).toEqual(data);
    } finally {
      await app.close();
    }
  });
});
