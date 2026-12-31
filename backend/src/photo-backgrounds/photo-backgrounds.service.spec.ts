import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProductFilesCleanupService } from '../products/product-files-cleanup.service';
import { PhotoBackgroundRepository } from '../store/repositories/photo-background.repository';
import { StoreService } from '../store/store.service';
import { PhotoBackgroundsService } from './photo-backgrounds.service';

const BUCKET = 'odell-test.firebasestorage.app';
const PATH = 'products/1-fondo.jpg';
const urlOf = (path: string, bucket = BUCKET) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=abc`;

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('Galería de fondos', () => {
  let store: StoreService;
  let service: PhotoBackgroundsService;
  let cleanup: ProductFilesCleanupService;
  let available: boolean;
  const storage = {
    getBucketName: () => BUCKET,
    deleteStoredObject: jest.fn().mockResolvedValue(undefined),
  };
  const config = { isProduction: true };

  beforeEach(() => {
    store = new StoreService();
    available = true;
    config.isProduction = true;
    storage.deleteStoredObject.mockClear();
    const persistence = {
      persistAndConfirm: jest.fn().mockResolvedValue(true),
      isCollectionAvailable: jest.fn(() => available),
      getStatus: jest.fn(() => ({ dbEnabled: true })),
    };
    cleanup = new ProductFilesCleanupService(
      store,
      persistence as never,
      config as never,
      storage as never,
    );
    service = new PhotoBackgroundsService(
      new PhotoBackgroundRepository(store),
      persistence as never,
      cleanup,
      storage as never,
    );
  });

  it('guarda y lista el más nuevo primero', () => {
    service.create({ name: 'Madera', url: urlOf(PATH) });
    service.create({ name: '  ', url: urlOf('products/2-tela.png') });
    expect(service.findAll().map((item) => item.name)).toEqual([
      'Fondo',
      'Madera',
    ]);
  });

  it('reintentar con la misma imagen no la duplica', () => {
    const first = service.create({ name: 'Madera', url: urlOf(PATH) });
    expect(service.create({ name: 'Madera', url: urlOf(PATH) })).toBe(first);
    expect(service.findAll()).toHaveLength(1);
  });

  it('solo acepta imágenes del almacenamiento propio', () => {
    for (const url of [
      'https://otra-web.com/foto.jpg',
      urlOf(PATH, 'otro-bucket'),
      urlOf('products/attachments/pieza.3mf'),
      urlOf('products/attachments/foto.jpg'),
      '',
    ]) {
      expect(() => service.create({ url })).toThrow(BadRequestException);
    }
  });

  it('sin la tabla no deja cambiar', () => {
    available = false;
    expect(() => service.create({ url: urlOf(PATH) })).toThrow(
      BadRequestException,
    );
  });

  it('al quitar borra el archivo que nada más usa', async () => {
    const { id } = service.create({ url: urlOf(PATH) });
    service.remove(id);
    await flush();
    expect(service.findAll()).toHaveLength(0);
    expect(storage.deleteStoredObject).toHaveBeenCalledWith(PATH);
    expect(() => service.remove(id)).toThrow(NotFoundException);
  });

  it('no borra el archivo si un producto lo usa, ni fuera de producción', async () => {
    const used = service.create({ url: urlOf(PATH) });
    store.products = [{ id: 'prod-1', images: [urlOf(PATH)] } as never];
    service.remove(used.id);
    await flush();

    config.isProduction = false;
    store.products = [];
    service.remove(service.create({ url: urlOf(PATH) }).id);
    await flush();
    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });

  it('eliminar un producto no borra un archivo que está en la galería', async () => {
    service.create({ url: urlOf(PATH) });
    cleanup.schedule({ id: 'prod-1', images: [urlOf(PATH)] } as never);
    await flush();
    expect(storage.deleteStoredObject).not.toHaveBeenCalled();
  });
});
